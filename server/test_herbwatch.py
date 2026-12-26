import sqlite3
import unittest

import collect
import companion
import service


class HerbwatchTests(unittest.TestCase):
    def setUp(self):
        self.con = sqlite3.connect(":memory:")
        self.con.row_factory = sqlite3.Row
        self.addCleanup(self.con.close)
        service.init(self.con)
        self.owner = service.create_device(self.con, "first", 1)["token"]

    def call(self, path, key, **payload):
        return service.handle(self.con, path, payload, key)

    def view(self, key):
        code = self.call("pair", key)["code"]
        session = self.call("redeem", code)["session"]
        with self.assertRaises(PermissionError):
            self.call("redeem", code)
        return session

    def test_permissions(self):
        invite = service.ticket(self.con, "test-owner", "invite", service.DAY)
        self.con.execute("UPDATE devices SET id=? WHERE owner=1", ("test-owner",))
        member = self.call("enroll", invite)
        key = member["token"]
        session = self.view(key)
        with self.assertRaises(PermissionError):
            self.call("enroll", invite)
        with self.assertRaises(PermissionError):
            self.call("invite", key)
        market = "forever.normal.alliance.us"
        rows = [["HW1", market, service.now(), 13463, 1200]]
        with self.assertRaises(ValueError):
            self.call("upload", key, rows=rows, character="ignored")
        with self.assertRaises(PermissionError):
            self.call("upload", session, rows=rows)
        for added in (1, 0):
            self.assertEqual(self.call("upload", key, rows=rows)["added"], added)
        query = {"market": market, "source": "HW1", "ids": [13463]}
        self.assertEqual(len(self.call("read", session, **query)["items"][13463]), 1)
        other = self.view(service.create_device(self.con, "second", 1)["token"])
        self.assertEqual(self.call("read", other, **query)["items"][13463], [])
        self.con.execute("UPDATE devices SET revoked=1 WHERE id=?", (member["device"],))
        with self.assertRaises(PermissionError):
            self.call("read", session, **query)
        with self.assertRaises(PermissionError):
            self.call("upload", key, rows=rows)

    def test_save(self):
        self.assertEqual(service.ITEM_IDS, companion.ITEM_IDS)
        raw = b'private "TS1:forever.normal.alliance.us:1767225601:13463:90" "HW1:forever.normal.alliance.us:1767225601:999:1"'
        self.assertEqual(
            list(companion.parse(raw)),
            [("TS1", "forever.normal.alliance.us", 1767225601, 13463, 90)],
        )

    def test_all_categories(self):
        for i in (13463, 16204, 8170, 14047, 13444, 15997, 18042, 274388):
            raw = f'"HW1:forever.normal.alliance.us:1767225601:{i}:10"'.encode()
            records = [list(r) for r in companion.parse(raw)]
            self.assertEqual(len(records), 1)
            self.assertEqual(self.call("upload", self.owner, rows=records)["added"], 1)

    def test_staff_only(self):
        post = {
            "staff": True,
            "post_number": 29,
            "cooked": "<h2 id='day'>December 18, 2026</h2>",
        }
        topic = {
            "id": 2403040,
            "title": "WoW Forever Hotfixes",
            "post_stream": {
                "posts": [
                    post,
                    dict(post, staff=False),
                    dict(post, hidden=True),
                    dict(post, cooked="<p>Jan 2</p>"),
                ]
            },
        }
        self.assertEqual(
            collect.staff_dates(topic), [("2026-12-18", 2403040, 29, "Hotfix")]
        )
        self.assertEqual(collect.staff_dates(dict(topic, title="Retail hotfixes")), [])
