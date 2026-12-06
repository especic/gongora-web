#!/usr/bin/env python3
"""
Descarga de OpenSky Network la posición de todos los aviones y la guarda compactada.

Uso:   python3 scripts/aviones.py aviones.json

Lo ejecuta GitHub Actions, normalmente cada hora (.github/workflows/aviones.yml), y publica el
archivo como versión «aviones» del repositorio, de donde lo lee el Worker de Cloudflare:
OpenSky no acepta conexiones desde los servidores de Cloudflare. servidor_local.py usa
también la función descargar() para probar la web en tu ordenador.

Formato: {"time": segundos Unix de la lectura, "n": aviones, "fuente": "OpenSky Network",
          "a": [[lon, lat, altitud m, velocidad m/s, rumbo °, indicativo, país, en_tierra]]}

Opcional: con OPENSKY_CLIENT_ID y OPENSKY_CLIENT_SECRET (cuenta gratuita de OpenSky)
el cupo diario pasa de 400 a 4.000 créditos.
"""
import json, os, sys, time, urllib.parse, urllib.request

OPENSKY = "https://opensky-network.org/api/states/all"
TOKEN_URL = "https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token"
UA = {"User-Agent": "curl/8.7.1"}
MINIMO = 1000   # una lectura con menos aviones se considera errónea y no se publica


def token():
    cid, sec = os.environ.get("OPENSKY_CLIENT_ID"), os.environ.get("OPENSKY_CLIENT_SECRET")
    if not cid or not sec:
        return None
    body = urllib.parse.urlencode({"grant_type": "client_credentials", "client_id": cid, "client_secret": sec}).encode()
    req = urllib.request.Request(TOKEN_URL, data=body, headers={**UA, "Content-Type": "application/x-www-form-urlencoded"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)["access_token"]


def descargar(tok=None):
    headers = {**UA, **({"Authorization": f"Bearer {tok}"} if tok else {})}
    with urllib.request.urlopen(urllib.request.Request(OPENSKY, headers=headers), timeout=60) as r:
        d = json.load(r)
    out = []
    for s in d.get("states") or []:
        lon, lat = s[5], s[6]
        if lon is None or lat is None:
            continue
        alt = s[13] if s[13] is not None else s[7]
        out.append([round(lon, 3), round(lat, 3), round(alt or 0), round(s[9] or 0, 1),
                    round(s[10] or 0), (s[1] or "").strip(), s[2], 1 if s[8] else 0])
    return {"time": d.get("time"), "n": len(out), "fuente": "OpenSky Network", "a": out}


def main():
    destino = sys.argv[1] if len(sys.argv) > 1 else "aviones.json"
    tok = None
    try:
        tok = token()
    except Exception as e:  # noqa: BLE001
        print(f"Aviso: no se pudo usar la cuenta de OpenSky ({e}); se sigue sin cuenta", file=sys.stderr)
    for intento in range(1, 4):
        try:
            datos = descargar(tok)
            if datos["n"] < MINIMO:
                raise ValueError(f"solo {datos['n']} aviones")
            break
        except Exception as e:  # noqa: BLE001
            print(f"Intento {intento}: {e}", file=sys.stderr)
            if intento == 3:
                sys.exit("OpenSky no ha respondido bien; se mantiene la lectura anterior")
            time.sleep(20)
    with open(destino, "w", encoding="utf-8") as f:
        json.dump(datos, f, separators=(",", ":"))
    hora = time.strftime("%Y-%m-%d %H:%M:%S UTC", time.gmtime(datos["time"]))
    print(f"{datos['n']} aviones · lectura {hora} · {'con cuenta' if tok else 'sin cuenta'}")


if __name__ == "__main__":
    main()
