"""Real HTTP requests to the endpoint. Modal and the CAD build are stand-ins.

    cd services/cad_worker
    uv run --with fastapi --with httpx python -m unittest test_auth
"""
import importlib
import os
import sys
import types
import unittest
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient


class ImageStub:
    @classmethod
    def debian_slim(cls, **kwargs): return cls()
    def pip_install_from_requirements(self, *args): return self


class AppStub:
    def __init__(self, *args): pass
    def function(self, **kwargs): return lambda function: function
    def local_entrypoint(self): return lambda function: function


modal_stub = types.SimpleNamespace(
    Image=ImageStub, App=AppStub,
    Secret=types.SimpleNamespace(from_name=lambda name: None),
    fastapi_endpoint=lambda **kwargs: lambda function: function,
)
with patch.dict(sys.modules, {"modal": modal_stub}):
    worker = importlib.import_module("modal_app")

http = FastAPI()
http.post("/")(worker.generate_endpoint)
KEY = "test-only-shared-key"


class CadWorkerAuthTests(unittest.TestCase):
    def setUp(self):
        for patcher in (patch.dict(os.environ, {"CAD_WORKER_API_KEY": KEY}),
                        patch.object(worker, "generate", return_value={"provider": "cadquery-worker"})):
            started = patcher.start()
            self.addCleanup(patcher.stop)
        self.generate = started
        self.client = TestClient(http)

    def test_no_key_configured_refuses_everyone(self):
        for unset in ("", "   "):
            with patch.dict(os.environ, {"CAD_WORKER_API_KEY": unset}):
                for headers in ({}, {"Authorization": f"Bearer {unset}"}, {"Authorization": f"Bearer {KEY}"}):
                    self.assertEqual(self.client.post("/", json={}, headers=headers).status_code, 503)
        self.generate.assert_not_called()

    def test_missing_or_wrong_key_never_builds(self):
        for headers in ({}, {"Authorization": "Bearer wrong"}, {"Authorization": KEY},
                        [("Authorization", f"Bearer {KEY}"), ("Authorization", "Bearer wrong")]):
            response = self.client.post("/", json={}, headers=headers)
            self.assertEqual(response.status_code, 401)
            self.assertNotIn(KEY, response.text)
        self.generate.assert_not_called()

    def test_right_key_builds_once(self):
        payload = {"prompt": "a small box"}
        response = self.client.post("/", json=payload, headers={"Authorization": f"Bearer {KEY}"})
        self.assertEqual(response.status_code, 200)
        self.generate.assert_called_once_with(payload)


if __name__ == "__main__":
    unittest.main()
