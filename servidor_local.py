#!/usr/bin/env python3
"""
Servidor local de Góngora Research.

Sirve la web en http://localhost:8765. /api/aviones pide los aviones a OpenSky en el
momento (OpenSky no permite llamadas directas desde el navegador). En la web publicada
los descarga GitHub Actions (normalmente cada hora) y los sirve el Worker (src/worker.js).

Uso:   python3 servidor_local.py
"""
import json, os, sys, time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "scripts"))
from aviones import descargar  # noqa: E402  (mismo código que usa GitHub Actions)

PUERTO = int(os.environ.get("PORT", 8765))
_cache = {"t": 0, "body": None}


def aviones():
    if _cache["body"] and time.time() - _cache["t"] < 60:
        return _cache["body"]
    body = json.dumps(descargar(), separators=(",", ":")).encode()
    _cache.update(t=time.time(), body=body)
    return body


class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path.startswith("/api/aviones"):
            try:
                body, code = aviones(), 200
            except Exception as e:  # noqa: BLE001
                body, code = json.dumps({"error": str(e)}).encode(), 502
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)
            return
        return super().do_GET()

    def send_error(self, code, message=None, explain=None):
        # Igual que en Cloudflare: las direcciones que no existen muestran 404.html
        if code == 404 and os.path.isfile("404.html"):
            with open("404.html", "rb") as f:
                body = f.read()
            self.send_response(404)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)
            return
        super().send_error(code, message, explain)

    def end_headers(self):
        # En local siempre la última versión de cada archivo (sin caché del navegador)
        if not self.path.startswith("/api/"):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, fmt, *args):
        if "/api/" in (args[0] if args else ""):
            super().log_message(fmt, *args)


if __name__ == "__main__":
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    print(f"Góngora Research → http://localhost:{PUERTO}")
    ThreadingHTTPServer(("127.0.0.1", PUERTO), Handler).serve_forever()
