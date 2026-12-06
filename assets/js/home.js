/* ==========================================================================
   GÓNGORA — Portada
   · Precarga con progreso real de las conexiones
   · Globo en canvas: tierra en puntos, aviones (OpenSky), estrechos (PortWatch), rutas
   · Indicadores en vivo · Scrollytelling con cinco series históricas
   ========================================================================== */
(() => {
  /* ---------------- Precarga ---------------- */
  const pl = document.querySelector(".preload");
  const plN = document.getElementById("pl-n"), plBar = document.getElementById("pl-bar"), plLog = document.getElementById("pl-log");
  document.getElementById("pl-date").textContent = new Date().toLocaleDateString("es-ES", { day: "2-digit", month: "2-digit", year: "numeric" });
  let shown = 0, target = 0, finished = false;
  const tickN = () => { shown += (target - shown) * 0.12; plN.textContent = String(Math.round(shown)).padStart(3, "0"); plBar.style.width = shown + "%"; if (!finished || shown < 99.5) requestAnimationFrame(tickN); };
  requestAnimationFrame(tickN);
  const tasks = [];
  const track = (label, p) => { tasks.push(p); p.then(() => { plLog.textContent = label; }, () => { plLog.textContent = label + " · sin conexión"; })
    .finally(() => { target = Math.min(100, target + 100 / 6); }); return p; };
  const reveal = () => { if (finished) return; finished = true; target = 100; setTimeout(() => { pl.classList.add("done"); document.querySelectorAll(".hero [data-manual]").forEach((e) => e.classList.add("in")); setTimeout(() => pl.classList.add("gone"), 1200); }, 450); };

  /* ---------------- Datos ---------------- */
  const land = track("Cartografía cargada", G.get("https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/land-110m.json"));
  const air = track("OpenSky · aviones en vuelo", G.aircraft());
  const chokes = track("FMI PortWatch · 28 estrechos", G.pwPoints());
  const latest = track("PortWatch · último día", G.pwLatest());
  const fx = track("BCE · tipos de referencia", G.fxRecent());
  const btc = track("Binance · criptoactivos", G.binance24());
  Promise.allSettled(tasks).then(reveal);
  setTimeout(reveal, 4200); // nunca bloquear más de 4 s

  /* ---------------- Globo ---------------- */
  const cv = document.getElementById("globe"), ctx = cv.getContext("2d");
  let W, H, R, cx, cy, dpr;
  let rotL = -10, rotP = -18, vel = 0.045, dragging = false;
  const DEG = Math.PI / 180;
  let dots = [], planes = [], points = [], routes = [], hover = null;

  const xyz = (lon, lat) => { const l = lon * DEG, p = lat * DEG; return [Math.cos(p) * Math.sin(l), Math.sin(p), Math.cos(p) * Math.cos(l)]; };
  function proj(v) {
    const cl = Math.cos(rotL * DEG), sl = Math.sin(rotL * DEG), cp = Math.cos(rotP * DEG), sp = Math.sin(rotP * DEG);
    const x1 = v[0] * cl + v[2] * sl, z1 = -v[0] * sl + v[2] * cl;     // giro en longitud
    const y2 = v[1] * cp - z1 * sp, z2 = v[1] * sp + z1 * cp;          // inclinación
    return [cx + R * x1, cy - R * y2, z2];
  }
  function size() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    const r = cv.getBoundingClientRect(); W = r.width; H = r.height;
    cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const mobile = W < 700;
    R = mobile ? Math.min(W * 0.62, H * 0.36) : Math.min(H * 0.46, W * 0.32);
    cx = mobile ? W * 0.5 : W * 0.68; cy = mobile ? H * 0.28 : H * 0.5;
  }
  addEventListener("resize", size); size();

  land.then((topo) => {
    // Rasterizamos la tierra en un lienzo equirectangular y muestreamos una retícula de puntos
    const w = 720, h = 360, off = document.createElement("canvas"); off.width = w; off.height = h;
    const o = off.getContext("2d"), path = d3.geoPath(d3.geoEquirectangular().fitSize([w, h], { type: "Sphere" }), o);
    o.fillStyle = "#fff"; o.beginPath(); path(topojson.feature(topo, topo.objects.land)); o.fill();
    const img = o.getImageData(0, 0, w, h).data, step = 1.25;
    for (let lat = -84; lat <= 84; lat += step) {
      const k = Math.max(1, Math.round(1 / Math.cos(lat * DEG)));
      for (let lon = -180; lon < 180; lon += step * k) {
        const px = Math.floor(((lon + 180) / 360) * w), py = Math.floor(((90 - lat) / 180) * h);
        if (img[(py * w + px) * 4 + 3] > 128) dots.push(xyz(lon, lat));
      }
    }
  }).catch(() => {});

  air.then((d) => {
    planes = d.a.filter((p) => !p[7]).map((p) => ({ v: xyz(p[0], p[1]), alt: p[2] }));
    const el = document.getElementById("hs-air");
    G.countTo(el, d.n, (v) => G.fmt(v, 0));
    document.getElementById("hs-air-s").textContent = `OpenSky · ${new Date(d.time * 1000).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })}`;
  }).catch(() => { document.getElementById("hs-air-s").textContent = "OpenSky · no disponible ahora"; });

  chokes.then((cs) => {
    points = cs.map((c) => ({ v: xyz(c.lon, c.lat), n: G.chokeName(c.portname), w: c.vessel_count_total, raw: c.portname }));
    const by = Object.fromEntries(cs.map((c) => [c.portname, [c.lon, c.lat]]));
    // Rutas ilustrativas entre los grandes nodos del comercio marítimo
    [["Malacca Strait", "Bab el-Mandeb Strait"], ["Bab el-Mandeb Strait", "Suez Canal"], ["Suez Canal", "Gibraltar Strait"], ["Gibraltar Strait", "Dover Strait"],
     ["Strait of Hormuz", "Malacca Strait"], ["Malacca Strait", "Taiwan Strait"], ["Taiwan Strait", "Korea Strait"], ["Panama Canal", "Yucatan Channel"],
     ["Cape of Good Hope", "Malacca Strait"], ["Gibraltar Strait", "Panama Canal"], ["Korea Strait", "Panama Canal"], ["Cape of Good Hope", "Gibraltar Strait"]]
      .forEach(([a, b], i) => { if (!by[a] || !by[b]) return; const ip = d3.geoInterpolate(by[a], by[b]);
        routes.push({ pts: d3.range(0, 1.0001, 1 / 48).map((t) => xyz(...ip(t))), off: i * 0.13 }); });
  }).catch(() => {});

  latest.then((rows) => {
    const m = rows.find((r) => r.portname === "Malacca Strait");
    if (m) { G.countTo(document.getElementById("hs-ship"), m.n_total, (v) => G.fmt(v, 0));
      document.getElementById("hs-ship-s").textContent = `PortWatch · ${G.date(m.date)}`; }
  }).catch(() => {});
  fx.then((f) => { const p = f.pairs[0]; const el = document.getElementById("hs-fx");
    el.innerHTML = `${G.fmt(p.last, 4)} <span class="${G.dir(p.chg)}" style="font-size:.5em">${G.pct(p.chg)}</span>`;
    document.getElementById("hs-fx-s").textContent = `BCE · ${G.date(f.asOf)}`; }).catch(() => {});
  btc.then((rows) => { const b = rows.find((r) => r.symbol === "BTCUSDT"); if (!b) return;
    document.getElementById("hs-btc").innerHTML = `${G.fmt(+b.lastPrice, 0)} <span class="${G.dir(+b.priceChangePercent)}" style="font-size:.5em">${G.pct(+b.priceChangePercent)}</span>`; }).catch(() => {});
  G.wb("NY.GDP.MKTP.CD", "WLD").then((r) => {
    const v = r[0]?.value; if (!v) return; const ps = v / (365.25 * 86400), t0 = performance.now(), el = document.getElementById("hs-gdp");
    document.getElementById("hs-gdp-s").textContent = `≈ ${G.fmt(ps / 1e6, 1)} M$/s · Banco Mundial ${r[0].date}`;
    const loop = () => { el.textContent = G.fmt((ps * (performance.now() - t0)) / 1e9, 2) + " mm$"; requestAnimationFrame(loop); }; loop();
  }).catch(() => {});

  // Interacción: arrastrar para girar, pasar el ratón por un estrecho
  let lx = 0, ly = 0;
  cv.addEventListener("pointerdown", (e) => { dragging = true; lx = e.clientX; ly = e.clientY; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener("pointerup", () => (dragging = false));
  cv.addEventListener("pointermove", (e) => {
    const r = cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    if (dragging) { rotL += (e.clientX - lx) * 0.28; rotP = Math.max(-60, Math.min(60, rotP - (e.clientY - ly) * 0.2)); lx = e.clientX; ly = e.clientY; return; }
    hover = null;
    for (const p of points) { const [x, y, z] = proj(p.v); if (z > 0 && Math.hypot(x - mx, y - my) < 12) { hover = p; break; } }
  });

  let t = 0, visible = true;
  new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(cv);
  function frame() {
    requestAnimationFrame(frame);
    if (!visible) return;
    t += 1;
    if (!dragging) rotL += vel;
    ctx.clearRect(0, 0, W, H);
    // halo y esfera
    const g = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.35, R * 0.1, cx, cy, R * 1.25);
    g.addColorStop(0, "rgba(91,140,255,0.10)"); g.addColorStop(0.75, "rgba(91,140,255,0.025)"); g.addColorStop(1, "rgba(91,140,255,0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R * 1.25, 0, 7); ctx.fill();
    ctx.strokeStyle = "rgba(237,234,227,0.09)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.stroke();
    // tierra
    for (const d of dots) { const [x, y, z] = proj(d); if (z <= 0) continue;
      ctx.fillStyle = `rgba(237,234,227,${0.06 + z * 0.34})`; ctx.fillRect(x - 0.7, y - 0.7, 1.4, 1.4); }
    // rutas con pulso de luz
    ctx.lineWidth = 1;
    for (const r of routes) {
      const ph = ((t / 420 + r.off) % 1) * (r.pts.length - 1);
      for (let i = 1; i < r.pts.length; i++) {
        const a = proj(r.pts[i - 1]), b = proj(r.pts[i]); if (a[2] <= 0 || b[2] <= 0) continue;
        const near = Math.max(0, 1 - Math.abs(i - ph) / 6);
        ctx.strokeStyle = `rgba(245,184,61,${0.10 + near * 0.75})`; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      }
    }
    // aviones
    ctx.fillStyle = "rgba(169,192,255,0.85)";
    for (const p of planes) { const [x, y, z] = proj(p.v); if (z <= 0.04) continue; ctx.globalAlpha = 0.25 + z * 0.75; ctx.fillRect(x - 0.6, y - 0.6, 1.2, 1.2); }
    ctx.globalAlpha = 1;
    // estrechos marítimos (pulso)
    for (const p of points) { const [x, y, z] = proj(p.v); if (z <= 0) continue;
      const pr = (((t / 90 + p.v[0]) % 1) + 1) % 1;
      ctx.strokeStyle = `rgba(245,184,61,${(1 - pr) * 0.7 * z})`; ctx.beginPath(); ctx.arc(x, y, 3 + pr * 12, 0, 7); ctx.stroke();
      ctx.fillStyle = `rgba(245,184,61,${0.5 + z * 0.5})`; ctx.beginPath(); ctx.arc(x, y, 2.2, 0, 7); ctx.fill(); }
    if (hover) { const [x, y, z] = proj(hover.v); if (z > 0) {
      ctx.font = "500 11px 'Geist Mono', monospace"; const txt = hover.n.toUpperCase(), w = ctx.measureText(txt).width + 16;
      ctx.fillStyle = "rgba(6,7,8,.9)"; ctx.strokeStyle = "rgba(237,234,227,.2)"; ctx.fillRect(x + 10, y - 26, w, 22); ctx.strokeRect(x + 10, y - 26, w, 22);
      ctx.fillStyle = "#edeae3"; ctx.fillText(txt, x + 18, y - 11); } }
  }
  requestAnimationFrame(frame);

  /* ---------------- Scrollytelling ---------------- */
  const stage = document.getElementById("stage"), st = document.getElementById("stage-t"), ss = document.getElementById("stage-s");
  const fact = (id, items) => (document.getElementById(id).innerHTML = items.map(([l, v]) => `<div><div class="l">${l}</div><div class="v">${v}</div></div>`).join(""));
  const maxOf = (s, from) => s.filter((d) => !from || d[0] >= from).reduce((a, b) => (b[1] > a[1] ? b : a));
  const minOf = (s) => s.reduce((a, b) => (b[1] < a[1] ? b : a));
  const yoy = (s) => s.map((d, i) => (i >= 12 ? [d[0], (d[1] / s[i - 12][1] - 1) * 100] : null)).filter(Boolean);
  const monthly = (rows, name, key = "n_total") => rows.filter((r) => r.portname === name).map((r) => [new Date(Date.UTC(r.year, r.month - 1, 15)), r[key]]).sort((a, b) => a[0] - b[0]);
  const pctF = (v) => G.fmt(v, 1) + "%";

  const steps = [
    async () => { const s = await G.fred("DGS10"); const mx = maxOf(s);
      fact("f0", [["Máximo histórico", `${G.fmt(mx[1], 2)}% · ${mx[0].getUTCFullYear()}`], ["Último", `${G.fmt(s.at(-1)[1], 2)}%`]]);
      return { t: "Bono EE. UU. 10 años · rentabilidad", s: "FRED · DGS10 · diaria", o: { series: [{ name: "10 años", color: "var(--accent)", data: s, area: true, areaOpacity: .08 }], yFmt: (v) => v + "%", tipFmt: (v) => G.fmt(v, 2) + "%" } }; },
    async () => { const s = yoy(await G.fred("CPIAUCSL")); const mx = maxOf(s, new Date("2020-01-01"));
      fact("f1", [["Pico pospandemia", `${G.fmt(mx[1], 1)}% · ${G.date(mx[0], { month: "short", year: "numeric" })}`], ["Último dato", `${G.fmt(s.at(-1)[1], 1)}%`]]);
      return { t: "IPC EE. UU. · variación interanual", s: "FRED · CPIAUCSL · mensual", o: { series: [{ name: "IPC interanual", color: "var(--c4)", data: s }], zero: true, yFmt: (v) => v + "%", tipFmt: pctF } }; },
    async () => { const m = await G.pwMonthly(); const su = monthly(m, "Suez Canal"), cp = monthly(m, "Cape of Good Hope");
      const avg = (s, y) => d3.mean(s.filter((d) => d[0].getUTCFullYear() === y), (d) => d[1]);
      fact("f2", [["Suez · media 2023", G.fmt(avg(su, 2023), 0) + " buques/día"], ["Suez · último mes", G.fmt(su.at(-1)[1], 0) + " buques/día"]]);
      return { t: "Tránsitos diarios · media mensual", s: "FMI PortWatch", o: { series: [{ name: "Canal de Suez", color: "var(--c1)", data: su }, { name: "Cabo de Buena Esperanza", color: "var(--c2)", data: cp }], yFmt: (v) => G.fmt(v, 0), tipFmt: (v) => G.fmt(v, 1) + " /día", bands: [{ x0: new Date("2023-11-15"), x1: su.at(-1)[0], label: "CRISIS DEL MAR ROJO" }] } }; },
    async () => { const s = await G.fxSeries("EURCHF"); const mn = minOf(s);
      fact("f3", [["1999 · primer dato", G.fmt(s[0][1], 4)], ["Mínimo", `${G.fmt(mn[1], 4)} · ${mn[0].getUTCFullYear()}`], ["Último", G.fmt(s.at(-1)[1], 4)]]);
      return { t: "EUR/CHF · francos por euro", s: "BCE · tipo de referencia diario", o: { series: [{ name: "EUR/CHF", color: "var(--c3)", data: s }], yFmt: (v) => G.fmt(v, 2), tipFmt: (v) => G.fmt(v, 4), bands: [{ x0: new Date("2011-09-06"), x1: new Date("2015-01-15"), label: "SUELO 1,20" }] } }; },
    async () => { const s = await G.fred("DCOILBRENTEU"); const mx = maxOf(s), mn = minOf(s.filter((d) => d[0] > new Date("2000-01-01")));
      fact("f4", [["Máximo", `${G.fmt(mx[1], 0)} $ · ${mx[0].getUTCFullYear()}`], ["Mínimo desde 2000", `${G.fmt(mn[1], 0)} $ · ${mn[0].getUTCFullYear()}`], ["Último", `${G.fmt(s.at(-1)[1], 1)} $`]]);
      return { t: "Petróleo Brent · $ por barril", s: "FRED · DCOILBRENTEU · diaria", o: { series: [{ name: "Brent", color: "var(--c2)", data: s, area: true, areaOpacity: .08 }], yFmt: (v) => G.fmt(v, 0), tipFmt: (v) => G.fmt(v, 2) + " $" } }; },
  ];
  const cache = {}; let chart = null, cur = -1;
  async function show(i) {
    if (i === cur) return; cur = i;
    try {
      const d = await (cache[i] ||= steps[i]());
      if (cur !== i) return;
      st.textContent = d.t; ss.textContent = d.s;
      const o = { height: Math.min(innerHeight * 0.56, 480), bands: [], ...d.o };
      chart ? chart.set(o) : (chart = G.lineChart(stage, o));
    } catch (e) { console.error(e); st.textContent = "Datos no disponibles"; }
  }
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) {
    document.querySelectorAll(".step").forEach((s) => s.classList.toggle("act", s === e.target)); show(+e.target.dataset.step); } }),
    { rootMargin: "-45% 0px -45% 0px" });
  document.querySelectorAll(".step").forEach((s) => io.observe(s));
  show(0);
  // Precalcular el resto en segundo plano
  setTimeout(() => steps.forEach((f, i) => (cache[i] ||= f())), 2500);

  /* ---------------- Módulos: brillo que sigue al ratón ---------------- */
  document.querySelectorAll(".module").forEach((m) => m.addEventListener("pointermove", (e) => {
    const r = m.getBoundingClientRect(); m.style.setProperty("--mx", ((e.clientX - r.left) / r.width) * 100 + "%"); m.style.setProperty("--my", ((e.clientY - r.top) / r.height) * 100 + "%");
  }));
})();
