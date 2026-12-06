#!/usr/bin/env python3
"""
Datos de España (nacionales, por comunidad autónoma y por provincia) y líderes actuales.

Uso:   python3 scripts/espana.py

Genera:
  datos/espana/espana.json   indicadores del INE y Eurostat + presidentes y alcaldes (Wikidata)
  datos/mundo/lideres.json   jefe de Estado y de Gobierno de cada país (Wikidata)

Lo ejecuta GitHub Actions cada día (.github/workflows/datos.yml). Solo usa Python estándar.
Si una fuente falla, se conserva el dato anterior de ese bloque y se avisa en el registro.

Fuentes:
  INE   Contabilidad Regional (tablas 82284, 82285, 82286), EPA (65349, 14506),
        IPC (76134, 76136, 76141), Contabilidad Nacional Trimestral (67822),
        Estadística Continua de Población (59583)
  Eurostat   población a 1 de enero por NUTS 2 y 3 (demo_r_pjanaggr3), deuda pública (gov_10q_ggdebt)
  Wikidata   cargos con mandato en vigor (sin fecha de fin), por su API normal y, si falla, por SPARQL.
             Si pide esperar demasiado, se desiste y se conserva lo que había.
"""
import json, os, re, sys, time, unicodedata, urllib.error, urllib.parse, urllib.request
from datetime import datetime, timezone

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UA = {"User-Agent": "curl/8.7.1"}   # el INE rechaza algunos agentes; Wikidata pide uno descriptivo (ver wikidata())
UA_WIKIDATA = "datos-abiertos-diarios/1.0 (Python urllib)"

# ---------------------------------------------------------------------------
# Territorios: código INE, nombre, ISO 3166-2, NUTS y capital
# ---------------------------------------------------------------------------
CCAA = [  # código, nombre, ISO, NUTS2
    ("01", "Andalucía", "ES-AN", "ES61"), ("02", "Aragón", "ES-AR", "ES24"), ("03", "Principado de Asturias", "ES-AS", "ES12"),
    ("04", "Illes Balears", "ES-IB", "ES53"), ("05", "Canarias", "ES-CN", "ES70"), ("06", "Cantabria", "ES-CB", "ES13"),
    ("07", "Castilla y León", "ES-CL", "ES41"), ("08", "Castilla-La Mancha", "ES-CM", "ES42"), ("09", "Cataluña", "ES-CT", "ES51"),
    ("10", "Comunitat Valenciana", "ES-VC", "ES52"), ("11", "Extremadura", "ES-EX", "ES43"), ("12", "Galicia", "ES-GA", "ES11"),
    ("13", "Comunidad de Madrid", "ES-MD", "ES30"), ("14", "Región de Murcia", "ES-MC", "ES62"), ("15", "Comunidad Foral de Navarra", "ES-NC", "ES22"),
    ("16", "País Vasco", "ES-PV", "ES21"), ("17", "La Rioja", "ES-RI", "ES23"), ("18", "Ceuta", "ES-CE", "ES63"), ("19", "Melilla", "ES-ML", "ES64"),
]
PROV = [  # código, nombre, comunidad, ISO, NUTS3 (varios en las islas), capital
    ("01", "Araba/Álava", "16", "ES-VI", ["ES211"], "Vitoria-Gasteiz"), ("02", "Albacete", "08", "ES-AB", ["ES421"], "Albacete"),
    ("03", "Alicante/Alacant", "10", "ES-A", ["ES521"], "Alicante"), ("04", "Almería", "01", "ES-AL", ["ES611"], "Almería"),
    ("05", "Ávila", "07", "ES-AV", ["ES411"], "Ávila"), ("06", "Badajoz", "11", "ES-BA", ["ES431"], "Badajoz"),
    ("07", "Illes Balears", "04", "ES-PM", ["ES531", "ES532", "ES533"], "Palma"), ("08", "Barcelona", "09", "ES-B", ["ES511"], "Barcelona"),
    ("09", "Burgos", "07", "ES-BU", ["ES412"], "Burgos"), ("10", "Cáceres", "11", "ES-CC", ["ES432"], "Cáceres"),
    ("11", "Cádiz", "01", "ES-CA", ["ES612"], "Cádiz"), ("12", "Castellón/Castelló", "10", "ES-CS", ["ES522"], "Castellón de la Plana"),
    ("13", "Ciudad Real", "08", "ES-CR", ["ES422"], "Ciudad Real"), ("14", "Córdoba", "01", "ES-CO", ["ES613"], "Córdoba"),
    ("15", "A Coruña", "12", "ES-C", ["ES111"], "A Coruña"), ("16", "Cuenca", "08", "ES-CU", ["ES423"], "Cuenca"),
    ("17", "Girona", "09", "ES-GI", ["ES512"], "Girona"), ("18", "Granada", "01", "ES-GR", ["ES614"], "Granada"),
    ("19", "Guadalajara", "08", "ES-GU", ["ES424"], "Guadalajara"), ("20", "Gipuzkoa", "16", "ES-SS", ["ES212"], "San Sebastián"),
    ("21", "Huelva", "01", "ES-H", ["ES615"], "Huelva"), ("22", "Huesca", "02", "ES-HU", ["ES241"], "Huesca"),
    ("23", "Jaén", "01", "ES-J", ["ES616"], "Jaén"), ("24", "León", "07", "ES-LE", ["ES413"], "León"),
    ("25", "Lleida", "09", "ES-L", ["ES513"], "Lleida"), ("26", "La Rioja", "17", "ES-LO", ["ES230"], "Logroño"),
    ("27", "Lugo", "12", "ES-LU", ["ES112"], "Lugo"), ("28", "Madrid", "13", "ES-M", ["ES300"], "Madrid"),
    ("29", "Málaga", "01", "ES-MA", ["ES617"], "Málaga"), ("30", "Murcia", "14", "ES-MU", ["ES620"], "Murcia"),
    ("31", "Navarra", "15", "ES-NA", ["ES220"], "Pamplona"), ("32", "Ourense", "12", "ES-OR", ["ES113"], "Ourense"),
    ("33", "Asturias", "03", "ES-O", ["ES120"], "Oviedo"), ("34", "Palencia", "07", "ES-P", ["ES414"], "Palencia"),
    ("35", "Las Palmas", "05", "ES-GC", ["ES704", "ES705", "ES708"], "Las Palmas de Gran Canaria"), ("36", "Pontevedra", "12", "ES-PO", ["ES114"], "Pontevedra"),
    ("37", "Salamanca", "07", "ES-SA", ["ES415"], "Salamanca"), ("38", "Santa Cruz de Tenerife", "05", "ES-TF", ["ES703", "ES706", "ES707", "ES709"], "Santa Cruz de Tenerife"),
    ("39", "Cantabria", "06", "ES-S", ["ES130"], "Santander"), ("40", "Segovia", "07", "ES-SG", ["ES416"], "Segovia"),
    ("41", "Sevilla", "01", "ES-SE", ["ES618"], "Sevilla"), ("42", "Soria", "07", "ES-SO", ["ES417"], "Soria"),
    ("43", "Tarragona", "09", "ES-T", ["ES514"], "Tarragona"), ("44", "Teruel", "02", "ES-TE", ["ES242"], "Teruel"),
    ("45", "Toledo", "08", "ES-TO", ["ES425"], "Toledo"), ("46", "Valencia/València", "10", "ES-V", ["ES523"], "Valencia"),
    ("47", "Valladolid", "07", "ES-VA", ["ES418"], "Valladolid"), ("48", "Bizkaia", "16", "ES-BI", ["ES213"], "Bilbao"),
    ("49", "Zamora", "07", "ES-ZA", ["ES419"], "Zamora"), ("50", "Zaragoza", "02", "ES-Z", ["ES243"], "Zaragoza"),
    ("51", "Ceuta", "18", "ES-CE", ["ES630"], "Ceuta"), ("52", "Melilla", "19", "ES-ML", ["ES640"], "Melilla"),
]
UNIPROV = {"03": "33", "06": "39", "13": "28", "14": "30", "15": "31", "17": "26", "18": "51", "19": "52"}  # comunidad → su única provincia


def norm(s):
    """Normaliza los nombres del INE: «Coruña, A» → «a coruna», «Madrid, Comunidad de» → «madrid»."""
    s = unicodedata.normalize("NFD", s).encode("ascii", "ignore").decode().lower().strip()
    s = s.split("/")[0].strip()
    s = re.sub(r",\s*(comunidad foral de|comunidad de|principado de|region de|comunitat)$", "", s)
    m = re.match(r"^(.*),\s*(a|la|las|el|los|illes)$", s)
    if m: s = f"{m.group(2)} {m.group(1)}"
    s = re.sub(r"^(comunidad foral de|comunidad de|principado de|region de|illes)\s+", "", s)
    return re.sub(r"\s+", " ", re.sub(r"[^a-z ]", "", s.replace("-", " "))).strip()


ALIAS_CCAA = {norm(n): c for c, n, _, _ in CCAA}
ALIAS_CCAA.update({"balears": "04", "castilla la mancha": "08", "comunitat valenciana": "10", "valenciana": "10", "pais vasco": "16", "navarra": "15", "rioja": "17", "la rioja": "17", "madrid": "13", "murcia": "14", "asturias": "03"})
ALIAS_PROV = {norm(n): c for c, n, *_ in PROV}
ALIAS_PROV.update({"araba": "01", "alava": "01", "alicante": "03", "balears": "07", "illes balears": "07", "castellon": "12", "a coruna": "15", "coruna": "15", "las palmas": "35", "palmas": "35", "la rioja": "26", "rioja": "26", "valencia": "46"})

# ---------------------------------------------------------------------------
# Descargas
# ---------------------------------------------------------------------------
def get_json(url, intentos=3, espera=8, data=None, headers=None, max_pausa=300):
    for i in range(intentos):
        try:
            req = urllib.request.Request(url, data=data, headers={**UA, **(headers or {})})
            with urllib.request.urlopen(req, timeout=90) as r:
                return json.load(r)
        except Exception as e:  # noqa: BLE001
            if i == intentos - 1: raise
            pausa = espera
            if isinstance(e, urllib.error.HTTPError) and e.code in (429, 503):   # «demasiadas peticiones»: esperar lo que pide el servidor
                try: pausa = max(espera, int(e.headers.get("Retry-After") or 60) + 1)
                except ValueError: pausa = 61
            if pausa > max_pausa:   # si pide esperar demasiado, se desiste y se conserva lo anterior
                raise RuntimeError(f"el servidor pide esperar {pausa} s ({e})") from e
            print(f"  reintento en {pausa} s ({e})", file=sys.stderr); time.sleep(pausa)


def ine(tabla, nult=1):
    return get_json(f"https://servicios.ine.es/wstempus/js/ES/DATOS_TABLA/{tabla}?nult={nult}")


def periodo(d):
    """Periodo legible del INE: 2026T3, 2026-11 o 2025."""
    a, p = d["Anyo"], d["FK_Periodo"]
    if 19 <= p <= 22: return f"{a}T{p - 18}"
    if 1 <= p <= 12: return f"{a}-{p:02d}"
    return str(a)


def puntos(serie):
    """Datos de una serie del INE, de más antiguo a más reciente, sin valores secretos o vacíos."""
    return [[periodo(d), round(d["Valor"], 4)] for d in sorted(serie.get("Data", []), key=lambda d: d["Fecha"]) if d.get("Valor") is not None and not d.get("Secreto")]


def por_territorio(series, patron, alias, grupo="t"):
    """Agrupa las series cuyo nombre encaja con el patrón por código de territorio."""
    out = {}
    rx = re.compile(patron)
    for s in series:
        m = rx.match(s["Nombre"].strip())
        if not m: continue
        nombre = m.group(grupo)
        if nombre.strip().lower() == "total nacional": cod = "ES"
        else: cod = alias.get(norm(nombre))
        if cod and cod not in out:
            p = puntos(s)
            if p: out[cod] = p
    return out


def eurostat(dataset, params):
    q = urllib.parse.urlencode(params, doseq=True)
    d = get_json(f"https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/{dataset}?{q}")
    geo = d["dimension"]["geo"]["category"]["index"]; tiempo = d["dimension"]["time"]["category"]["index"]
    ntiempo = len(tiempo); out = {}
    inv_t = {i: t for t, i in tiempo.items()}
    for g, gi in geo.items():
        serie = [[inv_t[t], d["value"][str(gi * ntiempo + t)]] for t in range(ntiempo) if str(gi * ntiempo + t) in d["value"]]
        if serie: out[g] = serie
    return out


def wikidata(consulta):
    url = "https://query.wikidata.org/sparql?" + urllib.parse.urlencode({"query": consulta, "format": "json"})
    return get_json(url, intentos=4, max_pausa=130, headers={"Accept": "application/sparql-results+json", "User-Agent": UA_WIKIDATA})["results"]["bindings"]


def elegir_cargo(filas):
    """Entre varias declaraciones sin fecha de fin, la preferida y, si no, la de inicio más reciente."""
    if not filas: return None
    filas.sort(key=lambda f: (f.get("rank", {}).get("value", "").endswith("PreferredRank"), f.get("inicio", {}).get("value", "")), reverse=True)
    f = filas[0]
    nombre = f["pLabel"]["value"]
    if re.match(r"^Q\d+$", nombre): return None
    return {"nombre": nombre, "desde": f.get("inicio", {}).get("value", "")[:10] or None, "wikidata": f["p"]["value"].rsplit("/", 1)[-1]}


def ultimo(serie):
    return {"v": serie[-1][1], "p": serie[-1][0]} if serie else None


def bloque_regional():
    """Indicadores por comunidad y provincia (último dato y pequeñas series para los gráficos)."""
    ccaa = {c: {} for c, *_ in CCAA}; prov = {c: {} for c, *_ in PROV}; nac = {}

    # PIB y PIB per cápita (Contabilidad Regional, anual). Los datos base vienen en miles de euros.
    for tabla, clave, factor in [(82284, "pib", 1000), (82285, "pibpc", 1)]:
        series = ine(tabla, 10)
        for alias, destino in [(ALIAS_CCAA, ccaa), (ALIAS_PROV, prov)]:
            datos = por_territorio(series, r"^(?P<t>[^.]+)\. Dato base\. Producto interior bruto", alias)
            for cod, s in datos.items():
                s = [[p, round(v * factor)] for p, v in s]
                if cod == "ES": nac[clave] = s
                elif cod in destino: destino[cod][clave] = s
    # Crecimiento real del PIB por comunidad (volumen)
    for cod, s in por_territorio(ine(82286, 10), r"^(?P<t>[^.]+)\. Tasa de Variación Interanual\. Producto interior bruto", ALIAS_CCAA).items():
        if cod == "ES": nac["crec"] = s
        elif cod in ccaa: ccaa[cod]["crec"] = s

    # EPA: tasas de paro, actividad y empleo por provincia (trimestral) y paro por comunidad
    epa = ine(65349, 20)
    for clave, nombre in [("paro", "paro de la población"), ("actividad", "actividad"), ("empleo", "empleo de la población")]:
        for cod, s in por_territorio(epa, rf"^Tasa de {nombre}\. (?P<t>[^.]+)\. Ambos sexos\. Total\.?$", ALIAS_PROV).items():
            if cod == "ES": nac[clave] = s
            elif cod in prov: prov[cod][clave] = s
    for cod, s in por_territorio(ine(14506, 20), r"^Tasa de paro de la población\. Ambos sexos\. (?P<t>[^.]+)\. Total\.?$", ALIAS_CCAA).items():
        if cod in ccaa: ccaa[cod]["paro"] = s

    # IPC: variación anual (mensual)
    for tabla, alias, destino in [(76136, ALIAS_CCAA, ccaa), (76141, ALIAS_PROV, prov)]:
        for cod, s in por_territorio(ine(tabla, 24), r"^(?P<t>[^.]+)\. Índice general\. Variación anual\.?$", alias).items():
            if cod in destino: destino[cod]["ipc"] = s

    # Población a 1 de enero (Eurostat, a partir de los datos del INE)
    geos = [n for *_, ns, _ in PROV for n in ns] + [n2 for *_, n2 in CCAA] + ["ES"]
    pob = eurostat("demo_r_pjanaggr3", {"sex": "T", "age": "TOTAL", "unit": "NR", "geo": geos, "lastTimePeriod": 6})
    for c, *_, n2 in CCAA:
        if n2 in pob: ccaa[c]["pob"] = pob[n2]
    for c, _, _, _, ns, _ in PROV:
        if all(n in pob for n in ns):
            años = sorted(set.intersection(*[set(a for a, _ in pob[n]) for n in ns]))
            prov[c]["pob"] = [[a, sum(dict(pob[n])[a] for n in ns)] for a in años]

    # Las comunidades de una sola provincia comparten los datos que falten
    for cc, pr in UNIPROV.items():
        for k, v in ccaa[cc].items(): prov[pr].setdefault(k, v)
        for k, v in prov[pr].items(): ccaa[cc].setdefault(k, v)
    return ccaa, prov, nac


def bloque_nacional(nac):
    """Indicadores de España con series largas para los gráficos."""
    out = {}
    cntr = ine(67822, 44)
    for s in cntr:
        n = s["Nombre"]
        if n.startswith("Total Nacional. Datos ajustados de estacionalidad y calendario. Producto interior bruto a precios de mercado. Variación anual"): out["pib_anual"] = puntos(s)
        if n.startswith("Total Nacional. Datos ajustados de estacionalidad y calendario. Producto interior bruto a precios de mercado. Variación trimestral"): out["pib_trim"] = puntos(s)
    epa = ine(65349, 44)
    for s in epa:
        if re.match(r"^Tasa de paro de la población\. (Ambos sexos\. Total Nacional|Total Nacional\. Ambos sexos)\. Total", s["Nombre"]): out["paro"] = puntos(s)
    for s in ine(76134, 130):
        if s["Nombre"].startswith("Nacional. Índice general. Variación anual"): out["ipc"] = puntos(s)
    for s in ine(59583, 12):
        if s["Nombre"].startswith("Total Nacional. Todas las edades. Total"): out["pob"] = puntos(s)
    try:
        deuda = eurostat("gov_10q_ggdebt", {"geo": "ES", "unit": "PC_GDP", "sector": "S13", "na_item": "GD", "lastTimePeriod": 24})
        if "ES" in deuda: out["deuda"] = [[p.replace("-Q", "T"), v] for p, v in deuda["ES"]]
    except Exception as e:  # noqa: BLE001
        print(f"Aviso: deuda pública no disponible ({e})", file=sys.stderr)
    for k in ("pib", "pibpc", "crec"):
        if k in nac: out[k] = nac[k]
    return out


def cargos(clave, cuerpo, agrupar):
    """Consulta sencilla de cargos vigentes. Wikidata responde rápido a consultas pequeñas y separadas."""
    filas = wikidata(f"""
SELECT ?{clave} ?p ?pLabel ?inicio ?rank WHERE {{
  {cuerpo}
  ?st wikibase:rank ?rank . FILTER(?rank != wikibase:DeprecatedRank)
  FILTER NOT EXISTS {{ ?st pq:P582 ?fin }}
  OPTIONAL {{ ?st pq:P580 ?inicio }}
  SERVICE wikibase:label {{ bd:serviceParam wikibase:language "es,en". }}
}}""")
    time.sleep(3)   # sin prisas: Wikidata limita las consultas seguidas
    grupos = {}
    for f in filas: grupos.setdefault(agrupar(f), []).append(f)
    return {k: elegir_cargo(v) for k, v in grupos.items()}


def bloque_lideres_espana():
    v_ccaa = " ".join(f'"{i}"' for _, _, i, _ in CCAA)
    v_prov = " ".join(f'"{i}"' for _, _, _, i, _, _ in PROV)
    por_iso = lambda f: f["iso"]["value"]  # noqa: E731
    out = {}
    # Presidentes de las comunidades y ciudades autónomas, y de las diputaciones o cabildos (P6)
    for vals in (v_ccaa, v_prov):
        for iso, c in cargos("iso", f"VALUES ?iso {{ {vals} }} ?item wdt:P300 ?iso . ?item p:P6 ?st . ?st ps:P6 ?p .", por_iso).items():
            out[(iso, "gobierno")] = c
    # Alcaldes de las capitales de provincia (P6 de la capital, P36)
    for iso, c in cargos("iso", f"VALUES ?iso {{ {v_prov} }} ?item wdt:P300 ?iso ; wdt:P36 ?cap . ?cap p:P6 ?st . ?st ps:P6 ?p .", por_iso).items():
        out[(iso, "alcalde")] = c
    nacion = {
        "jefe_estado": cargos("x", "wd:Q29 p:P35 ?st . ?st ps:P35 ?p . BIND(1 AS ?x)", lambda f: 1).get(1),
        "jefe_gobierno": cargos("x", "wd:Q29 p:P6 ?st . ?st ps:P6 ?p . BIND(1 AS ?x)", lambda f: 1).get(1),
    }
    return out, nacion


def bloque_lideres_mundo():
    paises = "?c wdt:P31 wd:Q3624078 ; wdt:P298 ?iso3 . FILTER NOT EXISTS { ?c wdt:P576 ?disuelto }"
    por_iso = lambda f: f["iso3"]["value"]  # noqa: E731
    estado = cargos("iso3", f"{paises} ?c p:P35 ?st . ?st ps:P35 ?p .", por_iso)
    gobierno = cargos("iso3", f"{paises} ?c p:P6 ?st . ?st ps:P6 ?p .", por_iso)
    return {iso: {"jefe_estado": estado.get(iso), "jefe_gobierno": gobierno.get(iso)} for iso in set(estado) | set(gobierno)}


# ---------------------------------------------------------------------------
# Wikidata por su API normal (www.wikidata.org/w/api.php). Es otro servicio que el de
# consultas SPARQL y sigue funcionando cuando aquel está saturado: unas 30 peticiones para España.
# Para los ~195 países no compensa (cada país pesa varios MB por esta vía): esos van por SPARQL.
# ---------------------------------------------------------------------------
WD_API = "https://www.wikidata.org/w/api.php"


def wd_api(**params):
    url = WD_API + "?" + urllib.parse.urlencode({**params, "format": "json", "maxlag": 5})
    r = get_json(url, intentos=4, max_pausa=130, headers={"User-Agent": UA_WIKIDATA})
    if "error" in r: raise RuntimeError(r["error"].get("info") or r["error"].get("code"))
    time.sleep(1.5)   # sin prisas
    return r


def wd_buscar(expresion):
    """Elementos que cumplen una declaración (haswbstatement admite varias separadas por «|», que equivale a «o»)."""
    r = wd_api(action="query", list="search", srsearch=f"haswbstatement:{expresion}", srnamespace=0, srlimit=500, srprop="")
    return [h["title"] for h in r["query"]["search"]]


def wd_entidades(ids, props="claims"):
    # Con todas las declaraciones, cada elemento puede pesar varios MB (una ciudad grande, un país):
    # se piden de 15 en 15 para que ninguna respuesta sea enorme. Los nombres, de 50 en 50.
    ids, out, n = list(dict.fromkeys(ids)), {}, 15 if props == "claims" else 50
    for i in range(0, len(ids), n):
        out.update(wd_api(action="wbgetentities", ids="|".join(ids[i:i + n]), props=props, languages="es|en")["entities"])
    return out


def wd_valor(snak):
    v = snak.get("datavalue", {}).get("value")
    return v.get("id") if isinstance(v, dict) else v


def vigentes(ent, prop):
    """Declaraciones en vigor: ni obsoletas ni con fecha de fin (P582). Igual que la consulta SPARQL."""
    filas = []
    for st in ent.get("claims", {}).get(prop, []):
        if st.get("rank") == "deprecated" or st.get("qualifiers", {}).get("P582"): continue
        valor = wd_valor(st["mainsnak"])
        if not valor: continue
        filas.append({"p": valor, "rank": st.get("rank"), "inicio": fecha(st, "P580")})
    return filas


def fecha(st, prop):
    """Fecha de un calificador con la precisión que tiene: «2023», «2023-07» o «2023-07-05».
    «?» si consta pero no se sabe cuál (p. ej., un mandato que terminó en fecha desconocida)."""
    snaks = st.get("qualifiers", {}).get(prop, [])
    for s in snaks:
        v = s.get("datavalue", {}).get("value") or {}
        if v.get("time"): return v["time"].lstrip("+")[:{9: 4, 10: 7}.get(v.get("precision"), 10)]
    return "?" if snaks else ""


def con_titulares(ents, prop, prop_cargo):
    """Candidatos de cada territorio: su declaración directa (P6 o P35) y los titulares en vigor (P1308) del cargo
    que lo gobierna (P1313 o P1906). La lista del cargo suele estar más al día: en Canarias, P6 seguía con el
    presidente anterior. Solo se usa un cargo si se aplica a ese mismo territorio (P1001), para no tomar los de
    un cargo genérico como «alcalde»."""
    cargos_ = wd_entidades({f["p"] for e in ents.values() for f in vigentes(e, prop_cargo)})
    out = {}
    for q, e in ents.items():
        filas = vigentes(e, prop)
        for c in vigentes(e, prop_cargo):
            cargo = cargos_.get(c["p"])
            if cargo and any(f["p"] == q for f in vigentes(cargo, "P1001")): filas += vigentes(cargo, "P1308")
        out[q] = filas
    return out


def elegir(filas, nombres):
    """La de inicio más reciente; a igualdad, la preferida. Sin fecha de inicio, solo si no hay otra."""
    if not filas: return None
    f = sorted(filas, key=lambda f: (f["inicio"], f["rank"] == "preferred"), reverse=True)[0]
    nombre = nombres.get(f["p"])
    return {"nombre": nombre, "desde": f["inicio"] or None, "wikidata": f["p"]} if nombre else None


def wd_nombres(qids):
    ents = wd_entidades(sorted(qids), props="labels")
    return {q: (e.get("labels", {}).get("es") or e.get("labels", {}).get("en") or {}).get("value") for q, e in ents.items()}


def bloque_lideres_espana_api():
    isos = {i for _, _, i, _ in CCAA} | {i for _, _, _, i, _, _ in PROV}
    qids = set()
    for lote in (sorted(isos)[i:i + 15] for i in range(0, len(isos), 15)):   # la búsqueda admite unos 300 caracteres
        qids.update(wd_buscar("|".join(f"P300={c}" for c in lote)))
    territorios, por_iso = wd_entidades(sorted(qids)), {}
    for q, e in territorios.items():
        for f in vigentes(e, "P300"):
            if f["p"] in isos: por_iso.setdefault(f["p"], []).append(q)
    if len(por_iso) < 60: raise RuntimeError(f"solo se encontraron {len(por_iso)} territorios")
    gob = con_titulares(territorios, "P6", "P1313")
    gobierno = {iso: [f for q in qs for f in gob[q]] for iso, qs in por_iso.items()}
    capital = {iso: [f["p"] for q in qs for f in vigentes(territorios[q], "P36")] for iso, qs in por_iso.items()}
    alc = con_titulares(wd_entidades({q for qs in capital.values() for q in qs}), "P6", "P1313")
    alcalde = {iso: [f for q in qs for f in alc.get(q, [])] for iso, qs in capital.items()}
    espana = {"Q29": wd_entidades(["Q29"])["Q29"]}
    nac = {"jefe_estado": con_titulares(espana, "P35", "P1906")["Q29"], "jefe_gobierno": con_titulares(espana, "P6", "P1313")["Q29"]}
    nombres = wd_nombres({f["p"] for d in (gobierno, alcalde, nac) for fs in d.values() for f in fs})
    sitio = {iso: n for _, n, iso, _ in CCAA} | {iso: n for _, n, _, iso, _, _ in PROV}
    capital_de = {iso: cap for *_, iso, _, cap in PROV}
    pendientes = {(iso, "gobierno"): (gobierno.get(iso), sitio[iso]) for iso in isos}
    pendientes |= {(iso, "alcalde"): (alcalde.get(iso), capital_de[iso]) for iso in capital_de}
    out = comprobar(pendientes, nombres)
    return out, {k: elegir(v, nombres) for k, v in nac.items()}


ROL = {"gobierno": ("presidente", "presidenta"), "alcalde": ("alcalde", "alcaldesa")}


def comprobar(pendientes, nombres):
    """El dato del territorio (P6) a veces sigue con alguien que ya dejó el cargo: en Canarias, el presidente anterior;
    en Cáceres o Badajoz, alcaldes de mandatos pasados. Se contrasta con los cargos de la propia persona (P39), que
    suelen estar más al día: si el cargo de ese sitio («alcalde de Cáceres», «presidente del Gobierno de Canarias»)
    consta como terminado y no hay otro igual en vigor, se descarta. Entonces se busca a quien lo ocupa ahora: alguien
    con ese mismo cargo en vigor y que empezó después. Si no aparece nadie, se deja sin dato antes que poner uno viejo."""
    orden = {k: sorted(fs or [], key=lambda f: (f["inicio"], f["rank"] == "preferred"), reverse=True)[:1] for k, (fs, _) in pendientes.items()}
    personas = wd_entidades({f["p"] for fs in orden.values() for f in fs})
    cargos_p = {q: [(wd_valor(st["mainsnak"]), fecha(st, "P580"), fecha(st, "P582")) for st in e.get("claims", {}).get("P39", [])
                    if st.get("rank") != "deprecated" and wd_valor(st["mainsnak"])] for q, e in personas.items()}
    etiqueta = wd_nombres({c for cs in cargos_p.values() for c, _, _ in cs})

    def del_sitio(cargo, rol, lugar):
        t = norm(etiqueta.get(cargo) or "")
        return any(re.search(rf"\b{r}\b", t) for r in ROL[rol]) and re.search(rf"\b{re.escape(norm(lugar))}\b", t)

    out, sucesion = {}, {}
    for (iso, rol), fs in orden.items():
        lugar = pendientes[(iso, rol)][1]
        for f in fs:   # el candidato más reciente; si ya no ocupa el cargo, se busca a su sucesor
            suyos = [(c, ini, fin) for c, ini, fin in cargos_p.get(f["p"], []) if del_sitio(c, rol, lugar)]
            if suyos and all(fin for _, _, fin in suyos):
                c, _, fin = max(suyos, key=lambda x: x[2])
                sucesion[(iso, rol)] = (c, fin)
            elif nombres.get(f["p"]):
                out[(iso, rol)] = {"nombre": nombres[f["p"]], "desde": f["inicio"] or None, "wikidata": f["p"]}

    # Sucesores: personas con ese cargo en vigor que empezaron después de que terminara el anterior
    for clave, (cargo, fin) in sucesion.items():
        if clave in out: continue
        candidatos = wd_entidades(wd_buscar(f"P39={cargo}")[:45])
        mejores = []
        for q, e in candidatos.items():
            for st in e.get("claims", {}).get("P39", []):
                if st.get("rank") == "deprecated" or wd_valor(st["mainsnak"]) != cargo or fecha(st, "P582"): continue
                ini = fecha(st, "P580")
                if ini and ini != "?" and (fin == "?" or ini[:4] >= fin[:4]): mejores.append((ini, q))
        if mejores:
            ini, q = max(mejores)
            nombre = wd_nombres([q]).get(q)
            if nombre: out[clave] = {"nombre": nombre, "desde": ini, "wikidata": q}
    return out


# ---------------------------------------------------------------------------
def leer(ruta):
    try:
        with open(ruta, encoding="utf-8") as f: return json.load(f)
    except Exception:  # noqa: BLE001
        return {}


def escribir(ruta, datos):
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    tmp = ruta + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f: json.dump(datos, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, ruta)


def main():
    ruta_es = os.path.join(RAIZ, "datos", "espana", "espana.json")
    ruta_mu = os.path.join(RAIZ, "datos", "mundo", "lideres.json")
    previo = leer(ruta_es)
    ahora = datetime.now(timezone.utc).isoformat(timespec="seconds")
    avisos = []

    try:
        ccaa, prov, nac = bloque_regional()
        nacional = bloque_nacional(nac)
    except Exception as e:  # noqa: BLE001
        print(f"ERROR: no se pudieron descargar los datos del INE/Eurostat ({e}); se mantiene el archivo anterior", file=sys.stderr)
        sys.exit(1)

    con_paro = sum(1 for p in prov.values() if p.get("paro"))
    con_pib = sum(1 for p in prov.values() if p.get("pibpc"))
    if con_paro < 45 or con_pib < 45 or not nacional.get("paro") or not nacional.get("ipc"):
        print(f"ERROR: datos incompletos (paro en {con_paro} provincias, PIB per cápita en {con_pib}); se mantiene el archivo anterior", file=sys.stderr)
        sys.exit(1)

    def lideres(nombre, *intentos):
        """Prueba cada forma de consulta por orden (API normal, SPARQL). Si fallan todas, None."""
        for f in intentos:
            try: return f()
            except Exception as e:  # noqa: BLE001
                avisos.append(f"Wikidata ({nombre}, {f.__name__}): {e}")
        return None

    r = lideres("España", bloque_lideres_espana_api, bloque_lideres_espana)
    puestos, nacion = r if r else (None, previo.get("nacional", {}).get("lideres"))

    def cargo(iso, tipo):
        if puestos is None:   # Wikidata caído: se conserva lo anterior
            return None
        return puestos.get((iso, tipo))

    previos_ccaa = {c["code"]: c for c in previo.get("ccaa", [])}
    previos_prov = {p["code"]: p for p in previo.get("provincias", [])}
    salida = {
        "actualizado": ahora,
        "fuentes": {
            "ine": "Instituto Nacional de Estadística (INE): Contabilidad Regional, EPA, IPC, Contabilidad Nacional Trimestral y Estadística Continua de Población",
            "eurostat": "Eurostat: población a 1 de enero por regiones NUTS (a partir del INE) y deuda pública trimestral",
            "wikidata": "Wikidata: cargos con mandato en vigor. Puede tardar unos días en reflejar un cambio.",
        },
        "nacional": {**nacional, "lideres": nacion},
        "ccaa": [{
            "code": c, "nombre": n, "iso": iso,
            **ccaa[c],
            "presidente": cargo(iso, "gobierno") if puestos is not None else previos_ccaa.get(c, {}).get("presidente"),
            "provincias": [p for p, _, cc, *_ in PROV if cc == c],
        } for c, n, iso, _ in CCAA],
        "provincias": [{
            "code": c, "nombre": n, "ccaa": cc, "iso": iso, "capital": cap,
            **prov[c],
            "diputacion": cargo(iso, "gobierno") if puestos is not None else previos_prov.get(c, {}).get("diputacion"),
            "alcalde": cargo(iso, "alcalde") if puestos is not None else previos_prov.get(c, {}).get("alcalde"),
        } for c, n, cc, iso, _, cap in PROV],
    }
    escribir(ruta_es, salida)

    mundo = lideres("mundo", bloque_lideres_mundo)
    if mundo and len(mundo) > 150: escribir(ruta_mu, {"actualizado": ahora, "fuente": "Wikidata: cargos con mandato en vigor", "paises": mundo})
    elif mundo: avisos.append(f"Wikidata (mundo): solo {len(mundo)} países; se conserva el archivo anterior")

    pres = sum(1 for c in salida["ccaa"] if c["presidente"])
    alc = sum(1 for p in salida["provincias"] if p["alcalde"])
    print(f"España: paro en {con_paro}/52 provincias · PIB pc en {con_pib}/52 · presidentes {pres}/19 · alcaldes {alc}/52 · "
          f"IPC {nacional['ipc'][-1]} · paro {nacional['paro'][-1]}")
    for a in avisos: print("Aviso:", a, file=sys.stderr)


if __name__ == "__main__":
    main()
