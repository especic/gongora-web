/* ==========================================================================
   GÓNGORA — Mapa económico mundial (Banco Mundial · WDI)
   ========================================================================== */
(async () => {
  const $ = (s) => document.querySelector(s);
  const pct = (d = 1) => (v) => G.fmt(v, d) + "%";
  const usd = (v) => G.big(v) + " $";
  const IND = [
    ["gdp", "NY.GDP.MKTP.KD.ZG", "Crecimiento del PIB real", "Economía", "% anual", "div", pct()],
    ["gdpusd", "NY.GDP.MKTP.CD", "PIB", "Economía", "US$ corrientes", "lvl", usd],
    ["gdppc", "NY.GDP.PCAP.CD", "PIB per cápita", "Economía", "US$ corrientes", "lvl", usd],
    ["gdpppp", "NY.GDP.PCAP.PP.CD", "PIB per cápita (PPA)", "Economía", "US$ internacionales", "lvl", usd],
    ["inf", "FP.CPI.TOTL.ZG", "Inflación", "Precios y empleo", "IPC, % anual", "seq", pct()],
    ["une", "SL.UEM.TOTL.ZS", "Desempleo", "Precios y empleo", "% población activa (OIT)", "seq", pct()],
    ["inv", "NE.GDI.TOTL.ZS", "Inversión", "Economía", "formación bruta de capital, % PIB", "seq", pct()],
    ["debt", "GC.DOD.TOTL.GD.ZS", "Deuda pública", "Finanzas públicas", "gobierno central, % PIB", "seq", pct()],
    ["tax", "GC.TAX.TOTL.GD.ZS", "Recaudación fiscal", "Finanzas públicas", "% PIB", "seq", pct()],
    ["bal", "GC.NLD.TOTL.GD.ZS", "Saldo presupuestario", "Finanzas públicas", "capacidad/necesidad de financiación, % PIB", "div", pct()],
    ["mil", "MS.MIL.XPND.GD.ZS", "Gasto militar", "Finanzas públicas", "% PIB", "seq", pct()],
    ["exp", "NE.EXP.GNFS.CD", "Exportaciones", "Sector exterior", "bienes y servicios, US$", "lvl", usd],
    ["imp", "NE.IMP.GNFS.CD", "Importaciones", "Sector exterior", "bienes y servicios, US$", "lvl", usd],
    ["open", "NE.TRD.GNFS.ZS", "Apertura comercial", "Sector exterior", "comercio, % PIB", "seq", pct(0)],
    ["ca", "BN.CAB.XOKA.GD.ZS", "Cuenta corriente", "Sector exterior", "saldo, % PIB", "div", pct()],
    ["fdi", "BX.KLT.DINV.WD.GD.ZS", "Inversión extranjera directa", "Sector exterior", "entradas netas, % PIB", "div", pct()],
    ["res", "FI.RES.TOTL.CD", "Reservas internacionales", "Sector exterior", "incluido oro, US$", "lvl", usd],
    ["rem", "BX.TRF.PWKR.DT.GD.ZS", "Remesas recibidas", "Sector exterior", "% PIB", "seq", pct()],
    ["rate", "FR.INR.LEND", "Tipo de interés de préstamos", "Finanzas", "%", "seq", pct()],
    ["cred", "FS.AST.PRVT.GD.ZS", "Crédito al sector privado", "Finanzas", "% PIB", "seq", pct(0)],
    ["mcap", "CM.MKT.LCAP.GD.ZS", "Capitalización bursátil", "Finanzas", "empresas cotizadas, % PIB", "seq", pct(0)],
    ["pop", "SP.POP.TOTL", "Población", "Sociedad", "habitantes", "lvl", (v) => G.big(v)],
    ["popg", "SP.POP.GROW", "Crecimiento de la población", "Sociedad", "% anual", "div", pct(2)],
    ["life", "SP.DYN.LE00.IN", "Esperanza de vida", "Sociedad", "años al nacer", "seq", (v) => G.fmt(v, 1) + " años"],
    ["urb", "SP.URB.TOTL.IN.ZS", "Población urbana", "Sociedad", "% del total", "seq", pct(0)],
    ["gini", "SI.POV.GINI", "Desigualdad (Gini)", "Sociedad", "índice 0–100", "seq", (v) => G.fmt(v, 1)],
    ["ren", "EG.FEC.RNEW.ZS", "Energías renovables", "Energía", "% consumo final de energía", "seq", pct(0)],
    ["elec", "EG.ELC.ACCS.ZS", "Acceso a electricidad", "Energía", "% población", "seq", pct(0)],
  ].map(([k, id, n, c, u, t, f]) => ({ k, id, n, c, u, t, f }));
  const byK = Object.fromEntries(IND.map((i) => [i.k, i]));
  const SEQ = ["#141b2b", "#1b2a4a", "#22396b", "#2d4d93", "#3f68c4", "#6f93f0", "#b4c8ff"];
  const DIV = ["#ff6b6b", "#b04a4f", "#5e3438", "#2a2d33", "#2b4266", "#3c66b0", "#7fa6ff"];
  const ND = "#16181c";
  const REAL = new Set(Object.values(window.ISO_N3));
  const Y1 = new Date().getUTCFullYear();
  $("#k-ind").textContent = IND.length;

  /* ---------- Lista de indicadores ---------- */
  let cur = byK[location.hash.slice(1)] || byK.inf;
  function list() {
    const q = $("#ind-q").value.toLowerCase();
    const cats = [...new Set(IND.map((i) => i.c))];
    $("#ind-list").innerHTML = cats.map((c) => { const items = IND.filter((i) => i.c === c && (i.n + i.u).toLowerCase().includes(q)); if (!items.length) return "";
      return `<div class="ind-cat">${c}</div>` + items.map((i) => `<button class="ind-it${i === cur ? " sel" : ""}" data-k="${i.k}"><span>${i.n}</span><span class="t">${i.u}</span></button>`).join(""); }).join("");
  }
  $("#ind-q").addEventListener("input", list);
  $("#ind-list").addEventListener("click", (e) => { const b = e.target.closest("[data-k]"); if (b) setInd(byK[b.dataset.k]); });

  /* ---------- Mapa ---------- */
  const topo = await G.get("https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-110m.json");
  const feats = topojson.feature(topo, topo.objects.countries).features.filter((f) => f.id !== "010");
  feats.forEach((f) => (f.iso = window.ISO_N3[f.id]));
  const W = 1000, H = 500;
  const proj = d3.geoEqualEarth().fitExtent([[8, 8], [W - 8, H - 8]], { type: "Sphere" });
  const path = d3.geoPath(proj);
  const big = (f) => { if (f.geometry.type !== "MultiPolygon") return f; const p = f.geometry.coordinates.map((c) => ({ type: "Polygon", coordinates: c })).sort((a, b) => d3.geoArea(b) - d3.geoArea(a))[0]; return p; };
  feats.forEach((f) => (f.c = proj(d3.geoCentroid(big(f)))));
  const svg = d3.select("#map").append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("role", "img");
  const g = svg.append("g");
  g.append("path").attr("d", path({ type: "Sphere" })).attr("fill", "#08090b").attr("stroke", "var(--line-2)");
  g.append("path").attr("d", path(d3.geoGraticule10())).attr("fill", "none").attr("stroke", "rgba(237,234,227,.035)");
  const cs = g.append("g").selectAll("path").data(feats).join("path").attr("class", "cty").attr("d", path).attr("fill", ND);
  const bub = g.append("g").attr("class", "bubbles");
  const zoom = d3.zoom().scaleExtent([1, 8]).translateExtent([[0, 0], [W, H]]).on("zoom", (e) => {
    g.attr("transform", e.transform); cs.attr("stroke-width", 0.5 / e.transform.k); bub.selectAll("circle").attr("stroke-width", 1 / e.transform.k); });
  svg.call(zoom).on("wheel.zoom", null);
  $("#z-in").onclick = () => svg.transition().call(zoom.scaleBy, 1.6);
  $("#z-out").onclick = () => svg.transition().call(zoom.scaleBy, 1 / 1.6);
  $("#z-0").onclick = () => svg.transition().duration(600).call(zoom.transform, d3.zoomIdentity);

  /* ---------- Datos ---------- */
  let data = {}, years = [], year = Y1 - 2, scale = null, mode = "fill", sel = null;
  const val = (iso, y = year) => { const c = data[iso]; if (!c) return null; for (let k = y; k >= y - 4; k--) if (c.v[k] != null) return [c.v[k], k]; return null; };
  async function setInd(ind) {
    cur = ind; history.replaceState(null, "", "#" + ind.k); list();
    $("#m-title").textContent = ind.n; $("#m-unit").textContent = ind.u;
    $("#map").classList.add("busy");
    const rows = await G.wb(ind.id, "all", `date=2000:${Y1}`);
    data = {};
    rows.forEach((r) => { if (!REAL.has(r.countryiso3code)) return; (data[r.countryiso3code] ||= { n: G.regionName(r.country.id, r.country.value), iso2: r.country.id, v: {} }).v[+r.date] = r.value; });
    const cnt = d3.rollup(rows.filter((r) => REAL.has(r.countryiso3code)), (v) => v.length, (r) => +r.date);
    const mx = d3.max(cnt.values()) || 0;
    years = [...cnt.keys()].sort();
    const good = years.filter((y) => cnt.get(y) >= mx * 0.6);
    const yMax = good.at(-1) || years.at(-1);
    $("#year").min = years[0] || 2000; $("#year").max = yMax; year = Math.min(Math.max(year, +$("#year").min), yMax);
    if (!ind._seen) { year = yMax; ind._seen = 1; }
    $("#year").value = year; $("#k-yr").textContent = yMax;
    const pool = rows.filter((r) => REAL.has(r.countryiso3code)).map((r) => r.value).sort(d3.ascending);
    if (ind.t === "div") { const a = d3.quantile(pool.map(Math.abs).sort(d3.ascending), 0.9) || 1; const n = (x) => +d3.format(".2r")(x);
      scale = d3.scaleThreshold().domain([-n(a), -n(a / 2), -n(a / 5), n(a / 5), n(a / 2), n(a)]).range(DIV); }
    else { const th = [1, 2, 3, 4, 5, 6].map((k) => +d3.format(".2r")(d3.quantile(pool, k / 7)));
      scale = d3.scaleThreshold().domain([...new Set(th)]).range(SEQ.slice(SEQ.length - new Set(th).size - 1)); }
    document.querySelector('#mode [data-m="bubble"]').disabled = ind.t !== "lvl";
    if (ind.t !== "lvl" && mode === "bubble") setMode("fill");
    $("#m-src").textContent = `Fuente: Banco Mundial · WDI · ${ind.id}. Si un país no tiene dato en el año elegido se muestra su último dato de los 4 años anteriores.`;
    $("#map").classList.remove("busy");
    draw(true);
    if (sel) profileRank();
  }
  function draw(anim) {
    $("#yr").textContent = year;
    const t = anim ? cs.transition().duration(500) : cs;
    if (mode === "fill") t.attr("fill", (f) => { const v = val(f.iso); return v ? scale(v[0]) : ND; });
    else t.attr("fill", "#1a1d23");
    const pts = mode === "bubble" ? feats.map((f) => ({ f, v: val(f.iso) })).filter((d) => d.v && d.v[0] > 0).sort((a, b) => b.v[0] - a.v[0]) : [];
    const r = d3.scaleSqrt().domain([0, d3.max(pts, (d) => d.v[0]) || 1]).range([0, 38]);
    bub.selectAll("circle").data(pts, (d) => d.f.iso).join((e) => e.append("circle").attr("r", 0)).attr("cx", (d) => d.f.c[0]).attr("cy", (d) => d.f.c[1])
      .attr("fill", "rgba(91,140,255,.28)").attr("stroke", "var(--accent-2)").attr("stroke-width", 1).transition().duration(500).attr("r", (d) => r(d.v[0]));
    // Leyenda
    const th = scale.domain(), cols = scale.range();
    $("#legend").innerHTML = mode === "fill" ? `<div class="ls-sw">${cols.map((c) => `<span style="background:${c}"></span>`).join("")}</div><div class="ls-lb">${th.map((x) => `<span>${cur.t === "lvl" ? G.big(x, 0) : G.fmt(x, Math.abs(x) < 10 ? 1 : 0)}</span>`).join("")}</div>`
      : `<div class="ls-lb" style="padding:0">Tamaño proporcional al valor · ${cur.u}</div>`;
    const vals = feats.map((f) => val(f.iso)).filter(Boolean).map((v) => v[0]);
    $("#k-cty").textContent = vals.length; $("#k-med").textContent = vals.length ? cur.f(d3.median(vals)) : "—"; $("#k-med-s").textContent = cur.n + " · " + year;
    rank(); dist();
    cs.classed("sel", (f) => f.iso === sel);
  }
  function setMode(m) { mode = m; document.querySelectorAll("#mode button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.m === m)); draw(true); }
  document.querySelectorAll("#mode button").forEach((b) => b.addEventListener("click", () => !b.disabled && setMode(b.dataset.m)));

  // Tooltip
  const tip = $("#tip");
  cs.on("pointermove", (e, f) => {
    const v = val(f.iso), c = data[f.iso], b = $("#map").getBoundingClientRect();
    const rk = v ? ranking().findIndex((r) => r.iso === f.iso) + 1 : 0;
    tip.innerHTML = `<div class="d">${c ? c.n : f.properties.name}</div><div class="r"><span>${cur.n}</span><b>${v ? cur.f(v[0]) : "Sin datos"}</b></div>${v ? `<div class="r"><span>Año</span><b>${v[1]}</b></div><div class="r"><span>Posición</span><b>${rk} de ${ranking().length}</b></div>` : ""}`;
    const x = e.clientX - b.left, y = e.clientY - b.top, tw = tip.offsetWidth;
    tip.style.left = (x + 16 + tw > b.width ? x - tw - 16 : x + 16) + "px"; tip.style.top = Math.max(8, y - 40) + "px"; tip.classList.add("on");
  }).on("pointerleave", () => tip.classList.remove("on")).on("click", (e, f) => f.iso && data[f.iso] && select(f.iso));

  /* ---------- Clasificación y distribución ---------- */
  let rkCache = null, rkKey = "";
  function ranking() {
    const key = cur.k + year; if (rkKey === key) return rkCache;
    rkKey = key; rkCache = Object.keys(data).map((iso) => ({ iso, n: data[iso].n, v: val(iso), p: val(iso, year - 5) })).filter((r) => r.v).sort((a, b) => b.v[0] - a.v[0]);
    return rkCache;
  }
  function rank() {
    const q = $("#rk-q").value.toLowerCase(), rs = ranking();
    const chg = (r) => { if (!r.p) return "—"; const d = cur.t === "lvl" ? (r.v[0] / r.p[0] - 1) * 100 : r.v[0] - r.p[0];
      return `<span class="${G.dir(d)}">${cur.t === "lvl" ? G.pct(d, 1) : G.sig(d) + G.fmt(Math.abs(d), 1) + (cur.u.includes("%") ? " pp" : "")}</span>`; };
    $("#rank").innerHTML = `<thead><tr><th class="l">#</th><th class="l">País</th><th>${G.esc(cur.n)}</th><th>Año</th><th>Cambio 5 años</th><th class="l">Escala</th></tr></thead><tbody>` +
      rs.map((r, i) => ({ r, i })).filter(({ r }) => r.n.toLowerCase().includes(q)).map(({ r, i }) =>
        `<tr class="click${r.iso === sel ? " sel" : ""}" data-iso="${r.iso}"><td class="l muted">${i + 1}</td><td class="name">${G.esc(r.n)}<span class="sub">${r.iso}</span></td><td>${cur.f(r.v[0])}</td><td class="muted">${r.v[1]}</td><td>${chg(r)}</td><td class="l"><i class="sw" style="background:${scale(r.v[0])}"></i></td></tr>`).join("") + "</tbody>";
  }
  $("#rk-q").addEventListener("input", rank);
  $("#rank").addEventListener("click", (e) => { const tr = e.target.closest("tr[data-iso]"); if (tr) select(tr.dataset.iso); });
  function dist() {
    const rs = ranking(), el = $("#dist"), Wd = el.clientWidth || 380, Hd = 220, m = { t: 10, r: 8, b: 24, l: 8 };
    if (!rs.length) { el.innerHTML = ""; return; }
    const lg = cur.t === "lvl", vals = rs.map((r) => (lg ? Math.log10(Math.max(r.v[0], 1e-9)) : r.v[0]));
    const lo = d3.quantile([...vals].sort(d3.ascending), 0.01), hi = d3.quantile([...vals].sort(d3.ascending), 0.99);
    const x = d3.scaleLinear().domain([lo, hi]).nice().range([m.l, Wd - m.r]);
    const bins = d3.bin().domain(x.domain()).thresholds(x.ticks(22))(vals.map((v) => Math.max(lo, Math.min(hi, v))));
    const y = d3.scaleLinear().domain([0, d3.max(bins, (b) => b.length)]).range([Hd - m.b, m.t]);
    const inv = (v) => (lg ? 10 ** v : v), s = sel && rs.find((r) => r.iso === sel);
    el.innerHTML = `<svg viewBox="0 0 ${Wd} ${Hd}" style="width:100%;display:block">${bins.map((b) => `<rect x="${x(b.x0) + 1}" y="${y(b.length)}" width="${Math.max(0, x(b.x1) - x(b.x0) - 2)}" height="${y(0) - y(b.length)}" rx="1" fill="${scale(inv((b.x0 + b.x1) / 2))}"><title>${b.length} países</title></rect>`).join("")}
      ${x.ticks(5).map((t) => `<text class="ax" x="${x(t)}" y="${Hd - 6}" text-anchor="middle">${lg ? G.big(10 ** t, 0) : G.fmt(t, Math.abs(t) < 10 ? 1 : 0)}</text>`).join("")}
      ${s ? `<line x1="${x(lg ? Math.log10(s.v[0]) : s.v[0])}" x2="${x(lg ? Math.log10(s.v[0]) : s.v[0])}" y1="${m.t}" y2="${Hd - m.b}" stroke="var(--ink)" stroke-dasharray="2 3"/><text class="ax hi" x="${x(lg ? Math.log10(s.v[0]) : s.v[0]) + 5}" y="${m.t + 10}">${G.esc(s.n)}</text>` : ""}</svg>`;
    $("#dist-s").textContent = `${rs.length} países · ${year}${lg ? " · escala log." : ""}`;
  }

  /* ---------- Ficha de país ---------- */
  const KEY = ["NY.GDP.MKTP.CD", "NY.GDP.MKTP.KD.ZG", "NY.GDP.PCAP.CD", "FP.CPI.TOTL.ZG", "SL.UEM.TOTL.ZS", "GC.DOD.TOTL.GD.ZS", "BN.CAB.XOKA.GD.ZS", "NE.EXP.GNFS.ZS", "SP.POP.TOTL", "SP.DYN.LE00.IN"];
  const KEYN = { "NE.EXP.GNFS.ZS": { n: "Exportaciones", f: pct() } };
  const REG = [["Europe", "Europa y Asia Central"], ["East Asia", "Asia oriental y Pacífico"], ["Latin", "América Latina y Caribe"], ["Middle East", "Oriente Medio y Norte de África"], ["North America", "Norteamérica"], ["South Asia", "Asia meridional"], ["Sub-Saharan", "África subsahariana"]];
  const INC = [["High", "Renta alta"], ["Upper middle", "Renta media-alta"], ["Lower middle", "Renta media-baja"], ["Low", "Renta baja"]];
  const tr = (arr, s) => (arr.find(([k]) => (s || "").startsWith(k)) || [, s || "—"])[1];
  function profileRank() { const rs = ranking(), i = rs.findIndex((r) => r.iso === sel); const el = $("#p-rank"); if (el) el.innerHTML = i >= 0 ? `<b>${i + 1}</b> de ${rs.length} en ${G.esc(cur.n.toLowerCase())} (${year})` : "Sin dato para el indicador actual"; }
  async function select(iso) {
    sel = iso; cs.classed("sel", (f) => f.iso === iso); rank(); dist();
    const box = $("#profile"), c = data[iso];
    box.classList.add("open");
    box.innerHTML = `<div class="pnl-h"><span>Ficha de país</span><button class="btn ghost sm" id="p-x" aria-label="Cerrar">✕</button></div><div class="p-head"><div class="p-name">${G.esc(c.n)}</div><div class="p-meta" id="p-meta">${iso}</div><div class="p-rank" id="p-rank"></div></div><div class="p-list loading">Cargando indicadores</div>`;
    $("#p-x").onclick = () => { sel = null; box.classList.remove("open"); box.innerHTML = `<div class="pnl-h"><span>Ficha de país</span></div><div class="profile-empty">Haz clic en un país para ver su ficha.</div>`; cs.classed("sel", false); rank(); dist(); };
    profileRank();
    const [meta, rows] = await Promise.all([
      G.get(`https://api.worldbank.org/v2/country/${iso}?format=json`).then((j) => j[1]?.[0]).catch(() => null),
      G.get(`https://api.worldbank.org/v2/country/${iso}/indicator/${KEY.join(";")}?source=2&format=json&date=2000:${Y1}&per_page=2000`).then((j) => j[1] || []),
    ]);
    if (sel !== iso) return;
    if (meta) $("#p-meta").textContent = `${tr(REG, meta.region?.value)} · ${tr(INC, meta.incomeLevel?.value)}${meta.capitalCity ? " · Capital: " + meta.capitalCity : ""}`;
    const items = KEY.map((id) => { const ind = IND.find((i) => i.id === id) || { n: KEYN[id]?.n || id, f: KEYN[id]?.f || ((v) => G.fmt(v, 1)) };
      const s = rows.filter((r) => r.indicator.id === id && r.value != null).map((r) => [+r.date, r.value]).sort((a, b) => a[0] - b[0]);
      return { ind, s }; }).filter((x) => x.s.length);
    box.querySelector(".p-list").outerHTML = `<div class="p-list">${items.map(({ ind, s }) => `<div class="p-it"><div><div class="p-l">${ind.n}</div><div class="p-v">${ind.f(s.at(-1)[1])} <span class="muted">${s.at(-1)[0]}</span></div></div>${G.spark(s.map((x) => x[1]), 96, 28, "var(--accent-2)")}</div>`).join("")}</div>
      <div class="pnl-f">Serie 2000–${items[0]?.s.at(-1)[0] || ""} · Banco Mundial</div>`;
  }

  /* ---------- Línea temporal ---------- */
  $("#year").addEventListener("input", (e) => { year = +e.target.value; rkKey = ""; draw(false); if (sel) profileRank(); });
  let timer = null;
  $("#play").addEventListener("click", () => {
    if (timer) { clearInterval(timer); timer = null; $("#play").textContent = "▶"; return; }
    const mx = +$("#year").max; year = +$("#year").min; $("#play").textContent = "❚❚";
    const step = () => { $("#year").value = year; rkKey = ""; draw(true); if (sel) profileRank(); if (year >= mx) { clearInterval(timer); timer = null; $("#play").textContent = "▶"; } else year++; };
    step(); timer = setInterval(step, 750);
  });

  list();
  await setInd(cur);
  addEventListener("hashchange", () => byK[location.hash.slice(1)] && setInd(byK[location.hash.slice(1)]));
})();
