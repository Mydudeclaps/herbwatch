"""Scheduled public feeds. Store only item metrics and staff post references."""

import csv
import io
import json
import re
import sqlite3
import sys
import urllib.error
import urllib.request
from datetime import UTC, datetime
from email.parser import Parser
from http.client import HTTPException
from pathlib import Path
from urllib.parse import urlsplit

from catalog import ITEM_IDS
from companion import NoRedirect
from service import MARKETS, db, init

FEED_ERRORS = (
    OSError,
    ValueError,
    TypeError,
    KeyError,
    HTTPException,
    csv.Error,
    sqlite3.Error,
)


def get(url, method="GET", headers=None):
    parsed = urlsplit(url)
    if parsed.scheme != "https" or parsed.netloc not in {
        "public-data.tradeskillmaster.com",
        "us.forums.blizzard.com",
    }:
        raise ValueError("Unknown public data source")
    req = urllib.request.Request(
        url,
        method=method,
        headers={
            "User-Agent": "Herbwatch/1.0 (+https://github.com/Mydudeclaps/herbwatch)",
            **(headers or {}),
        },
    )
    return urllib.request.build_opener(NoRedirect).open(req, timeout=18)


def tsm(con, market, seed=None):
    slug = "region" if market == "region" else "-".join(market.split(".")[1:3])
    previous = con.execute("SELECT etag FROM versions WHERE slug=?", (slug,)).fetchone()
    if seed:
        headers = Parser().parsestr(
            (seed / (slug + ".headers")).read_text().split("\n", 1)[1]
        )
        etag = headers["ETag"]
        data = (seed / (slug + ".csv")).read_bytes()
    else:
        folder = "region" if slug == "region" else "realm/" + slug
        url = (
            "https://public-data.tradeskillmaster.com/forever/us/"
            + folder
            + "/items.csv"
        )
        with get(url, "HEAD") as res:
            etag = res.headers["ETag"]
        if not etag or (previous and previous[0] == etag):
            return
        try:
            with get(
                url, headers={"If-None-Match": previous[0]} if previous else {}
            ) as res:
                etag = res.headers["ETag"] or etag
                data = res.read(8_000_001)
                if len(data) > 8_000_000:
                    raise ValueError("Oversized price feed")
        except urllib.error.HTTPError as exc:
            # HEAD can see a newer release before the cached GET changes.
            if exc.code == 304:
                return
            raise
    rows = []
    for row in csv.DictReader(io.StringIO(data.decode("utf-8-sig"))):
        i = int(row["itemId"])
        if i not in ITEM_IDS:
            continue
        t = int(datetime.fromisoformat(row["updatedAt"]).timestamp())
        price = int(row.get("minBuyout") or 0)
        stats = {
            k: float(row[k]) if row.get(k) else None
            for k in (
                "marketValue",
                "historical",
                "recent",
                "avgSalePrice",
                "saleRate",
                "soldPerDay",
            )
        }
        stats["updatedAt"] = t * 1000
        rows.append((market, i, t, price, json.dumps(stats, allow_nan=False)))
    if not rows:
        raise ValueError("no matching items")
    with con:
        con.executemany("INSERT OR REPLACE INTO tsm VALUES(?,?,?,?,?)", rows)
        # Backfilling archived files must not rewind the public download cursor.
        if not seed or not previous:
            con.execute("INSERT OR REPLACE INTO versions VALUES(?,?)", (slug, etag))
    print("TSM", market, len(rows), "items")


BASE = "https://us.forums.blizzard.com/en/wow/"


def forum(path):
    with get(BASE + path) as res:
        body = res.read(4000001)
        if len(body) > 4000000:
            raise ValueError("Oversized forum response")
        return json.loads(body)


def staff_dates(topic):
    title = topic["title"].lower()
    if "forever" not in title or not re.search(
        "hotfix|patch notes|content update notes", title
    ):
        return []
    kind = "Hotfix" if "hotfix" in title else "Patch"
    events = []
    for post in topic["post_stream"]["posts"]:
        if not post["staff"] or post.get("hidden"):
            continue
        # Dated headings only. A forum creation date is not a rollout date.
        for day in re.findall(
            r"<(?:strong|h[1-4])(?: [^>]*)?>\s*([A-Z][a-z]+ [0-9]{1,2}, [0-9]{4})\s*</(?:strong|h[1-4])>",
            post["cooked"],
        ):
            try:
                d = datetime.strptime(day, "%B %d, %Y").date()
            except ValueError:
                continue
            if d <= datetime.now(UTC).date():
                events.append(
                    (str(d), int(topic["id"]), int(post["post_number"]), kind)
                )
    return events


def patches(con):
    topics = {2403040}
    topics.update(
        row[0]
        for row in con.execute(
            "SELECT DISTINCT topic FROM patches WHERE day>=date('now','-90 days')"
        )
    )
    for category in (
        "wow-forever-bug-report/352",
        "world-of-warcraft-forever-general-discussion/347",
    ):
        try:
            for p in forum(f"c/wow-forever/{category}.json")["topic_list"]["topics"]:
                if re.search(
                    "forever.*(hotfix|patch notes|content update notes)",
                    p["title"],
                    re.IGNORECASE,
                ):
                    topics.add(int(p["id"]))
        except FEED_ERRORS:
            print("Blizzard index temporarily unavailable")
    for topic in sorted(topics, reverse=True)[:8]:
        for suffix in ("", "/last"):
            try:
                events = staff_dates(forum(f"t/{topic}{suffix}.json"))
                with con:
                    con.executemany(
                        "INSERT INTO patches VALUES(?,?,?,?) ON CONFLICT(day,topic) DO UPDATE SET post=max(post,excluded.post)",
                        events,
                    )
                print("Blizzard", topic, len(events), "staff dates")
            except FEED_ERRORS as e:
                print("Blizzard", topic, type(e).__name__)


if __name__ == "__main__":
    con = db()
    init(con)
    for m in ["region", *sorted(MARKETS)]:
        try:
            tsm(con, m, Path(sys.argv[1]) if len(sys.argv) > 1 else None)
        except FEED_ERRORS as e:
            print("TSM", m, type(e).__name__)
    patches(con)
