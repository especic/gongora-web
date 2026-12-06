#!/usr/bin/env python3
"""
Servidor local de Góngora Research.

Sirve la web en http://localhost:8765 y replica la función /api/aviones que en
producción ejecuta Cloudflare Pages (functions/api/aviones.js). OpenSky no permite
llamadas directas desde el navegador, por eso pasan por aquí.

Uso:   python3 servidor_local.py
"""
import json, os, time, urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

PUERTO = int(os.environ.get("PORT", 8765))
OPENSKY = "https://opensky-network.org/api/states/all"
_cache = {"t": 0, "body": None}


def aviones():
    if _cache["body"] and time.time() - _cache["t"] < 60:
        return _cache["body"]
    req = urllib.request.Request(OPENSKY, headers={"User-Agent": "curl/8.7.1"})
    with urllib.request.urlopen(req, timeout=45) as r:
        d = json.load(r)
    out = []
    for s in d.get("states") or []:
        lon, lat = s[5], s[6]
        if lon is None or lat is None:
            continue
        alt = s[13] if s[13] is not None else s[7]
        out.append([round(lon, 3), round(lat, 3), round(alt or 0), round(s[9] or 0, 1),
                    round(s[10] or 0), (s[1] or "").strip(), s[2], 1 if s[8] else 0])
    body = json.dumps({"time": d.get("time"), "n": len(out), "fuente": "OpenSky Network", "a": out},
                      separators=(",", ":")).encode()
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
        # Igual que Cloudflare Pages: las direcciones que no existen muestran 404.html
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
