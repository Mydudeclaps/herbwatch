#!/usr/bin/env python3
"""Herbwatch Sync. Reads only the dedicated addon save. No Lua execution."""

import argparse
import getpass
import json
import os
import re
import sqlite3
import sys
import time
import urllib.error
import urllib.request
from contextlib import closing
from pathlib import Path
from urllib.parse import urlsplit

from catalog import ITEM_IDS

HOME = (
    Path(os.getenv("LOCALAPPDATA") or Path.home() / ".local/share")
    / "herbwatch-community"
)
CONFIG = HOME / "device.json"


def origin(value):
    value = value.strip().rstrip("/")
    if value == "http://127.0.0.1:4173":
        return value
    if (
        not re.fullmatch(r"https://[a-zA-Z0-9.-]+(?::[0-9]{1,5})?", value)
        or not urlsplit(value).hostname
    ):
        raise ValueError("Enter the HTTPS origin only")
    return value


RECORD = re.compile(
    rb'"(HW1|TS1):(forever\.(?:normal|pvp)\.(?:alliance|horde)\.us):(\d{10}):(\d{1,8}):(\d{1,12})"'
)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def call(endpoint, token, *, site, **data):
    if not re.fullmatch(r"[A-Za-z0-9_-]{43}", token):
        raise ValueError("Invalid device credential")
    req = urllib.request.Request(
        origin(site) + "/herbwatch/v1/" + endpoint,
        data=json.dumps(data).encode(),
        headers={
            "Authorization": "Bearer " + token,
            "Content-Type": "application/json",
            "User-Agent": "Herbwatch-Sync/1.2",
        },
    )
    with urllib.request.build_opener(NoRedirect).open(req, timeout=16) as response:
        return json.loads(response.read(65536))


def parse(raw):
    for m in RECORD.finditer(raw):
        kind, market, t, i, price = m.groups()
        if (
            int(i) in ITEM_IDS
            and 1767225600 <= int(t) <= time.time() + 300
            and int(price) > 0
        ):
            yield kind.decode(), market.decode(), int(t), int(i), int(price)


def capture(con, wtf):
    con.execute(
        """CREATE TABLE IF NOT EXISTS queue(kind TEXT,market TEXT,t INTEGER,item INTEGER,price INTEGER,sent INTEGER DEFAULT 0, PRIMARY KEY(kind,market,t,item,price))"""
    )
    con.execute("CREATE INDEX IF NOT EXISTS pending ON queue(sent,t)")
    count = 0
    for path in wtf.glob("Account/*/SavedVariables/Herbwatch.lua"):
        if (
            path.is_symlink()
            or not path.is_file()
            or not path.resolve().is_relative_to(wtf.resolve())
        ):
            continue
        try:
            with path.open("rb") as save, con:
                con.executemany(
                    "INSERT OR IGNORE INTO queue(kind,market,t,item,price) VALUES(?,?,?,?,?)",
                    (row for line in save for row in parse(line)),
                )
        except OSError:
            continue
        count += 1
    return count


def sync(wtf, token, site):
    with closing(sqlite3.connect(HOME / "queue.sqlite", timeout=1)) as con:
        count = capture(con, wtf)
        total = 0
        while True:
            batch = con.execute(
                "SELECT rowid,kind,market,t,item,price FROM queue WHERE sent=0 ORDER BY t LIMIT 200"
            ).fetchall()
            if not batch:
                break
            reply = call("upload", token, site=site, rows=[r[1:] for r in batch])
            if reply.get("accepted") != len(batch):
                raise RuntimeError("No acknowledgment")
            with con:
                con.executemany(
                    "UPDATE queue SET sent=1 WHERE rowid=?",
                    [(row[0],) for row in batch],
                )
            total += len(batch)
            if len(batch) == 200:
                time.sleep(0.25)
        if total or not count:
            print(
                f"{total} quotes synced"
                if count
                else "Waiting for the first Herbwatch.lua save.",
                flush=True,
            )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "action",
        nargs="?",
        default="watch",
        choices=[
            "setup",
            "watch",
            "once",
            "status",
            "pair",
        ],
    )
    args = parser.parse_args()
    HOME.mkdir(mode=0o700, parents=True, exist_ok=True)
    if args.action == "setup":
        if CONFIG.exists():
            sys.exit("Already configured. Run status to check the device.")
        wtf = Path(
            input("Full path to _forever_/WTF: ").strip().strip('"')
        ).expanduser()
        if not (wtf / "Account").is_dir() or wtf.parent.name.lower() != "_forever_":
            sys.exit("Select the WoW Forever WTF directory.")
        site = origin(input("Trusted guild website origin (https://...): "))
        print("Item IDs, source, market, prices and timestamps will be sent to", site)
        reply = call("enroll", getpass.getpass("One-use invite: ").strip(), site=site)
        if not re.fullmatch(r"[A-Za-z0-9_-]{43}", reply.get("token", "")):
            sys.exit("Invalid enrollment response.")
        config = {"wtf": str(wtf.resolve()), "token": reply["token"], "origin": site}
        with CONFIG.open("x") as f:
            json.dump(config, f)
        print(
            "Enrolled. Leave this window open for automatic sync. Run pair to connect your browser."
        )
    if not CONFIG.exists():
        sys.exit("Run setup with a private invite first.")
    config = json.loads(CONFIG.read_text())
    token = config["token"]
    site = origin(config["origin"])
    wtf = Path(config["wtf"])
    if args.action in ("setup", "watch", "once"):
        while True:
            try:
                sync(wtf, token, site)
            except (OSError, RuntimeError, ValueError, sqlite3.Error) as error:
                if args.action == "once":
                    raise
                print(
                    "Retrying automatically. Pending quotes remain local.",
                    getattr(error, "code", ""),
                    flush=True,
                )
            if args.action == "once":
                break
            time.sleep(45)
    elif args.action == "pair":
        print(
            "Enter this one-use code within ten minutes under Guild scans at",
            origin(config["origin"]),
        )
        code = call("pair", token, site=site)["code"]
        if not re.fullmatch(r"[A-Za-z0-9_-]{43}", code):
            sys.exit("Invalid pairing response.")
        print(code)
    else:
        print(json.dumps(call(args.action, token, site=site), indent=2))
        if args.action == "status":
            print(
                "Addon save present:",
                any(wtf.glob("Account/*/SavedVariables/Herbwatch.lua")),
            )


if __name__ == "__main__":
    os.umask(0o077)
    try:
        main()
    except urllib.error.HTTPError as error:
        sys.exit(
            "Herbwatch returned HTTP "
            + str(error.code)
            + ". Check your device or invite."
        )
    except (OSError, ValueError, RuntimeError, sqlite3.Error) as error:
        sys.exit("Sync unavailable: " + type(error).__name__)
