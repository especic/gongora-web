/* ==========================================================================
   GÓNGORA — Aviones (OpenSky) y estrechos marítimos (FMI PortWatch)
   ========================================================================== */
(async () => {
  const $ = (s) => document.querySelector(s);
  const DEG = Math.PI / 180;
  const land = G.get("https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/land-110m.json").then((t) => topojson.feature(t, t.objects.land));

  /* =================== AVIONES =================== */
  const REG = { world: null, eu: [-25, 34, 45, 71], na: [-128, 14, -60, 58], as: [92, -2, 148, 50], me: [28, 12, 64, 42], sa: [-84, -56, -33, 13], af: [-20, -36, 52, 38] };
  const cv = $("#air-cv"), ctx = cv.getContext("2d"), stage = $("#air"), tip = $("#air-tip");
  const altCol = d3.scaleSequential(d3.interpolateRgb("#3a5fb0", "#e6efff")).domain([0, 12500]).clamp(true);
  let W, H, dpr, proj, path, bg, planes = [], t0 = 0, region = "world", hover = null, landGeo = null, fetchedAt = 0;

  function setup() {
    dpr = Math.min(devicePixelRatio || 1, 2); W = stage.clientWidth; H = Math.round(Math.min(620, Math.max(360, W * 0.52)));
    stage.style.height = H + "px"; cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + "px"; cv.style.height = H + "px";
    const b = REG[region];
    proj = b ? d3.geoMercator().fitExtent([[10, 10], [W - 10, H - 10]], { type: "Feature", geometry: { type: "Polygon", coordinates: [[[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]], [b[0], b[1]]]] } })
      : d3.geoEqualEarth().fitExtent([[10, 10], [W - 10, H - 10]], { type: "Sphere" });
    // Fondo (tierra) en un lienzo aparte: solo se redibuja al cambiar de región o tamaño
    bg = document.createElement("canvas"); bg.width = W * dpr; bg.height = H * dpr;
    const b2 = bg.getContext("2d"); b2.setTransform(dpr, 0, 0, dpr, 0, 0); path = d3.geoPath(proj, b2);
    if (!b) { b2.beginPath(); path({ type: "Sphere" }); b2.fillStyle = "#08090b"; b2.fill(); b2.strokeStyle = "rgba(237,234,227,.12)"; b2.stroke(); }
    b2.beginPath(); path(d3.geoGraticule10()); b2.strokeStyle = "rgba(237,234,227,.035)"; b2.lineWidth = 0.6; b2.stroke();
    if (landGeo) { b2.beginPath(); path(landGeo); b2.fillStyle = "#121419"; b2.fill(); b2.strokeStyle = "rgba(237,234,227,.10)"; b2.lineWidth = 0.6; b2.stroke(); }
    stats();
  }
  land.then((l) => { landGeo = l; setup(); });
  new ResizeObserver(() => { if (stage.clientWidth !== W) setup(); }).observe(stage);
  document.querySelectorAll("#reg button").forEach((b) => b.addEventListener("click", () => {
    region = b.dataset.r; document.querySelectorAll("#reg button").forEach((x) => x.setAttribute("aria-pressed", x === b)); setup(); }));

  // Posición estimada: se avanza cada avión según su velocidad y rumbo desde la última lectura
  const pos = (p, dt) => { const d = p.v * dt, tr = p.tr * DEG;
    return [p.lon + (d * Math.sin(tr)) / (111320 * Math.max(Math.cos(p.lat * DEG), 0.05)), p.lat + (d * Math.cos(tr)) / 110540]; };
  async function fetchPlanes() {
    try {
      const d = await G.aircraft();
      planes = d.a.filter((a) => !a[7]).map((a) => ({ lon: a[0], lat: a[1], alt: a[2], v: a[3], tr: a[4], cs: a[5], c: a[6] }));
      t0 = d.time * 1000; fetchedAt = Date.now();
      // Honestidad con la hora: «En directo» solo si la lectura tiene menos de 5 minutos
      const age = fetchedAt - t0, live = age < 5 * 60e3;
      const hora = new Date(t0).toLocaleString("es-ES", age > 12 * 36e5 ? { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" } : { hour: "2-digit", minute: "2-digit" });
      $("#air-st").className = live ? "chip live" : "chip"; $("#air-st").textContent = live ? "En directo" : `Lectura ${hora}`;
      $("#air-src").textContent = `Fuente: OpenSky Network · lectura de las ${hora}${age > 90e3 ? ` (hace ${G.fmt(age / 60e3, 0)} min)` : ""} · se renueva normalmente cada hora · hasta 10 min después de la lectura, posición estimada por velocidad y rumbo`;
      const air = planes.length, alt = d3.mean(planes, (p) => p.alt), spd = d3.mean(planes, (p) => p.v) * 3.6;
      $("#k-air").textContent = G.fmt(air, 0); $("#k-air-s").textContent = `${G.fmt(d.n - air, 0)} más en tierra`;
      $("#k-alt").textContent = G.fmt(alt, 0); $("#k-spd").textContent = G.fmt(spd, 0);
      stats();
    } catch (e) { $("#air-st").className = "chip off"; $("#air-st").textContent = "Sin conexión"; $("#air-src").textContent = "Los datos de aviones no están disponibles ahora mismo. Se reintentará en 60 s."; }
  }
  fetchPlanes(); setInterval(fetchPlanes, 60000);

  // OpenSky da el país en inglés: lo pasamos a español con la API Intl del navegador
  const EN2ES = (() => { const m = {}; try { const en = new Intl.DisplayNames(["en"], { type: "region" }), es = new Intl.DisplayNames(["es"], { type: "region" });
    for (let a = 65; a < 91; a++) for (let b = 65; b < 91; b++) { const c = String.fromCharCode(a, b); const n = en.of(c); if (n && n !== c) m[n] = es.of(c); } } catch {}
    Object.assign(m, { "Republic of Korea": "Corea del Sur", "Russian Federation": "Rusia", "Iran, Islamic Republic of": "Irán", "Viet Nam": "Vietnam", "Kingdom of the Netherlands": "Países Bajos", "Czech Republic": "Chequia", "Turkey": "Turquía", "Taiwan": "Taiwán", "Republic of Moldova": "Moldavia", "Syrian Arab Republic": "Siria", "Lao People's Democratic Republic": "Laos", "Bolivia (Plurinational State of)": "Bolivia", "Venezuela (Bolivarian Republic of)": "Venezuela", "United Republic of Tanzania": "Tanzania", "Democratic Republic of the Congo": "R. D. del Congo" });
    return (n) => m[n] || n; })();
  function visible() { const b = REG[region]; return b ? planes.filter((p) => p.lon >= b[0] && p.lon <= b[2] && p.lat >= b[1] && p.lat <= b[3]) : planes; }
  function stats() {
    const v = visible(); if (!v.length) return;
    const by = d3.rollups(v, (x) => x.length, (p) => p.c).sort((a, b) => b[1] - a[1]).slice(0, 12), mx = by[0][1];
    $("#ctry").innerHTML = `<ul class="bars">${by.map(([c, n]) => `<li><span class="bl">${G.esc(EN2ES(c))}</span><span class="bb"><i style="width:${(n / mx) * 100}%"></i></span><span class="bn">${G.fmt(n, 0)}</span></li>`).join("")}</ul>`;
    $("#ctry-s").textContent = `${G.fmt(v.length, 0)} en el área`;
    const bins = d3.bin().domain([0, 13000]).thresholds(d3.range(0, 13000, 1000))(v.map((p) => p.alt)), my = d3.max(bins, (b) => b.length);
    $("#alt-h").innerHTML = `<svg viewBox="0 0 260 120" style="width:100%">${bins.map((b, i) => `<rect x="${i * 20 + 1}" y="${100 - (b.length / my) * 92}" width="18" height="${(b.length / my) * 92}" rx="1" fill="${altCol((b.x0 + b.x1) / 2)}"><title>${b.x0}–${b.x1} m: ${b.length}</title></rect>`).join("")}
      <text class="ax" x="0" y="115">0</text><text class="ax" x="120" y="115" text-anchor="middle">6.000 m</text><text class="ax" x="260" y="115" text-anchor="end">13.000</text></svg>`;
  }

  let vis = true; new IntersectionObserver(([e]) => (vis = e.isIntersecting)).observe(stage);
  function frame() {
    requestAnimationFrame(frame);
    if (!vis || !bg) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); ctx.drawImage(bg, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const dt = Math.min((Date.now() - t0) / 1000, 600), zoomed = !!REG[region], s = zoomed ? 3.2 : 1.6;
    for (const p of planes) {
      const [lo, la] = pos(p, dt), xy = proj([lo, la]); if (!xy) continue;
      const [x, y] = xy; if (x < 0 || y < 0 || x > W || y > H) continue;
      p.x = x; p.y = y; ctx.fillStyle = altCol(p.alt);
      if (zoomed) { const a = p.tr * DEG; ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(s * 0.7, s); ctx.lineTo(-s * 0.7, s); ctx.closePath(); ctx.fill(); ctx.restore(); }
      else ctx.fillRect(x - s / 2, y - s / 2, s, s);
    }
    if (hover) { ctx.strokeStyle = "#fff"; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(hover.x, hover.y, 7, 0, 7); ctx.stroke(); }
  }
  requestAnimationFrame(frame);
  cv.addEventListener("pointermove", (e) => {
    const r = cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    let best = null, bd = 144;
    for (const p of planes) { if (p.x == null) continue; const d = (p.x - mx) ** 2 + (p.y - my) ** 2; if (d < bd) { bd = d; best = p; } }
    hover = best;
    if (!best) { tip.classList.remove("on"); return; }
    tip.innerHTML = `<div class="d">${G.esc(best.cs || "Sin indicativo")} · ${G.esc(EN2ES(best.c))}</div><div class="r"><span>Altitud</span><b>${G.fmt(best.alt, 0)} m · ${G.fmt(best.alt * 3.28084, 0)} ft</b></div><div class="r"><span>Velocidad</span><b>${G.fmt(best.v * 3.6, 0)} km/h</b></div><div class="r"><span>Rumbo</span><b>${G.fmt(best.tr, 0)}°</b></div>`;
    const tw = tip.offsetWidth; tip.style.left = (mx + 16 + tw > W ? mx - tw - 16 : mx + 16) + "px"; tip.style.top = Math.max(6, my - 30) + "px"; tip.classList.add("on");
  });
  cv.addEventListener("pointerleave", () => { hover = null; tip.classList.remove("on"); });

  /* =================== BARCOS =================== */
  const PWB = "https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/Daily_Chokepoints_Data/FeatureServer/0/query";
  const daily = (from, to) => G.get(`${PWB}?${new URLSearchParams({ where: `date>=DATE '${from}' AND date<=DATE '${to}'`, outFields: "date,portname,n_total", resultRecordCount: 4000, f: "json" })}`).then((j) => j.features.map((f) => f.attributes));
  const DAY = 864e5;
  try {
    const [pts, last] = await Promise.all([G.pwPoints(), G.pwLatest()]);
    const end = new Date(last[0].date + "T00:00:00Z"), from = (k) => G.iso(end - k * DAY);
    const [now, prev, mon] = await Promise.all([daily(from(27), G.iso(end)), daily(G.iso(end - (365 + 27) * DAY), G.iso(end - 365 * DAY)), G.pwMonthly()]);
    $("#ship-asof").textContent = `Último dato: ${G.date(end)} · FMI PortWatch`;
    const avg = (rows, n, days) => d3.mean(rows.filter((r) => r.portname === n && (!days || r.date > G.iso(end - days * DAY))), (r) => r.n_total);
    const rows = pts.map((p) => {
      const a7 = avg(now, p.portname, 7), a28 = avg(now, p.portname), b28 = avg(prev, p.portname);
      const m = mon.filter((r) => r.portname === p.portname).sort((a, b) => a.year - b.year || a.month - b.month).slice(-25, -1);
      return { ...p, es: G.chokeName(p.portname), a7, yoy: b28 ? (a28 / b28 - 1) * 100 : null, spark: m.map((r) => r.n_total), tk: p.vessel_count_total ? (p.vessel_count_tanker / p.vessel_count_total) * 100 : null };
    }).sort((a, b) => (b.a7 || 0) - (a.a7 || 0));
    $("#k-ship").textContent = G.fmt(d3.sum(rows, (r) => r.a7 || 0), 0); $("#k-ship-s").textContent = `buques/día · 7 días hasta ${G.date(end, { day: "numeric", month: "short" })}`;
    const yc = (v) => (v == null ? "#2a2d33" : v <= -20 ? "#ff6b6b" : v <= -5 ? "#5e3438" : v < 5 ? "#2a2d33" : v < 20 ? "#3c66b0" : "#7fa6ff");

    // Mapa
    const lg = await land, Wm = 900, Hm = 440, pj = d3.geoEqualEarth().fitExtent([[6, 6], [Wm - 6, Hm - 6]], { type: "Sphere" }), pa = d3.geoPath(pj);
    const r = d3.scaleSqrt().domain([0, d3.max(rows, (x) => x.a7 || 0)]).range([3, 26]);
    $("#ship-map").insertAdjacentHTML("afterbegin", `<svg viewBox="0 0 ${Wm} ${Hm}" style="width:100%;display:block"><path d="${pa({ type: "Sphere" })}" fill="#08090b" stroke="var(--line-2)"/><path d="${pa(lg)}" fill="#121419" stroke="rgba(237,234,227,.1)" stroke-width=".5"/>
      ${rows.slice().reverse().map((x) => { const [cx, cy] = pj([x.lon, x.lat]); return `<circle class="cp" data-n="${G.esc(x.portname)}" cx="${cx}" cy="${cy}" r="${r(x.a7 || 0)}" fill="${yc(x.yoy)}" fill-opacity=".85" stroke="var(--bg)" stroke-width="1.5"/>`; }).join("")}
      ${rows.slice(0, 8).map((x) => { const [cx, cy] = pj([x.lon, x.lat]); return `<text class="ax" x="${cx + r(x.a7) + 4}" y="${cy + 3}">${G.esc(x.es)}</text>`; }).join("")}</svg>`);
    const stip = $("#ship-tip");
    $("#ship-map").addEventListener("pointermove", (e) => { const c = e.target.closest(".cp"); if (!c) { stip.classList.remove("on"); return; }
      const x = rows.find((q) => q.portname === c.dataset.n), b = $("#ship-map").getBoundingClientRect();
      stip.innerHTML = `<div class="d">${G.esc(x.es)}</div><div class="r"><span>Buques/día (7 d)</span><b>${G.fmt(x.a7, 1)}</b></div><div class="r"><span>Interanual (28 d)</span><b class="${G.dir(x.yoy)}">${G.pct(x.yoy, 1)}</b></div><div class="r"><span>Petroleros</span><b>${G.fmt(x.tk, 0)}%</b></div>`;
      const mx = e.clientX - b.left, tw = stip.offsetWidth; stip.style.left = (mx + 16 + tw > b.width ? mx - tw - 16 : mx + 16) + "px"; stip.style.top = e.clientY - b.top - 30 + "px"; stip.classList.add("on"); });
    $("#ship-map").addEventListener("pointerleave", () => stip.classList.remove("on"));
    $("#ship-map").addEventListener("click", (e) => { const c = e.target.closest(".cp"); if (c) detail(c.dataset.n); });

    // Tabla
    const IND_ES = { "Mineral Products": "Minerales y energía", "Vegetable Products": "Productos agrícolas", "Machinery & Electrical": "Maquinaria", "Chemical & Allied Industries": "Química", "Transportation": "Vehículos", "Metals": "Metales", "Plastics & Rubbers": "Plásticos", "Foodstuffs": "Alimentación", "Textiles": "Textil", "Wood & Wood Products": "Madera" };
    $("#ship-tbl").innerHTML = `<thead><tr><th class="l">#</th><th class="l">Estrecho</th><th>Buques/día · 7 d</th><th>Interanual · 28 d</th><th>24 meses</th><th>% petroleros</th><th class="l">Principal carga</th></tr></thead><tbody>${rows.map((x, i) =>
      `<tr class="click" data-n="${G.esc(x.portname)}"><td class="l muted">${i + 1}</td><td class="name">${G.esc(x.es)}</td><td>${G.fmt(x.a7, 1)}</td><td class="${G.dir(x.yoy)}">${G.pct(x.yoy, 1)}</td><td>${G.spark(x.spark, 110, 22, "var(--accent-2)")}</td><td>${x.tk != null ? G.fmt(x.tk, 0) + "%" : "—"}</td><td class="l muted">${IND_ES[x.industry_top1] || x.industry_top1 || "—"}</td></tr>`).join("")}</tbody>`;
    $("#ship-tbl").addEventListener("click", (e) => { const tr = e.target.closest("tr[data-n]"); if (tr) detail(tr.dataset.n); });

    // Detalle
    let ch = null, dname = null, yrs = 0;
    async function detail(n) {
      dname = n; $("#sd-t").textContent = G.chokeName(n);
      document.querySelectorAll("#ship-tbl tr").forEach((tr) => tr.classList.toggle("sel", tr.dataset.n === n));
      const d = await G.pwDaily(n); if (dname !== n) return;
      const ma = (k) => d.map((r, i) => (i >= 6 ? [new Date(r.date + "T00:00:00Z"), d3.mean(d.slice(i - 6, i + 1), (x) => x[k])] : null)).filter(Boolean);
      const f = (s) => (yrs ? s.filter((x) => x[0] > new Date(Date.now() - yrs * 365 * DAY)) : s);
      const o = { height: 330, series: [{ name: "Total", color: "var(--c1)", data: f(ma("n_total")), width: 1.8 }, { name: "Petroleros", color: "var(--c2)", data: f(ma("n_tanker")) },
        { name: "Portacontenedores", color: "var(--c3)", data: f(ma("n_container")) }, { name: "Graneleros", color: "var(--c4)", data: f(ma("n_dry_bulk")) }], yFmt: (v) => G.fmt(v, 0), tipFmt: (v) => G.fmt(v, 1) };
      ch ? ch.set(o) : (ch = G.lineChart($("#sd-chart"), o));
      $("#sd-f").textContent = `Buques al día, media móvil de 7 días · ${d.length} días de datos desde ${G.date(d[0].date)}.`;
    }
    document.querySelectorAll("#sd-r button").forEach((b) => b.addEventListener("click", () => { yrs = +b.dataset.y; document.querySelectorAll("#sd-r button").forEach((x) => x.setAttribute("aria-pressed", x === b)); detail(dname); }));
    detail(location.hash === "#barcos" ? "Strait of Hormuz" : "Suez Canal");
  } catch (e) { console.error(e); $("#ship-tbl").innerHTML = '<tbody><tr><td class="loading">PortWatch no responde ahora mismo.</td></tr></tbody>'; }
})();
