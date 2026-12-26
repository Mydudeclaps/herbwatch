"""Boundary tests for the standalone WSGI app, using a temporary database."""

import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import collect
import companion
import service
import web


class WebTests(unittest.TestCase):
    def setUp(self):
        folder = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(patch.object(service, "DB", Path(folder) / "test.sqlite"))
        self.invite = service.manage("guild", "invite")
        self.query = "market=forever.normal.alliance.us&ids=13463&source=HW1"

    def request(
        self, path="/api/herbwatch", status=200, method="GET", data=None, **extra
    ):
        body = json.dumps(data or {}).encode()
        env = {
            "HTTP_HOST": web.HOST,
            "PATH_INFO": path,
            "REQUEST_METHOD": method,
            "CONTENT_TYPE": "application/json",
            "CONTENT_LENGTH": str(len(body)),
            "wsgi.input": io.BytesIO(body),
            **extra,
        }
        headers = {}

        def start(result, pairs):
            self.assertEqual(int(result.split()[0]), status)
            headers.update(pairs)

        result = b"".join(web.app(env, start))
        self.assertEqual(headers["Cache-Control"], "private, no-store")
        return json.loads(result), headers

    def device(self, action, token, status=200):
        return self.request(
            "/herbwatch/v1/" + action,
            status,
            "POST",
            HTTP_AUTHORIZATION="Bearer " + token,
        )[0]

    def test_device_and_browser_scopes(self):
        self.request(QUERY_STRING=self.query, status=401)
        device = self.device("enroll", self.invite)
        self.device("enroll", self.invite, 401)
        token = device["token"]
        self.device("invite", token, 401)
        self.device("revoke", token, 401)
        self.assertEqual(service.manage("guild", "devices")[0]["id"], device["device"])
        for action in ("disconnect", "revoke"):
            code = self.device("pair", token)["code"]
            pair = {
                "method": "POST",
                "HTTP_X_HERBWATCH_ACTION": "pair",
                "HTTP_X_HERBWATCH_CODE": code,
            }
            self.request(**pair, HTTP_ORIGIN="https://example.invalid", status=401)
            result, headers = self.request(**pair, HTTP_ORIGIN=web.SITE)
            self.assertEqual(result, {"ok": True})
            self.request(**pair, HTTP_ORIGIN=web.SITE, status=401)
            for flag in ["Secure", "HttpOnly", "SameSite=Strict", "Path=/"]:
                self.assertIn(flag, headers["Set-Cookie"])
            cookie = headers["Set-Cookie"].split(";")[0]
            self.device("status", cookie.split("=")[1], 401)
            self.request(QUERY_STRING=self.query, HTTP_COOKIE=cookie)
            if action == "disconnect":
                self.request(
                    method="POST",
                    HTTP_ORIGIN=web.SITE,
                    HTTP_X_HERBWATCH_ACTION="disconnect",
                    HTTP_COOKIE=cookie,
                )
            else:
                service.manage("guild", "revoke", device["device"])
            self.request(QUERY_STRING=self.query, HTTP_COOKIE=cookie, status=401)
        self.device("status", token, 401)

    def test_public_boundaries(self):
        self.request(QUERY_STRING=self.query.replace("HW1", "tsm"))
        self.request(
            QUERY_STRING=self.query.replace("HW1", "tsm").replace("13463", "999"),
            status=400,
        )
        self.request(HTTP_HOST="example.invalid", status=403)
        self.request("/server/service.py", 404)
        self.request("/herbwatch/v1/upload", 401, "POST")
        self.request(
            "/herbwatch/v1/enroll",
            400,
            "POST",
            HTTP_AUTHORIZATION="Bearer " + self.invite,
            CONTENT_LENGTH="32769",
        )

    def test_network_destinations(self):
        for endpoint in [
            "file:///missing",
            "http://example.invalid",
            "https://example.invalid/",
        ]:
            with self.assertRaises(ValueError):
                collect.get(endpoint)
        for endpoint in [
            "http://example.invalid",
            "https://user@example.invalid",
            "https://example.invalid/path",
        ]:
            with self.assertRaises(ValueError):
                companion.origin(endpoint)
        self.assertIsNone(
            companion.NoRedirect().redirect_request(
                None, None, 302, "", {}, "https://example.invalid"
            )
        )
