"""HTTP boundary tests for Fresh Unified's fail-closed serving service."""
from __future__ import annotations

import http.client
import json
import os
import sys
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
from serve_fresh_unified_http import FreshRuntime, Handler, PromptTooLong


class FreshHttpBoundaryTests(unittest.TestCase):
    def setUp(self):
        with patch.dict(os.environ, {}, clear=True):
            self.runtime = FreshRuntime()
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.server.runtime = self.runtime
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.port = self.server.server_address[1]

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=2)

    def request(self, method, path, body=None, headers=None):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=3)
        conn.request(method, path, body=body, headers=headers or {})
        response = conn.getresponse()
        result = response.status, response.read()
        conn.close()
        return result

    def test_health_is_not_ready_without_promoted_artifacts(self):
        status, body = self.request("GET", "/healthz")
        self.assertEqual(status, 503)
        self.assertIn(b'"status": "training-required"', body)

    def test_generation_requires_authentication(self):
        status, body = self.request(
            "POST", "/v1/generate",
            body=b'{"prompt":"hello"}',
            headers={"Content-Type": "application/json"},
        )
        self.assertEqual(status, 401)
        self.assertEqual(body, b'{"error": "unauthorized"}')

    def test_unknown_route_is_not_found(self):
        status, _body = self.request("GET", "/internal")
        self.assertEqual(status, 404)

    def make_ready(self):
        """Stand in for a promoted model so the HTTP contract can be exercised."""
        self.runtime.status = "ready"
        self.runtime.serving_token = "t" * 32
        self.runtime.checkpoint_id = "ckpt-1"
        self.runtime.spec = {"contextLength": 40}
        self.runtime.merges = []
        self.calls = []

        def generate(prompt, max_new_tokens):
            self.calls.append((prompt, max_new_tokens))
            return "hello back"

        self.runtime.generate = generate

    def infer(self, **overrides):
        payload = {"modelId": "fresh-unified-1", "checkpointId": "ckpt-1",
                   "modality": "text", "input": "hello", "maxTokens": 768, **overrides}
        status, body = self.request(
            "POST", "/v1/infer", body=json.dumps(payload),
            headers={"Content-Type": "application/json", "Authorization": "Bearer " + "t" * 32},
        )
        return status, json.loads(body)

    def test_infer_matches_web_app_contract(self):
        self.make_ready()
        status, body = self.infer()
        self.assertEqual(status, 200)
        self.assertEqual(body, {"modelId": "fresh-unified-1", "checkpointId": "ckpt-1",
                                "modality": "text", "status": "ready", "text": "hello back"})
        self.assertEqual(self.calls, [("hello", 128)])

    def test_infer_rejects_wrong_identity(self):
        self.make_ready()
        self.assertEqual(self.infer(checkpointId="other")[0], 409)
        self.assertEqual(self.infer(modelId="other")[0], 400)
        self.assertEqual(self.infer(modality="image")[0], 400)
        self.runtime.checkpoint_id = ""
        self.assertEqual(self.infer(checkpointId="")[0], 409)
        self.assertEqual(self.calls, [])

    def test_infer_stays_closed_without_promoted_artifacts(self):
        self.runtime.serving_token = "t" * 32
        self.assertEqual(self.infer()[0], 503)

    def test_infer_drops_low_priority_optional_context_before_overflow(self):
        self.make_ready()
        status, body = self.infer(
            input="Q",
            promptSections={
                "required": ["R"],
                "optional": ["A" * 5, "B" * 5],
                "userRequest": "Q",
            },
        )
        self.assertEqual(status, 200)
        prompt, _count = self.calls[-1]
        self.assertIn("User request:\nQ", prompt)
        self.assertIn("A" * 5, prompt)
        self.assertNotIn("B" * 5, prompt)
        self.assertEqual(body["status"], "ready")

    def test_infer_reports_context_overflow_when_mandatory_content_cannot_fit(self):
        self.make_ready()
        status, body = self.infer(
            input="Q",
            promptSections={
                "required": ["R" * 100],
                "optional": ["optional"],
                "userRequest": "Q",
            },
        )
        self.assertEqual(status, 413)
        self.assertEqual(body, {"error": "prompt_exceeds_model_context"})
        self.assertEqual(self.calls, [])


if __name__ == "__main__":
    unittest.main()
