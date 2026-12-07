#!/usr/bin/env python3
"""وكيل الطباعة الحرارية لنظام نقاط البيع (ESC/POS).

بيشتغل على جهاز الكاشير، والمتصفح بيبعتله الإيصال نص، وهو بيحوّله أوامر ESC/POS
ويبعته للطابعة. المتصفح مالوش وصول مباشر للطابعة، فالوكيل ده الوسيط.

التشغيل:
    python3 tools/print-agent.py                 # يستمع على 127.0.0.1:9110
    python3 tools/print-agent.py --printer 192.168.1.50:9100
    python3 tools/print-agent.py --printer "POS-80" --windows
    python3 tools/print-agent.py --dry-run --out receipt.bin   # يحفظ الأوامر في ملف بدون طباعة

الاختبار:
    curl -s -X POST http://127.0.0.1:9110/print -H 'Content-Type: application/json' \
         -d '{"text":"اختبار طباعة\nسطر تاني","cut":true}'
    curl -s http://127.0.0.1:9110/health
"""
import argparse
import base64
import json
import socket
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ESC = b"\x1b"
INIT = ESC + b"@"                     # تهيئة الطابعة
ALIGN_CENTER = ESC + b"a\x01"
ALIGN_RIGHT = ESC + b"a\x02"
ALIGN_LEFT = ESC + b"a\x00"
BOLD_ON = ESC + b"E\x01"
BOLD_OFF = ESC + b"E\x00"
DOUBLE_ON = ESC + b"!\x11"            # خط مضاعف (عرض وارتفاع)
DOUBLE_OFF = ESC + b"!\x00"
CODEPAGE_AR = ESC + b"t\x16"          # CP864 (عربي) على معظم الطابعات الحرارية
FEED = b"\n\n\n"
CUT = ESC + b"i"                      # قطع جزئي (شائع) - بعض الموديلات تحتاج GS V
CUT_GS = b"\x1dVA\x00"

DEFAULT_ENCODING = "cp1256"  # الأكثر دعماً للعربي في طابعات ESC/POS الشائعة
AR_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩٫٬", "0123456789.,")


def normalize(text: str) -> str:
    """أرقام عربية -> إنجليزية: طابعات cp1256 مفيهاش الأرقام العربية."""
    return str(text).translate(AR_DIGITS)


def build_escpos(payload: dict, encoding: str = DEFAULT_ENCODING) -> bytes:
    """يحوّل الإيصال النصي إلى أوامر ESC/POS."""
    out = bytearray(INIT)
    if payload.get("codepage"):
        out += ESC + b"t" + bytes([int(payload["codepage"]) & 0xFF])
    header = payload.get("header")
    if header:
        out += ALIGN_CENTER + BOLD_ON + DOUBLE_ON
        out += normalize(header).encode(encoding, "replace")
        out += DOUBLE_OFF + BOLD_OFF + b"\n"
    body = payload.get("text", "")
    out += ALIGN_LEFT
    for line in str(body).splitlines():
        out += normalize(line).encode(encoding, "replace") + b"\n"
    if payload.get("cut", True):
        out += FEED + CUT + CUT_GS
    return bytes(out)


class Agent:
    def __init__(self, args):
        self.args = args

    def send(self, data: bytes) -> str:
        a = self.args
        if a.dry_run:
            with open(a.out, "wb") as f:
                f.write(data)
            return f"saved {len(data)} bytes to {a.out}"
        if a.windows:
            import win32print  # لا يعمل إلا على ويندوز مع pywin32
            h = win32print.OpenPrinter(a.printer)
            try:
                win32print.StartDocPrinter(h, 1, ("POS receipt", None, "RAW"))
                win32print.StartPagePrinter(h)
                win32print.WritePrinter(h, data)
                win32print.EndPagePrinter(h)
                win32print.EndDocPrinter(h)
            finally:
                win32print.ClosePrinter(h)
            return "sent to windows printer"
        host, _, port = a.printer.partition(":")
        with socket.create_connection((host, int(port or 9100)), timeout=5) as s:
            s.sendall(data)
        return f"sent to {host}:{port or 9100}"


def make_handler(agent: Agent):
    class Handler(BaseHTTPRequestHandler):
        def _cors(self):
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Allow-Methods", "POST, GET, OPTIONS")

        def _json(self, code, obj):
            body = json.dumps(obj, ensure_ascii=False).encode()
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self._cors()
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_OPTIONS(self):
            self.send_response(204)
            self._cors()
            self.end_headers()

        def do_GET(self):
            if self.path.startswith("/health"):
                self._json(200, {"ok": True, "printer": agent.args.printer, "dry_run": agent.args.dry_run})
            else:
                self._json(404, {"error": "not found"})

        def do_POST(self):
            if not self.path.startswith("/print"):
                return self._json(404, {"error": "not found"})
            length = int(self.headers.get("Content-Length") or 0)
            raw = self.rfile.read(length)
            try:
                payload = json.loads(raw or b"{}")
            except json.JSONDecodeError:
                return self._json(400, {"error": "bad json"})
            if payload.get("bytes"):
                data = base64.b64decode(payload["bytes"])
            else:
                data = build_escpos(payload, payload.get("encoding", agent.args.encoding))
            try:
                msg = agent.send(data)
                self._json(200, {"ok": True, "detail": msg})
            except Exception as e:  # noqa: BLE001
                self._json(500, {"error": str(e)})

        def log_message(self, fmt, *args):  # هادي: بدون طباعة كل طلب
            pass

    return Handler


def main(argv=None):
    ap = argparse.ArgumentParser(description="وكيل الطباعة الحرارية ESC/POS")
    ap.add_argument("--host", default="127.0.0.1", help="عنوان الاستماع (الافتراضي 127.0.0.1 فقط للأمان)")
    ap.add_argument("--port", type=int, default=9110)
    ap.add_argument("--printer", default="192.168.1.50:9100", help="IP:PORT للطابعة الشبكية أو اسم الطابعة على ويندوز")
    ap.add_argument("--windows", action="store_true", help="استخدم طابعة ويندوز بالاسم (يحتاج pywin32)")
    ap.add_argument("--encoding", default=DEFAULT_ENCODING, help="ترميز النص: cp1256 (افتراضي) أو cp864 أو utf-8")
    ap.add_argument("--dry-run", action="store_true", help="احفظ الأوامر في ملف بدل الطباعة")
    ap.add_argument("--out", default="receipt.bin")
    args = ap.parse_args(argv)
    if args.dry_run and args.out:
        open(args.out, "wb").close()
    agent = Agent(args)
    srv = ThreadingHTTPServer((args.host, args.port), make_handler(agent))
    print(f"print agent on http://{args.host}:{args.port} -> {args.printer} (dry_run={args.dry_run})", flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
