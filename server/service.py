"""Private device uploads, short-lived pairing, and public item reference values."""

import argparse
import hashlib
import json
import os
import secrets
import sqlite3
import time
from contextlib import closing
from pathlib import Path

from catalog import ITEM_IDS

DB = (
    Path(
        os.environ.get("HERBWATCH_DATA", Path.home() / ".local/share/herbwatch-server")
    )
    / "market.sqlite"
)
MARKETS = {
    f"forever.{mode}.{side}.us"
    for mode in ("normal", "pvp")
    for side in ("alliance", "horde")
}
DAY = 86400


def now():
    return int(time.time())


def digest(s):
    return hashlib.sha256(s.encode()).digest()


def db():
    DB.parent.mkdir(parents=True, mode=0o700, exist_ok=True)
    if not DB.exists():
        DB.touch(mode=0o600, exist_ok=True)
    con = sqlite3.connect(DB, timeout=1.5)
    con.row_factory = sqlite3.Row
    return con


def init(con):
    con.executescript("""
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS devices(id TEXT PRIMARY KEY, pool TEXT, key BLOB UNIQUE, owner INTEGER, last INTEGER, revoked INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS access(key BLOB PRIMARY KEY,device TEXT,kind TEXT,expires INTEGER);
    CREATE TABLE IF NOT EXISTS quotes(pool TEXT,market TEXT,source TEXT,item INTEGER,t INTEGER,price INTEGER,PRIMARY KEY(pool,market,source,item,t,price));
    CREATE TABLE IF NOT EXISTS tsm(market TEXT,item INTEGER,t INTEGER,price INTEGER,stats TEXT,PRIMARY KEY(market,item,t));
    CREATE TABLE IF NOT EXISTS versions(slug TEXT PRIMARY KEY,etag TEXT);
    CREATE TABLE IF NOT EXISTS patches(day TEXT,topic INTEGER,post INTEGER,kind TEXT,PRIMARY KEY(day,topic));
    """)


def create_device(con, pool, owner=0):
    token = secrets.token_urlsafe(32)
    device = secrets.token_hex(6)
    con.execute(
        "INSERT INTO devices(id,pool,key,owner) VALUES(?,?,?,?)",
        (device, pool, digest(token), owner),
    )
    return {"token": token, "device": device}


def ticket(con, device, kind, ttl):
    key = secrets.token_urlsafe(32)
    con.execute("DELETE FROM access WHERE expires<=?", (now(),))
    con.execute(
        "INSERT INTO access VALUES(?,?,?,?)", (digest(key), device, kind, now() + ttl)
    )
    return key


def require(ok):
    if not ok:
        raise ValueError()


def handle(con, path, data, token):
    require(type(data) is dict)
    if path in ("redeem", "enroll"):
        kind = "pair" if path == "redeem" else "invite"
        r = con.execute(
            "DELETE FROM access WHERE key=? AND kind=? AND expires>? RETURNING device",
            (digest(token), kind, now()),
        ).fetchone()
        if not r:
            raise PermissionError()
        device = con.execute(
            "SELECT * FROM devices WHERE id=? AND revoked=0", (r[0],)
        ).fetchone()
        if not device:
            raise PermissionError()
        if path == "enroll":
            return create_device(con, device["pool"])
        return {"session": ticket(con, r[0], "view", 30 * DAY)}
    if path in ("read", "tsm"):
        ids = data.get("ids")
        market = data.get("market")
        require(
            type(market) is str
            and market in MARKETS
            and type(ids) is list
            and 1 <= len(ids) <= 8
            and all(type(i) is int and i in ITEM_IDS for i in ids)
        )
        if path == "tsm":
            items = {}
            stats = {}
            for i in ids:
                rows = con.execute(
                    "SELECT t,price,stats FROM tsm WHERE market=? AND item=? AND t>? ORDER BY t",
                    (market, i, now() - 91 * DAY),
                ).fetchall()
                items[i] = [{"t": t * 1000, "min": v} for t, v, _ in rows if v]
                region = con.execute(
                    "SELECT t,stats FROM tsm WHERE market='region' AND item=? ORDER BY t DESC LIMIT 1",
                    (i,),
                ).fetchone()
                stats[i] = {
                    "realm": json.loads(rows[-1][2]) if rows else None,
                    "us": json.loads(region[1]) if region else None,
                }
            patches = [
                dict(r)
                for r in con.execute(
                    "SELECT * FROM patches WHERE day>=date('now','-92 days') ORDER BY day"
                )
            ]
            return {"items": items, "stats": stats, "patches": patches, "errors": []}
        device = con.execute(
            "SELECT d.* FROM devices d JOIN access a ON d.id=a.device WHERE d.revoked=0 AND a.kind='view' AND a.key=? AND a.expires>?",
            (digest(token), now()),
        ).fetchone()
        if not device:
            raise PermissionError()
        kind = data.get("source")
        require(kind in ("HW1", "TS1"))
        items = {}
        for i in ids:
            # One value per observed hour so high-frequency contributors cannot dominate a day.
            rows = con.execute(
                "SELECT t,price FROM quotes WHERE pool=? AND market=? AND source=? AND item=? AND t>? ORDER BY t,price",
                (device["pool"], market, kind, i, now() - 91 * DAY),
            )
            hourly = {}
            for t, price in rows:
                hourly[t // 3600] = {"t": t * 1000, "min": price}
            items[i] = list(hourly.values())
        return {"items": items, "errors": [], "last": device["last"]}
    device = con.execute(
        "SELECT * FROM devices WHERE key=? AND revoked=0", (digest(token),)
    ).fetchone()
    if not device:
        raise PermissionError()
    pool = device["pool"]
    if path == "pair":
        return {"code": ticket(con, device["id"], "pair", 600)}
    if path == "status":
        count = con.execute(
            "SELECT count(*) FROM quotes WHERE pool=?", (pool,)
        ).fetchone()[0]
        return {"device": device["id"], "last": device["last"], "quotes": count}
    if path == "upload":
        rows = data.get("rows")
        require(list(data) == ["rows"] and type(rows) is list and 0 < len(rows) <= 250)
        checked = []
        for row in rows:
            require(type(row) is list and len(row) == 5)
            kind, m, t, i, p = row
            require(
                kind in ("HW1", "TS1")
                and type(m) is str
                and m in MARKETS
                and all(type(x) is int for x in (t, i, p))
                and 1767225600 <= t <= now() + 300
                and i in ITEM_IDS
                and 0 < p < 10**12
            )
            checked.append((pool, m, kind, i, t, p))
        c = con.executemany("INSERT OR IGNORE INTO quotes VALUES(?,?,?,?,?,?)", checked)
        con.execute("UPDATE devices SET last=? WHERE id=?", (now(), device["id"]))
        return {"accepted": len(rows), "added": c.rowcount}
    raise PermissionError()


def manage(pool, action, device_id=None):
    # Only a local operator may issue invitations, list devices or revoke them.
    with closing(db()) as con, con:
        init(con)
        con.execute("BEGIN IMMEDIATE")
        owner = con.execute(
            "SELECT id FROM devices WHERE pool=? AND owner=1", (pool,)
        ).fetchone()
        if not owner:
            if action != "invite":
                raise ValueError("Unknown guild")
            owner_id = create_device(con, pool, 1)["device"]
        else:
            owner_id = owner[0]
        if action == "invite":
            return ticket(con, owner_id, "invite", DAY)
        if action == "devices":
            return [
                dict(r)
                for r in con.execute(
                    "SELECT id,last,revoked FROM devices WHERE pool=? AND owner=0",
                    (pool,),
                )
            ]
        if action == "revoke" and device_id:
            return {
                "revoked": con.execute(
                    "UPDATE devices SET revoked=1 WHERE id=? AND pool=? AND owner=0",
                    (device_id, pool),
                ).rowcount
            }
        raise ValueError("Provide a device ID to revoke")


if __name__ == "__main__":
    os.umask(0o077)
    parser = argparse.ArgumentParser(
        description="Manage a local guild. Keep invitation codes private."
    )
    parser.add_argument("action", choices=["invite", "devices", "revoke"])
    parser.add_argument("guild")
    parser.add_argument("device", nargs="?")
    args = parser.parse_args()
    try:
        result = manage(args.guild, args.action, args.device)
        print(result if isinstance(result, str) else json.dumps(result, indent=2))
    except ValueError as error:
        parser.error(str(error))
