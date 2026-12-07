#!/usr/bin/env python3
"""اختبارات وكيل الطباعة الحرارية.

التشغيل من جذر المستودع:
    python3 tests/test_print_agent.py
"""
import importlib.util
import json
import os
import tempfile
import threading
import unittest
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

AGENT_PATH = Path(__file__).resolve().parent.parent / "tools" / "print-agent.py"
spec = importlib.util.spec_from_file_location("print_agent", AGENT_PATH)
pa = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pa)


class BuildEscPos(unittest.TestCase):
    def test_starts_with_init_and_ends_with_cut(self):
        out = pa.build_escpos({"text": "hello"})
        self.assertTrue(out.startswith(pa.INIT))
        self.assertTrue(out.endswith(pa.CUT + pa.CUT_GS))

    def test_cut_can_be_disabled(self):
        out = pa.build_escpos({"text": "hello", "cut": False})
        self.assertFalse(out.endswith(pa.CUT + pa.CUT_GS))
        self.assertTrue(out.endswith(b"hello\n"))

    def test_header_is_centered_bold_double(self):
        out = pa.build_escpos({"header": "سوبر ماركت", "text": ""})
        self.assertIn(pa.ALIGN_CENTER + pa.BOLD_ON + pa.DOUBLE_ON, out)
        self.assertIn(pa.DOUBLE_OFF + pa.BOLD_OFF, out)
        self.assertIn("سوبر ماركت".encode("cp1256"), out)

    def test_arabic_body_encodes_cp1256(self):
        out = pa.build_escpos({"text": "فاتورة رقم 7\nالإجمالي: 9.00"})
        self.assertIn("فاتورة رقم 7".encode("cp1256"), out)
        self.assertIn("الإجمالي: 9.00".encode("cp1256"), out)

    def test_arabic_indic_digits_become_ascii(self):
        out = pa.build_escpos({"text": "٧ ديسمبر ٢٠٢٦ · ٩٫٠٠ ج.م"})
        self.assertIn("7 ديسمبر 2026 · 9.00 ج.م".encode("cp1256"), out)
        # أي رقم عربي فاضل كان اتحوّل لعلامة استفهام لأن cp1256 مفيهاش الأرقام العربية
        self.assertNotIn(b"?", out)

    def test_codepage_override(self):
        out = pa.build_escpos({"text": "x", "codepage": 22})
        self.assertIn(pa.ESC + b"t" + bytes([22]), out)

    def test_unencodable_chars_are_replaced_not_crashing(self):
        out = pa.build_escpos({"text": "emoji 🧾 test"})
        self.assertIn(b"emoji ", out)


class Normalize(unittest.TestCase):
    def test_digits_and_separators(self):
        self.assertEqual(pa.normalize("١٢٣٫٤٥٬٦"), "123.45,6")

    def test_plain_text_untouched(self):
        self.assertEqual(pa.normalize("Total 12.50"), "Total 12.50")


class HttpAgent(unittest.TestCase):
    """يشغّل الوكيل فعلياً على منفذ حر في وضع dry-run ويتكلم معه HTTP."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.out = os.path.join(self.tmp, "receipt.bin")
        args = pa.main.__globals__["argparse"].Namespace(
            host="127.0.0.1", port=0, printer="127.0.0.1:9100", windows=False,
            encoding=pa.DEFAULT_ENCODING, dry_run=True, out=self.out,
        )
        self.srv = ThreadingHTTPServer(("127.0.0.1", 0), pa.make_handler(pa.Agent(args)))
        self.port = self.srv.server_address[1]
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()

    def tearDown(self):
        self.srv.shutdown()
        self.srv.server_close()

    def _post(self, payload):
        req = urllib.request.Request(
            f"http://127.0.0.1:{self.port}/print",
            data=json.dumps(payload, ensure_ascii=False).encode(),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=5) as r:
            return r.status, json.loads(r.read().decode())

    def test_health(self):
        with urllib.request.urlopen(f"http://127.0.0.1:{self.port}/health", timeout=5) as r:
            body = json.loads(r.read().decode())
        self.assertEqual(r.status, 200)
        self.assertTrue(body["ok"])
        self.assertTrue(body["dry_run"])

    def test_print_writes_escpos_file(self):
        status, body = self._post({"header": "سوبر ماركت النور", "text": "فاتورة رقم ٧\nالإجمالي: ٩٫٠٠", "cut": True})
        self.assertEqual(status, 200)
        self.assertTrue(body["ok"])
        data = Path(self.out).read_bytes()
        self.assertTrue(data.startswith(pa.INIT))
        self.assertTrue(data.endswith(pa.CUT + pa.CUT_GS))
        self.assertIn("فاتورة رقم 7".encode("cp1256"), data)

    def test_bad_json_is_400(self):
        req = urllib.request.Request(
            f"http://127.0.0.1:{self.port}/print", data=b"{not json",
            headers={"Content-Type": "application/json"}, method="POST",
        )
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            urllib.request.urlopen(req, timeout=5)
        self.assertEqual(ctx.exception.code, 400)

    def test_unknown_path_is_404(self):
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            urllib.request.urlopen(f"http://127.0.0.1:{self.port}/nope", timeout=5)
        self.assertEqual(ctx.exception.code, 404)


if __name__ == "__main__":
    unittest.main(verbosity=2)
