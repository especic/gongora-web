/* ==========================================================================
   GÓNGORA RESEARCH — núcleo común
   · Estructura (cabecera, ticker, pie, paleta de comandos) inyectada en cada página
   · Cargadores de datos: FRED (local), BCE/Frankfurter, Binance, CoinGecko, Banco Mundial
   · Utilidades de formato y un motor de gráficos de líneas (D3)
   ========================================================================== */
window.G = window.G || {};
const ROOT = document.documentElement.dataset.root || "";
const PAGE = document.documentElement.dataset.page || "";

/* ---------- Formato ---------- */
const NF = {};
G.fmt = (v, d = 2) => {
  if (v == null || !isFinite(v)) return "—";
  const k = d;
  NF[k] ||= new Intl.NumberFormat("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: "always" });
  // Signo menos tipográfico (U+2212) y sin "−0" cuando el valor redondea a cero
  const s = NF[k].format(v).replace("-", "−");
  return /^−0(,0+)?$/.test(s) ? s.slice(1) : s;
};
G.sig = (v) => (v > 0 ? "+" : v < 0 ? "−" : "");
G.pct = (v, d = 2) => (v == null || !isFinite(v) ? "—" : G.sig(v) + G.fmt(Math.abs(v), d) + "%");
G.dir = (v) => (v > 1e-9 ? "up" : v < -1e-9 ? "down" : "flat");
G.auto = (v) => { const a = Math.abs(v); return G.fmt(v, a >= 1000 ? 0 : a >= 100 ? 1 : a >= 1 ? 2 : 4); };
G.big = (v, d = 1) => {
  if (v == null || !isFinite(v)) return "—";
  const a = Math.abs(v);
  return a >= 1e12 ? G.fmt(v / 1e12, d) + " B" : a >= 1e9 ? G.fmt(v / 1e9, d) + " mm" : a >= 1e6 ? G.fmt(v / 1e6, d) + " M" : a >= 1e3 ? G.fmt(v / 1e3, d) + " k" : G.fmt(v, d);
};
// Las fechas de las series son medianoche UTC: se muestran en UTC para no desplazarlas un día
G.date = (d, o = { day: "numeric", month: "short", year: "numeric" }) => new Date(d).toLocaleDateString("es-ES", { timeZone: "UTC", ...o }).replace(".", "");
// «Desde» de un cargo con la precisión que da la fuente: «2023», «jul 2023» o «julio de 2023»
G.desde = (d, month = "long") => !d ? "" : /^\d{4}$/.test(d) ? d : G.date(d.length === 7 ? d + "-01" : d, { month, year: "numeric" });
G.iso = (d) => new Date(d).toISOString().slice(0, 10);
G.esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
G.colors = ["#5b8cff", "#c08a1f", "#c65bd6", "#e0602e", "#1f9fb3"];

/* ---------- Caché de peticiones ---------- */
const memo = {};
G.get = (url, type = "json") => (memo[url] ||= fetch(url).then((r) => { if (!r.ok) throw new Error(r.status + " " + url); return r[type](); }));

/* ---------- FRED (archivos locales generados por scripts/actualizar_datos.py) ---------- */
G.catalog = () => G.get(ROOT + "datos/catalogo.json");
G.fred = async (id) => {
  const j = await G.get(`${ROOT}datos/fred/${id}.json`);
  return j.t.map((t, i) => [new Date(t + "T00:00:00Z"), j.v[i]]);
};

/* ---------- Divisas: tipos de referencia del BCE vía Frankfurter ---------- */
G.FX = [
  { s: "EURUSD", n: "Euro / Dólar", f: (r) => 1 / r.EUR, d: 4 },
  { s: "USDCHF", n: "Dólar / Franco suizo", f: (r) => r.CHF, d: 4 },
  { s: "EURCHF", n: "Euro / Franco suizo", f: (r) => r.CHF / r.EUR, d: 4 },
  { s: "GBPUSD", n: "Libra / Dólar", f: (r) => 1 / r.GBP, d: 4 },
  { s: "USDJPY", n: "Dólar / Yen", f: (r) => r.JPY, d: 2 },
  { s: "USDCNY", n: "Dólar / Yuan", f: (r) => r.CNY, d: 4 },
  { s: "AUDUSD", n: "Dólar australiano / Dólar", f: (r) => 1 / r.AUD, d: 4 },
  { s: "USDCAD", n: "Dólar / Dólar canadiense", f: (r) => r.CAD, d: 4 },
  { s: "USDMXN", n: "Dólar / Peso mexicano", f: (r) => r.MXN, d: 4 },
  { s: "USDBRL", n: "Dólar / Real brasileño", f: (r) => r.BRL, d: 4 },
  { s: "USDINR", n: "Dólar / Rupia india", f: (r) => r.INR, d: 2 },
  { s: "USDTRY", n: "Dólar / Lira turca", f: (r) => r.TRY, d: 3 },
];
const FXSYM = "EUR,CHF,GBP,JPY,CNY,AUD,CAD,MXN,BRL,INR,TRY";
G.fxRaw = (from) => G.get(`https://api.frankfurter.dev/v1/${from}..?base=USD&symbols=${FXSYM}`);
G.fxSeries = async (sym, from = "1999-01-04") => {
  const c = G.FX.find((p) => p.s === sym);
  const j = await G.fxRaw(from);
  return Object.keys(j.rates).sort().filter((d) => j.rates[d][sym.replace("USD", "").slice(0, 3)] || true)
    .map((d) => [new Date(d + "T00:00:00Z"), c.f(j.rates[d])]).filter((p) => isFinite(p[1]));
};
G.fxRecent = async () => {
  const from = G.iso(Date.now() - 60 * 864e5);
  const j = await G.fxRaw(from);
  const ds = Object.keys(j.rates).sort();
  return { asOf: j.end_date, pairs: G.FX.map((c) => {
    const s = ds.map((d) => [new Date(d + "T00:00:00Z"), c.f(j.rates[d])]);
    return { ...c, series: s, last: s.at(-1)[1], chg: (s.at(-1)[1] / s.at(-2)[1] - 1) * 100 };
  }) };
};

/* ---------- Criptoactivos: Binance (datos públicos) ---------- */
G.CRYPTO = [
  { s: "BTCUSDT", n: "Bitcoin" }, { s: "ETHUSDT", n: "Ether" }, { s: "SOLUSDT", n: "Solana" },
  { s: "BNBUSDT", n: "BNB" }, { s: "XRPUSDT", n: "XRP" }, { s: "PAXGUSDT", n: "Oro tokenizado (PAXG)" },
];
G.binance = (sym) => (memo["bn" + sym] ||= (async () => {
  let start = Date.UTC(2017, 0, 1), out = [];
  for (let i = 0; i < 8; i++) {
    const rows = await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${sym}&interval=1d&limit=1000&startTime=${start}`).then((r) => r.json());
    if (!Array.isArray(rows) || !rows.length) break;
    out = out.concat(rows.map((k) => [new Date(k[0]), +k[4]]));
    if (rows.length < 1000) break;
    start = rows.at(-1)[0] + 864e5;
  }
  return out;
})());
G.binanceRecent = (sym, days = 400) => G.get(`https://data-api.binance.vision/api/v3/klines?symbol=${sym}&interval=1d&limit=${days}`)
  .then((rows) => rows.map((k) => [new Date(k[0]), +k[4]]));
G.binance24 = () => G.get(`https://data-api.binance.vision/api/v3/ticker/24hr?symbols=${encodeURIComponent(JSON.stringify(G.CRYPTO.map((c) => c.s)))}`);

/* ---------- Banco Mundial ---------- */
G.wb = (ind, countries = "all", range = "mrnev=1") =>
  (memo["wb" + ind + countries + range] ||= fetch(`https://api.worldbank.org/v2/country/${countries}/indicator/${ind}?format=json&per_page=20000&${range}`)
    .then((r) => r.json()).then((j) => (j[1] || []).filter((d) => d.value != null && d.countryiso3code)));
G.regionName = (() => { let dn; try { dn = new Intl.DisplayNames(["es"], { type: "region" }); } catch {} return (iso2, fb) => { try { return dn.of(iso2) || fb; } catch { return fb; } }; })();

/* ---------- FMI PortWatch: tráfico diario de estrechos marítimos ---------- */
const PW = "https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services";
G.pwPoints = () => G.get(`${PW}/PortWatch_chokepoints_database/FeatureServer/0/query?where=1%3D1&outFields=portid,portname,lat,lon,vessel_count_total,vessel_count_tanker,vessel_count_container,industry_top1&returnGeometry=false&f=json`)
  .then((j) => j.features.map((f) => f.attributes));
G.pwMonthly = () => {
  const q = new URLSearchParams({ where: "1=1", groupByFieldsForStatistics: "portname,year,month", f: "json",
    outStatistics: JSON.stringify(["n_total", "n_tanker", "n_container", "n_dry_bulk", "capacity"].map((k) => ({ statisticType: "avg", onStatisticField: k, outStatisticFieldName: k }))) });
  return G.get(`${PW}/Daily_Chokepoints_Data/FeatureServer/0/query?${q}`).then((j) => j.features.map((f) => f.attributes));
};
G.pwDaily = (name, from = "2019-01-01") => (memo["pwd" + name + from] ||= (async () => {
  let out = [], off = 0;
  for (let i = 0; i < 10; i++) {   // el servicio entrega como máximo ~2.000 filas por página
    const q = new URLSearchParams({ where: `portname='${name.replace(/'/g, "''")}' AND date>=DATE '${from}'`, outFields: "date,n_total,n_tanker,n_container,n_dry_bulk,capacity", orderByFields: "date", resultOffset: off, resultRecordCount: 2000, f: "json" });
    const j = await fetch(`${PW}/Daily_Chokepoints_Data/FeatureServer/0/query?${q}`).then((r) => r.json());
    const rows = (j.features || []).map((f) => f.attributes); out = out.concat(rows); off += rows.length;
    if (!j.exceededTransferLimit || !rows.length) break;
  }
  return out;
})());
G.pwLatest = () => G.get(`${PW}/Daily_Chokepoints_Data/FeatureServer/0/query?where=1%3D1&outFields=date,portname,n_total&orderByFields=date%20DESC&resultRecordCount=28&f=json`).then((j) => j.features.map((f) => f.attributes));
G.CHOKE_ES = { "Suez Canal": "Canal de Suez", "Panama Canal": "Canal de Panamá", "Bosporus Strait": "Bósforo", "Bab el-Mandeb Strait": "Bab el-Mandeb", "Malacca Strait": "Estrecho de Malaca", "Strait of Hormuz": "Estrecho de Ormuz", "Cape of Good Hope": "Cabo de Buena Esperanza", "Gibraltar Strait": "Estrecho de Gibraltar", "Dover Strait": "Paso de Calais", "Oresund Strait": "Øresund", "Taiwan Strait": "Estrecho de Taiwán", "Korea Strait": "Estrecho de Corea", "Tsugaru Strait": "Estrecho de Tsugaru", "Luzon Strait": "Estrecho de Luzón", "Lombok Strait": "Estrecho de Lombok", "Ombai Strait": "Estrecho de Ombai", "Bohai Strait": "Estrecho de Bohai", "Torres Strait": "Estrecho de Torres", "Sunda Strait": "Estrecho de la Sonda", "Makassar Strait": "Estrecho de Makassar", "Magellan Strait": "Estrecho de Magallanes", "Yucatan Channel": "Canal de Yucatán", "Windward Passage": "Paso de los Vientos", "Mona Passage": "Canal de la Mona", "Balabac Strait": "Estrecho de Balabac", "Bering Strait": "Estrecho de Bering", "Mindoro Strait": "Estrecho de Mindoro", "Kerch Strait": "Estrecho de Kerch" };
G.chokeName = (n) => G.CHOKE_ES[n] || n;

/* ---------- Aviones: función propia /api/aviones (OpenSky) ---------- */
G.aircraft = () => fetch(ROOT + "api/aviones").then((r) => { if (!r.ok) throw new Error("aviones " + r.status); return r.json(); });

/* ---------- Activos disponibles para análisis y backtesting ---------- */
G.assets = async () => {
  const cat = await G.catalog().catch(() => ({ series: [] }));
  return [
    ...cat.series.filter((s) => s.precio).map((s) => ({ id: "fred:" + s.id, n: s.nombre, g: s.cat, src: "FRED", from: s.inicio })),
    ...G.FX.map((c) => ({ id: "fx:" + c.s, n: c.s.slice(0, 3) + "/" + c.s.slice(3) + " · " + c.n, g: "Divisas · BCE", src: "BCE", from: "1999-01-04" })),
    ...G.CRYPTO.map((c) => ({ id: "bn:" + c.s, n: c.s.replace("USDT", "/USDT") + " · " + c.n, g: "Cripto · Binance", src: "Binance", from: "2017" })),
  ];
};
G.series = (id) => {
  const [src, s] = id.split(":");
  return src === "fred" ? G.fred(s) : src === "fx" ? G.fxSeries(s) : G.binance(s);
};

/* ==========================================================================
   Estructura común
   ========================================================================== */
const LOGO = `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="10.25" stroke="currentColor" stroke-width="1.5"/><path d="M12 1.75c-3 2.7-4.5 6.1-4.5 10.25S9 19.55 12 22.25" stroke="currentColor" stroke-width="1.1" opacity=".45"/><path d="M12 12h10.25" stroke="#5b8cff" stroke-width="1.5"/><path d="M19.25 4.75A10.2 10.2 0 0 0 12 1.75" stroke="#060708" stroke-width="3"/></svg>`;
const NAV = [
  ["terminal", "01", "Terminal", "terminal.html"],
  ["espana", "02", "España", "espana.html"],
  ["mapa", "03", "Mundo", "mapa.html"],
  ["transporte", "04", "Transporte", "transporte.html"],
  ["laboratorio", "05", "Laboratorio", "laboratorio.html"],
  ["datos", "06", "Datos", "datos.html"],
  ["informes", "07", "Informes", "informes/index.html"],
];
const ICON_MAPA = `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="1.6" fill="currentColor"/><circle cx="2.6" cy="3.4" r="1.1" fill="currentColor"/><circle cx="13.2" cy="4.2" r="1.1" fill="currentColor"/><circle cx="12.4" cy="12.6" r="1.1" fill="currentColor"/><circle cx="3.4" cy="12.2" r="1.1" fill="currentColor"/><path d="M3.4 4.2L7 7.2M12.3 4.8L9 7.2M11.6 11.8L9.1 9M4.2 11.5L7 9" stroke="currentColor" stroke-width=".8" opacity=".6"/></svg>`;

function shell() {
  const top = document.getElementById("shell-top");
  if (top) top.outerHTML = `
    <div class="progress" aria-hidden="true"></div>
    <div class="topbar"><div class="wrap"><span class="date"></span><div class="clocks"></div></div></div>
    <header class="masthead"><div class="wrap">
      <a class="brand" href="${ROOT}index.html" aria-label="Góngora Research, inicio">${LOGO}<span class="brand-word">GÓNGORA<i>Research</i></span></a>
      <nav class="nav" aria-label="Principal">${NAV.map(([k, n, t, h]) => `<a href="${ROOT}${h}"${k === PAGE ? ' aria-current="page"' : ""}><span class="k">${n}</span>${t}</a>`).join("")}</nav>
      <button class="cmd-btn" type="button" data-cmdk><svg width="13" height="13" viewBox="0 0 16 16" fill="none"><circle cx="7" cy="7" r="5.25" stroke="currentColor" stroke-width="1.4"/><path d="M11 11l3.5 3.5" stroke="currentColor" stroke-width="1.4"/></svg><span class="lbl">Buscar datos, activos…</span><span class="kbd">⌘K</span></button>
      <a class="icon-btn" href="${ROOT}explorar.html" title="Mapa de la web" aria-label="Mapa de la web"${PAGE === "explorar" ? ' aria-current="page"' : ""}>${ICON_MAPA}</a>
      <a class="acct-btn" href="${ROOT}socios.html" data-acct${PAGE === "socios" ? ' aria-current="page"' : ""}><span class="lbl">Hazte socio</span></a>
      <button class="nav-toggle" type="button" aria-label="Menú" aria-expanded="false">☰</button>
    </div></header>
    <div class="ticker" aria-label="Cotizaciones"><div class="ticker-msg">Conectando con mercados…</div></div>`;
  const foot = document.getElementById("shell-foot");
  if (foot) foot.outerHTML = `
    <footer class="site-footer"><div class="wrap">
      <div class="foot-grid">
        <div><a class="brand" href="${ROOT}index.html">${LOGO}<span class="brand-word">GÓNGORA<i>Research</i></span></a>
          <p>Inteligencia económica independiente: mercados, macroeconomía, comercio y geopolítica, construida sobre datos abiertos.</p></div>
        <div><h4>Mercados</h4><a href="${ROOT}terminal.html">Terminal</a><a href="${ROOT}laboratorio.html">Laboratorio</a><a href="${ROOT}datos.html">Data center</a></div>
        <div><h4>Mundo</h4><a href="${ROOT}espana.html">España</a><a href="${ROOT}mapa.html">Mapa económico</a><a href="${ROOT}transporte.html">Aviones y barcos</a></div>
        <div><h4>Research</h4><a href="${ROOT}informes/index.html">Informe semanal</a><a href="${ROOT}cuenta.html">Informes detallados</a><a href="${ROOT}explorar.html">Mapa de la web</a></div>
        <div><h4>Góngora</h4><a href="${ROOT}socios.html">Hazte socio</a><a href="${ROOT}contacto.html">Contacto</a><a href="${ROOT}contacto.html#instituciones">Para instituciones</a></div>
      </div>
      <div class="foot-big" aria-hidden="true">GÓNGORA</div>
      <div class="foot-legal">
        <p>Fuentes: INE, Eurostat, Wikidata, FRED (Reserva Federal de St. Louis), Banco Central Europeo vía Frankfurter, Banco Mundial, FMI PortWatch, OpenSky Network, Binance. Contenido con fines educativos; no constituye asesoramiento financiero ni recomendación de inversión. Los resultados históricos no garantizan resultados futuros.</p>
        <p><a href="${ROOT}privacidad.html">Privacidad y aviso legal</a> · © ${new Date().getFullYear()} Góngora Research</p>
      </div>
    </div></footer>
    <div class="cmdk" role="dialog" aria-modal="true" aria-label="Buscar"><div class="cmdk-box">
      <div class="cmdk-in"><svg width="16" height="16" viewBox="0 0 16 16" fill="none"><circle cx="7" cy="7" r="5.25" stroke="currentColor" stroke-width="1.4"/><path d="M11 11l3.5 3.5" stroke="currentColor" stroke-width="1.4"/></svg>
        <input type="text" placeholder="Busca una página, serie, activo o indicador…" aria-label="Buscar" autocomplete="off" spellcheck="false"></div>
      <div class="cmdk-list"></div>
      <div class="cmdk-f"><span><span class="kbd">↑↓</span> navegar</span><span><span class="kbd">↵</span> abrir</span><span><span class="kbd">esc</span> cerrar</span></div>
    </div></div>`;
}

/* ---------- Relojes y estado de mercados (horario estándar, sin festivos) ---------- */
const MKTS = [
  { c: "Nueva York", tz: "America/New_York", s: [[570, 960]], x: "NYSE" },
  { c: "Londres", tz: "Europe/London", s: [[480, 990]], x: "LSE" },
  { c: "Ginebra", tz: "Europe/Zurich", s: [[540, 1050]], x: "SIX Swiss Exchange" },
  { c: "Hong Kong", tz: "Asia/Hong_Kong", s: [[570, 720], [780, 960]], x: "HKEX" },
  { c: "Tokio", tz: "Asia/Tokyo", s: [[540, 690], [750, 930]], x: "Bolsa de Tokio" },
];
G.marketState = (m) => {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: m.tz, hour: "2-digit", minute: "2-digit", weekday: "short", hour12: false }).formatToParts(new Date());
  const g = (t) => p.find((x) => x.type === t).value;
  const h = +g("hour") % 24, mi = +g("minute"), mins = h * 60 + mi;
  const open = !["Sat", "Sun"].includes(g("weekday")) && m.s.some(([a, b]) => mins >= a && mins < b);
  return { hm: `${String(h).padStart(2, "0")}:${String(mi).padStart(2, "0")}`, open };
};
G.MKTS = MKTS;
function clocks() {
  const el = document.querySelector(".clocks");
  if (el) el.innerHTML = MKTS.map((m) => { const s = G.marketState(m);
    return `<span class="clock" title="${m.x}: ${s.open ? "abierto" : "cerrado"} · horario estándar, sin festivos"><i class="dot ${s.open ? "open" : ""}"></i>${m.c} <b>${s.hm}</b></span>`; }).join("");
  const d = document.querySelector(".topbar .date");
  if (d) d.textContent = new Date().toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

/* ---------- Ticker ---------- */
async function ticker() {
  const box = document.querySelector(".ticker"); if (!box) return;
  const it = (s, v, c) => `<span class="t-item"><span class="s">${s}</span><span class="v">${v}</span><span class="${G.dir(c)}">${G.pct(c)}</span></span>`;
  const [fx, cr, cat] = await Promise.allSettled([G.fxRecent(), G.binance24(), G.catalog()]);
  let h = "";
  if (cat.status === "fulfilled") {
    const want = ["SP500", "NASDAQCOM", "VIXCLS", "DGS10", "DCOILBRENTEU", "DHHNGSP"];
    const got = await Promise.all(want.map((id) => G.fred(id).catch(() => null)));
    got.forEach((s, i) => { if (!s || s.length < 2) return; const meta = cat.value.series.find((x) => x.id === want[i]);
      const a = s.at(-1)[1], b = s.at(-2)[1], isRate = meta.unidad === "%";
      h += it(meta.nombre.split(" · ")[0].replace("Petróleo ", "").replace("Gas natural ", "Gas "), G.fmt(a, isRate ? 2 : a > 1000 ? 0 : 2) + (isRate ? "%" : ""), isRate ? (a - b) * 100 / Math.max(Math.abs(b), 1e-9) : (a / b - 1) * 100); });
  }
  if (fx.status === "fulfilled") h += fx.value.pairs.map((p) => it(p.s.slice(0, 3) + "/" + p.s.slice(3), G.fmt(p.last, p.d), p.chg)).join("");
  if (cr.status === "fulfilled" && Array.isArray(cr.value)) h += cr.value.map((c) => it(c.symbol.replace("USDT", ""), G.auto(+c.lastPrice), +c.priceChangePercent)).join("");
  box.innerHTML = h ? `<div class="ticker-track">${h}${h}</div>` : '<div class="ticker-msg">Datos de mercado no disponibles en este momento</div>';
}

/* ---------- Paleta de comandos (⌘K) ---------- */
async function cmdk() {
  const box = document.querySelector(".cmdk"); if (!box) return;
  const input = box.querySelector("input"), list = box.querySelector(".cmdk-list");
  let items = NAV.map(([, n, t, h]) => ({ g: "Páginas", t, k: n, h: ROOT + h }));
  items.unshift({ g: "Páginas", t: "Inicio", k: "00", h: ROOT + "index.html" });
  const extra = [
    ["España · paro, PIB e IPC por provincia", "espana.html"], ["España · presidentes autonómicos y alcaldes", "espana.html#territorios"],
    ["Hazte socio · cuenta gratuita", "socios.html"], ["Mi cuenta · informes detallados", "cuenta.html"],
    ["Contacto", "contacto.html"], ["Servicios para instituciones", "contacto.html#instituciones"], ["Mapa de la web", "explorar.html"],
    ["Mapa · Inflación", "mapa.html#inf"], ["Mapa · Crecimiento del PIB", "mapa.html#gdp"], ["Mapa · Deuda pública", "mapa.html#debt"],
    ["Mapa · Exportaciones", "mapa.html#exp"], ["Mapa · Renta per cápita", "mapa.html#gdppc"], ["Aviones en vuelo", "transporte.html#aviones"],
    ["Estrechos marítimos · Suez, Ormuz, Malaca…", "transporte.html#barcos"],
  ].map(([t, h]) => ({ g: "Herramientas", t, k: "↗", h: ROOT + h }));
  items = items.concat(extra);
  G.assets().then((as) => {
    items = items.concat(as.map((a) => ({ g: "Backtesting", t: a.n, k: a.src, h: `${ROOT}laboratorio.html#${a.id}` })));
    return G.catalog();
  }).then((c) => { items = items.concat(c.series.map((s) => ({ g: "Series · " + s.cat, t: s.nombre, k: s.id, h: `${ROOT}datos.html#${s.id}` }))); }).catch(() => {});
  let act = 0, shown = [];
  const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const render = () => {
    const q = norm(input.value.trim());
    shown = (q ? items.filter((i) => norm(i.t + " " + i.k + " " + i.g).includes(q)) : items.slice(0, 18)).slice(0, 60);
    act = Math.min(act, Math.max(shown.length - 1, 0));
    let g = "";
    list.innerHTML = shown.length ? shown.map((i, n) => (i.g !== g ? `<div class="cmdk-g">${(g = i.g)}</div>` : "") +
      `<div class="cmdk-it${n === act ? " act" : ""}" data-n="${n}"><span>${G.esc(i.t)}</span><span class="t">${G.esc(i.k)}</span></div>`).join("")
      : `<div class="cmdk-g">Sin resultados</div>`;
    list.querySelector(".act")?.scrollIntoView({ block: "nearest" });
  };
  const open = () => { box.classList.add("open"); input.value = ""; act = 0; render(); setTimeout(() => input.focus(), 20); };
  const close = () => box.classList.remove("open");
  const go = (i) => { if (!i) return; close(); location.href = i.h; if (i.h.includes("#") && location.pathname.endsWith(i.h.split("#")[0].split("/").pop())) location.reload(); };
  document.querySelectorAll("[data-cmdk]").forEach((b) => b.addEventListener("click", open));
  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); box.classList.contains("open") ? close() : open(); }
    else if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); open(); }
    else if (box.classList.contains("open")) {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowDown") { act = Math.min(act + 1, shown.length - 1); render(); e.preventDefault(); }
      else if (e.key === "ArrowUp") { act = Math.max(act - 1, 0); render(); e.preventDefault(); }
      else if (e.key === "Enter") go(shown[act]);
    }
  });
  input.addEventListener("input", () => { act = 0; render(); });
  list.addEventListener("click", (e) => { const n = e.target.closest(".cmdk-it")?.dataset.n; if (n != null) go(shown[+n]); });
  box.addEventListener("click", (e) => { if (e.target === box) close(); });
}

/* ---------- Animaciones de scroll ---------- */
G.reveal = (root = document) => {
  root.querySelectorAll(".split:not([data-split])").forEach((el) => {
    el.dataset.split = 1; let i = 0;
    const walk = (node) => [...node.childNodes].forEach((n) => {
      if (n.nodeType === 3) {
        const frag = document.createDocumentFragment();
        n.textContent.split(/(\s+)/).forEach((w) => {
          if (!w) return;
          if (/^\s+$/.test(w)) { frag.appendChild(document.createTextNode(" ")); return; }
          const o = document.createElement("span"); o.className = "w";
          const s = document.createElement("span"); s.textContent = w; s.style.setProperty("--i", i++);
          o.appendChild(s); frag.appendChild(o);
        });
        n.replaceWith(frag);
      } else if (n.nodeType === 1) walk(n);
    });
    walk(el);
  });
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -8% 0px" });
  root.querySelectorAll("[data-reveal]:not(.in):not([data-manual]), .split:not(.in):not([data-manual])").forEach((el) => io.observe(el));
};
function progress() {
  const bar = document.querySelector(".progress"); if (!bar) return;
  const f = () => { const h = document.documentElement.scrollHeight - innerHeight; bar.style.transform = `scaleX(${h > 0 ? scrollY / h : 0})`; };
  addEventListener("scroll", f, { passive: true }); f();
}

/* ==========================================================================
   Motor de gráficos de líneas
   G.lineChart(el, { series:[{name,color,data:[[Date,v]],area,dash,width}], height,
     log, yFmt, zero, bands:[{x0,x1,label}], pct (formato %), endLabels })
   ========================================================================== */
G.lineChart = (el, opts) => {
  let o = opts;
  el.classList.add("chart");
  const leg = document.createElement("div"); leg.className = "legend"; leg.style.marginBottom = "10px"; el.appendChild(leg);
  const tip = document.createElement("div"); tip.className = "ctip"; el.appendChild(tip);
  const svg = d3.select(el).append("svg");
  const M = { t: 12, r: 58, b: 26, l: 8 };
  let W = 0;
  function draw() {
    W = el.clientWidth; if (!W) return;
    // Leyenda siempre presente con 2 o más series (la identidad nunca depende solo del color)
    leg.style.display = o.series.length > 1 && o.legend !== false ? "flex" : "none";
    leg.innerHTML = o.series.map((s) => `<span><i style="background:${s.color}${s.dash ? ";background:repeating-linear-gradient(90deg," + s.color + " 0 3px,transparent 3px 5px)" : ""}"></i>${G.esc(s.name)}</span>`).join("");
    const H = (o.height || 320) - (leg.style.display === "flex" ? leg.offsetHeight + 10 : 0), iw = W - M.l - M.r, ih = H - M.t - M.b;
    svg.attr("viewBox", `0 0 ${W} ${H}`).attr("height", H).selectAll("*").remove();
    const all = o.series.flatMap((s) => s.data);
    if (!all.length) return;
    const x = d3.scaleUtc().domain(o.xDomain || d3.extent(all, (d) => d[0])).range([0, iw]);
    let [lo, hi] = o.yDomain || d3.extent(all, (d) => d[1]);
    if (o.zero) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
    const y = (o.log && lo > 0 ? d3.scaleLog() : d3.scaleLinear()).domain([lo, hi]).range([ih, 0]).nice();
    const yf = o.yFmt || ((v) => G.auto(v));
    const g = svg.append("g").attr("transform", `translate(${M.l},${M.t})`);
    (o.bands || []).forEach((b) => {
      const x0 = Math.max(0, x(b.x0)), x1 = Math.min(iw, x(b.x1));
      if (x1 <= x0) return;
      g.append("rect").attr("class", "band").attr("x", x0).attr("width", x1 - x0).attr("y", 0).attr("height", ih);
      if (b.label) g.append("text").attr("class", "band-l").attr("x", x0 + 6).attr("y", 12).text(b.label);
    });
    const ticks = o.log ? y.ticks(5).filter((t, i, a) => a.length < 8 || i % 2 === 0) : y.ticks(5);
    g.append("g").attr("class", "gridl").selectAll("line").data(ticks).join("line").attr("x1", 0).attr("x2", iw).attr("y1", y).attr("y2", y);
    g.append("g").attr("class", "axis").attr("transform", `translate(${iw},0)`).call(d3.axisRight(y).tickValues(ticks).tickFormat(yf).tickSize(0).tickPadding(10));
    g.append("g").attr("class", "axis").attr("transform", `translate(0,${ih})`).call(d3.axisBottom(x).ticks(Math.max(2, Math.floor(iw / 110))).tickSize(0).tickPadding(10).tickFormat((d) => { const yr = d.getUTCFullYear(); return d.getUTCMonth() === 0 && d.getUTCDate() === 1 ? String(yr) : G.date(d, { month: "short", year: "2-digit" }); }));
    if (!o.log && lo < 0 && hi > 0) g.append("line").attr("class", "zero").attr("x1", 0).attr("x2", iw).attr("y1", y(0)).attr("y2", y(0));
    o.series.forEach((s) => {
      if (!s.data.length) return;
      if (s.area) g.append("path").datum(s.data).style("fill", s.color).attr("opacity", s.areaOpacity || 0.14)
        .attr("d", d3.area().x((d) => x(d[0])).y0(y(o.log ? lo : Math.max(lo, Math.min(0, hi)) )).y1((d) => y(d[1])));
      g.append("path").datum(s.data).attr("fill", "none").style("stroke", s.color).attr("stroke-width", s.width || 1.6)
        .attr("stroke-dasharray", s.dash || null).attr("stroke-linejoin", "round").attr("d", d3.line().x((d) => x(d[0])).y((d) => y(d[1])));
      if (o.endLabels !== false) { const l = s.data.at(-1);
        g.append("circle").attr("cx", x(l[0])).attr("cy", y(l[1])).attr("r", 3).style("fill", s.color).attr("stroke", "var(--bg)").attr("stroke-width", 1.5); }
    });
    // Marcas (p. ej. entradas y salidas de un backtest)
    (o.marks || []).forEach((m) => { const px = x(m.t), py = y(m.v); if (px < 0 || px > iw) return;
      g.append("path").attr("d", m.up ? `M${px},${py + 3}l4,7h-8z` : `M${px},${py - 3}l4,-7h-8z`).style("fill", m.c || (m.up ? "var(--up)" : "var(--down)")).attr("stroke", "var(--bg)").attr("stroke-width", .8); });
    // Capa interactiva: cruz + tooltip
    const xh = g.append("line").attr("class", "xh").attr("y1", 0).attr("y2", ih).style("opacity", 0);
    const dots = o.series.map((s) => g.append("circle").attr("r", 3.5).style("fill", s.color).attr("stroke", "var(--bg)").attr("stroke-width", 1.5).style("opacity", 0));
    const bis = d3.bisector((d) => d[0]).center;
    g.append("rect").attr("width", iw).attr("height", ih).attr("fill", "transparent")
      .on("pointermove", (e) => {
        const [mx] = d3.pointer(e), t = x.invert(mx);
        let rows = "", t0 = null;
        o.series.forEach((s, k) => {
          if (!s.data.length) return;
          const d = s.data[bis(s.data, t)]; t0 ||= d[0];
          dots[k].attr("cx", x(d[0])).attr("cy", y(d[1])).style("opacity", 1);
          rows += `<div class="r"><span><i style="background:${s.color}"></i>${G.esc(s.name)}</span><b>${(s.fmt || o.tipFmt || yf)(d[1])}</b></div>`;
        });
        xh.attr("x1", x(t0)).attr("x2", x(t0)).style("opacity", 1);
        tip.innerHTML = `<div class="d">${G.date(t0, { day: "numeric", month: "short", year: "numeric" })}</div>${rows}`;
        const px = x(t0) + M.l, tw = tip.offsetWidth || 170;
        tip.style.left = (px + 14 + tw > W ? px - tw - 14 : px + 14) + "px"; tip.style.top = M.t + 4 + (leg.style.display === "flex" ? leg.offsetHeight + 10 : 0) + "px"; tip.classList.add("on");
        o.onHover?.(t0);
      })
      .on("pointerleave", () => { xh.style("opacity", 0); dots.forEach((d) => d.style("opacity", 0)); tip.classList.remove("on"); o.onHover?.(null); });
  }
  const ro = new ResizeObserver(() => { if (el.clientWidth !== W) draw(); }); ro.observe(el);
  draw();
  return { set(n) { o = { ...o, ...n }; draw(); }, redraw: draw };
};

/* Minigráfico SVG en línea (para tablas y paneles) */
G.spark = (vals, w = 90, h = 26, color) => {
  if (!vals || vals.length < 2) return "";
  const lo = Math.min(...vals), hi = Math.max(...vals), r = hi - lo || 1;
  const c = color || (vals.at(-1) >= vals[0] ? "var(--up)" : "var(--down)");
  const pts = vals.map((v, i) => `${((i / (vals.length - 1)) * w).toFixed(1)},${(h - 2 - ((v - lo) / r) * (h - 4)).toFixed(1)}`).join(" ");
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true" style="display:block;overflow:visible"><polyline points="${pts}" fill="none" stroke="${c}" stroke-width="1.3" stroke-linejoin="round"/></svg>`;
};

/* Animación de números */
G.countTo = (el, to, fmt, ms = 1400) => {
  const t0 = performance.now(), from = 0;
  // El primer fotograma puede llegar con una hora anterior a t0: sin el máximo, la curva daría valores negativos
  const step = (t) => { const k = Math.max(0, Math.min(1, (t - t0) / ms)), e = 1 - Math.pow(1 - k, 4); el.textContent = fmt(from + (to - from) * e); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
};

/* ---------- Sesión de socio: el botón de la cabecera muestra «Mi cuenta» si has entrado ---------- */
G.yo = () => (G._yo ||= fetch("/api/yo", { credentials: "same-origin" }).then((r) => (r.ok ? r.json() : { usuario: null })).then((d) => d.usuario || null).catch(() => null));
function cuenta() {
  const a = document.querySelector("[data-acct]"); if (!a || !/^https?:$/.test(location.protocol)) return;
  G.yo().then((u) => {
    if (!u) return;
    a.href = ROOT + "cuenta.html"; a.classList.add("in");
    a.innerHTML = `<span class="av">${G.esc((u.nombre || "?").trim()[0].toUpperCase())}</span><span class="lbl">Mi cuenta</span>`;
    if (PAGE === "cuenta") a.setAttribute("aria-current", "page");
  });
}

/* ---------- Cielo de estrellas en gris (fondo animado) ----------
   G.cielo(canvas, { densidad (píxeles por estrella), horizonte }) · respeta «reducir movimiento» y se pausa fuera de la vista */
G.cielo = (cv, o = {}) => {
  if (!cv) return;
  const ctx = cv.getContext("2d"), quieto = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let W = 0, H = 0, dpr = 1, estrellas = [], fugaz = null, mx = 0, my = 0, visible = true, raf = 0;
  const crear = () => {
    dpr = Math.min(devicePixelRatio || 1, 2); W = cv.clientWidth; H = cv.clientHeight;
    cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.round((W * H) / Math.max(800, o.densidad || 2600));   // densidad: píxeles por estrella
    estrellas = Array.from({ length: n }, () => ({ x: Math.random() * W, y: Math.random() * H, z: Math.random() ** 2, f: Math.random() * 6.28, v: 0.4 + Math.random() * 1.6 }));
  };
  const pintar = (t) => {
    ctx.clearRect(0, 0, W, H);
    for (const s of estrellas) {
      const tw = quieto ? 0.8 : 0.55 + 0.45 * Math.sin(t * 0.001 * s.v + s.f);
      const px = s.x + mx * (s.z * 14), py = s.y + my * (s.z * 14) - (quieto ? 0 : (t * 0.004 * s.z) % H);
      const y = ((py % H) + H) % H, r = 0.35 + s.z * 1.25;
      ctx.globalAlpha = (0.18 + s.z * 0.75) * tw; ctx.fillStyle = "#e6e8ec";
      ctx.beginPath(); ctx.arc(px, y, r, 0, 6.283); ctx.fill();
      if (s.z > 0.82) { ctx.globalAlpha *= 0.25; ctx.fillRect(px - r * 4, y - 0.3, r * 8, 0.6); ctx.fillRect(px - 0.3, y - r * 4, 0.6, r * 8); }
    }
    if (!quieto) {   // estrella fugaz de vez en cuando
      if (!fugaz && Math.random() < 0.002) fugaz = { x: Math.random() * W * 0.8, y: Math.random() * H * 0.4, k: 0 };
      if (fugaz) { fugaz.k += 0.018; const L = 120, x = fugaz.x + fugaz.k * 420, y = fugaz.y + fugaz.k * 160;
        const g = ctx.createLinearGradient(x - L, y - L * 0.38, x, y); g.addColorStop(0, "rgba(230,232,236,0)"); g.addColorStop(1, "rgba(230,232,236,.8)");
        ctx.globalAlpha = Math.sin(Math.PI * Math.min(fugaz.k, 1)); ctx.strokeStyle = g; ctx.lineWidth = 1.1;
        ctx.beginPath(); ctx.moveTo(x - L, y - L * 0.38); ctx.lineTo(x, y); ctx.stroke(); if (fugaz.k >= 1) fugaz = null; }
    }
    if (o.horizonte) {   // línea de luz sobre un planeta, en la parte baja
      const cy = H * (o.horizonte.y ?? 1.55), R = W * (o.horizonte.r ?? 1.05);
      ctx.globalAlpha = 1;
      const glow = ctx.createRadialGradient(W / 2, cy - R, 0, W / 2, cy - R, W * 0.5);
      glow.addColorStop(0, "rgba(220,224,232,.22)"); glow.addColorStop(1, "rgba(220,224,232,0)");
      ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
      ctx.beginPath(); ctx.arc(W / 2, cy, R, Math.PI * 1.05, Math.PI * 1.95);
      ctx.strokeStyle = "rgba(236,238,242,.85)"; ctx.lineWidth = 1.4; ctx.shadowColor = "rgba(236,238,242,.9)"; ctx.shadowBlur = 18; ctx.stroke(); ctx.shadowBlur = 0;
      ctx.fillStyle = "#040506"; ctx.fill();
    }
    ctx.globalAlpha = 1;
  };
  const bucle = (t) => { pintar(t); if (!quieto && visible) raf = requestAnimationFrame(bucle); };
  crear(); bucle(performance.now());
  new ResizeObserver(() => { crear(); if (quieto || !visible) pintar(performance.now()); }).observe(cv);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting && !document.hidden; cancelAnimationFrame(raf); if (visible && !quieto) raf = requestAnimationFrame(bucle); }).observe(cv);
  document.addEventListener("visibilitychange", () => { visible = !document.hidden; cancelAnimationFrame(raf); if (visible && !quieto) raf = requestAnimationFrame(bucle); });
  addEventListener("pointermove", (e) => { mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; }, { passive: true });
};

/* ---------- Arranque ---------- */
shell();
document.addEventListener("DOMContentLoaded", () => {
  const btn = document.querySelector(".nav-toggle"), nav = document.querySelector(".nav");
  btn?.addEventListener("click", () => btn.setAttribute("aria-expanded", nav.classList.toggle("open")));
  clocks(); setInterval(clocks, 15000);
  ticker(); cmdk(); progress(); cuenta(); G.reveal();
});
