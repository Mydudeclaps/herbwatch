"""Same-origin browser API and scoped device API. Local runner binds loopback."""

import json
import os
import re
import sqlite3
from contextlib import closing
from http import HTTPStatus
from http.cookies import CookieError, SimpleCookie
from urllib.parse import parse_qs, urlsplit
from wsgiref.simple_server import make_server

from catalog import ROOT, materials
from companion import origin
from service import db, digest, handle, init, require

LOCAL = "http://127.0.0.1:4173"
SITE = origin(os.environ.get("HERBWATCH_ORIGIN", LOCAL))
HOST = urlsplit(SITE).netloc
DIST = ROOT.parent / "dist"
COOKIE = "__Host-herbwatch"
KEY = re.compile(r"[a-zA-Z0-9_-]{43}")
PAGES = {"/", "/herbwatch", *("/herbwatch/" + s for s in materials)}
MIME = {
    ".js": "text/javascript",
    ".css": "text/css",
    ".html": "text/html; charset=utf-8",
    ".svg": "image/svg+xml",
    ".zip": "application/zip",
}
HEADERS = [
    ("Cache-Control", "private, no-store"),
    ("X-Content-Type-Options", "nosniff"),
    ("Referrer-Policy", "no-referrer"),
    (
        "Content-Security-Policy",
        "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https://api.ahledger.com https://auctionhouse.tk.gg; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    ),
]


def browser(con, env, headers):
    cookie = SimpleCookie()
    cookie.load(env.get("HTTP_COOKIE", ""))
    token = cookie[COOKIE].value if COOKIE in cookie else ""
    if env["REQUEST_METHOD"] == "GET":
        query = parse_qs(
            env.get("QUERY_STRING", ""), strict_parsing=True, max_num_fields=3
        )
        require(set(query) == {"source", "ids", "market"})
        source = query["source"][0]
        ids = query["ids"][0]
        require(re.fullmatch(r"[0-9]{1,8}(,[0-9]{1,8}){0,7}", ids))
        payload = {
            "market": query["market"][0],
            "ids": [int(i) for i in ids.split(",")],
        }
        if source == "tsm":
            return handle(con, "tsm", payload, "")
        require(source in ("HW1", "TS1"))
        return handle(con, "read", dict(payload, source=source), token)
    if env["REQUEST_METHOD"] != "POST" or env.get("HTTP_ORIGIN") != SITE:
        raise PermissionError()
    action = env.get("HTTP_X_HERBWATCH_ACTION")
    con.execute("BEGIN IMMEDIATE")
    if action == "pair":
        code = env.get("HTTP_X_HERBWATCH_CODE", "")
        require(KEY.fullmatch(code))
        session = handle(con, "redeem", {}, code)["session"]
    elif action == "disconnect":
        session = ""
    else:
        raise ValueError()
    if token:
        con.execute("DELETE FROM access WHERE key=? AND kind='view'", (digest(token),))
    age = 2592000 if session else 0
    headers.append(
        (
            "Set-Cookie",
            f"{COOKIE}={session}; Max-Age={age}; Secure; HttpOnly; Path=/; SameSite=Strict",
        )
    )
    return {"ok": True}


def device(con, env):
    action = env["PATH_INFO"].removeprefix("/herbwatch/v1/")
    auth = env.get("HTTP_AUTHORIZATION", "")
    if (
        action not in {"enroll", "upload", "status", "pair"}
        or not auth.startswith("Bearer ")
        or not KEY.fullmatch(auth[7:])
    ):
        raise PermissionError()
    size = int(env.get("CONTENT_LENGTH") or "0")
    require(
        env["REQUEST_METHOD"] == "POST"
        and env.get("CONTENT_TYPE") == "application/json"
        and 0 < size <= 32768
    )
    data = json.loads(env["wsgi.input"].read(size))
    require(action == "upload" or data == {})
    con.execute("BEGIN IMMEDIATE")
    return handle(con, action, data, auth[7:])


def asset(path):
    if path in PAGES:
        return DIST / "index.html"
    if re.fullmatch(
        r"/assets/(?:[A-Za-z0-9_-]+\.(?:css|js)|herbwatch/(?:sprig\.svg|Herbwatch-(?:0\.2|Sync-1\.2)\.zip))",
        path,
    ):
        target = (DIST / path[1:]).resolve()
        if target.is_relative_to(DIST) and target.is_file():
            return target
    return None


def app(env, start):
    def reply(status, body, mime="application/json", extra=()):
        start(
            f"{status} {HTTPStatus(status).phrase}",
            [("Content-Type", mime), *HEADERS, *extra],
        )
        return [body]

    if env.get("HTTP_HOST") != HOST:
        return reply(403, b"{}")
    path = env["PATH_INFO"]
    if path != "/api/herbwatch" and not path.startswith("/herbwatch/v1/"):
        target = asset(path)
        if env["REQUEST_METHOD"] != "GET" or not target or not target.is_file():
            return reply(404, b"{}")
        return reply(200, target.read_bytes(), MIME[target.suffix])
    extra = []
    try:
        with closing(db()) as con, con:
            result = (
                browser(con, env, extra)
                if path == "/api/herbwatch"
                else device(con, env)
            )
        return reply(
            200,
            json.dumps(result, separators=(",", ":"), allow_nan=False).encode(),
            extra=extra,
        )
    except PermissionError:
        return reply(401, b"{}")
    except (ValueError, TypeError, RecursionError, CookieError):
        return reply(400, b"{}")
    except sqlite3.Error:
        return reply(503, b"{}")


if __name__ == "__main__":
    os.umask(0o077)
    if SITE != LOCAL:
        raise SystemExit("Use a production WSGI server with HTTPS for remote access.")
    with closing(db()) as con:
        init(con)
    with make_server("127.0.0.1", 4173, app) as server:
        print(LOCAL + "/herbwatch", flush=True)
        server.serve_forever()
