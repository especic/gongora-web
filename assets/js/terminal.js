/* ==========================================================================
   GÓNGORA — Terminal de mercados
   ========================================================================== */
(async () => {
  const $ = (s) => document.querySelector(s);
  const cat = await G.catalog();
  const meta = Object.fromEntries(cat.series.map((s) => [s.id, s]));
  const DAY = 864e5;

  /* ---------- Universo de activos ---------- */
  const WATCH = [
    ["Renta variable", ["fred:SP500", "fred:NASDAQCOM", "fred:DJIA", "fred:NIKKEI225"]],
    ["Divisas", G.FX.map((f) => "fx:" + f.s)],
    ["Materias primas", ["fred:DCOILBRENTEU", "fred:DCOILWTICO", "fred:DHHNGSP", "bn:PAXGUSDT"]],
    ["Cripto", ["bn:BTCUSDT", "bn:ETHUSDT", "bn:SOLUSDT", "bn:BNBUSDT", "bn:XRPUSDT"]],
  ];
  const label = (id) => { const [s, k] = id.split(":");
    if (s === "fred") return [k, meta[k]?.nombre || k];
    if (s === "fx") return [k.slice(0, 3) + "/" + k.slice(3), G.FX.find((f) => f.s === k).n];
    const c = G.CRYPTO.find((c) => c.s === k); return [k.replace("USDT", "/USDT"), c ? c.n : k]; };
  const dec = (id, v) => { const [s, k] = id.split(":"); if (s === "fx") return G.FX.find((f) => f.s === k).d; return Math.abs(v) >= 1000 ? 0 : Math.abs(v) >= 10 ? 2 : 4; };
  const recent = (id) => { const [s, k] = id.split(":"); return s === "bn" ? G.binanceRecent(k, 1100) : G.series(id); };
  const full = (id) => G.series(id);

  // Valor en o antes de una fecha
  const at = (s, t) => { let lo = 0, hi = s.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (s[m][0] <= t) { r = m; lo = m + 1; } else hi = m - 1; } return r >= 0 ? s[r][1] : null; };
  const ret = (s, t) => { const a = at(s, t), b = s.at(-1)[1]; return a ? (b / a - 1) * 100 : null; };

  /* ---------- Línea de comandos ---------- */
  const all = [...WATCH.flatMap(([, ids]) => ids), ...cat.series.map((s) => "fred:" + s.id)];
  const uniq = [...new Set(all)];
  $("#cmd-list").innerHTML = uniq.map((id) => `<option value="${id.split(":")[1]}">${label(id)[1]}</option>`).join("");
  const resolve = (q) => { q = q.trim().toUpperCase().replace(/[\/\s]/g, ""); if (!q) return null;
    return uniq.find((id) => id.split(":")[1] === q) || uniq.find((id) => id.split(":")[1].startsWith(q)) || uniq.find((id) => label(id)[1].toUpperCase().includes(q)) || null; };
  $("#cmd").addEventListener("submit", (e) => { e.preventDefault(); const id = resolve($("#cmd-in").value); if (id) { load(id); $("#cmd-in").value = ""; } else $("#cmd-in").classList.add("bad"); });
  $("#cmd-in").addEventListener("input", () => $("#cmd-in").classList.remove("bad"));

  /* ---------- Gráfico principal ---------- */
  let curId = null, curSeries = [], range = 365, chart = null, ov = { m50: false, m200: false };
  const sma = (s, n) => s.map((d, i) => (i >= n - 1 ? [d[0], d3.mean(s.slice(i - n + 1, i + 1), (x) => x[1])] : null)).filter(Boolean);
  async function load(id) {
    curId = id; history.replaceState(null, "", "#" + id);
    const [code, name] = label(id);
    $("#q-code").textContent = code; $("#q-name").textContent = name; $("#q-px").textContent = "…";
    document.querySelectorAll("#wl tr").forEach((tr) => tr.classList.toggle("sel", tr.dataset.id === id));
    try { curSeries = await full(id); if (curId !== id) return; render(); }
    catch (e) { $("#q-name").textContent = name + " · no disponible"; }
  }
  function render() {
    const s = curSeries; if (!s.length) return;
    const from = range ? new Date(s.at(-1)[0] - range * DAY) : s[0][0];
    const v = s.filter((d) => d[0] >= from);
    const last = s.at(-1)[1], prev = s.at(-2)[1], d = dec(curId, last), isRate = curId.startsWith("fred:") && meta[curId.slice(5)]?.unidad?.match(/%|p\.p\./);
    $("#q-px").textContent = G.fmt(last, d) + (isRate ? "%" : "");
    const ch = isRate ? (last - prev) * 100 : (last / prev - 1) * 100;
    $("#q-ch").className = "q-ch " + G.dir(ch);
    $("#q-ch").textContent = isRate ? `${G.sig(ch)}${G.fmt(Math.abs(ch), 1)} pb` : `${G.sig(last - prev)}${G.fmt(Math.abs(last - prev), d)} (${G.pct(ch)})`;
    const lr = v.slice(1).map((x, i) => Math.log(x[1] / v[i][1])).filter(isFinite);
    const per = curId.startsWith("bn:") ? 365 : 252;
    const vol = lr.length > 5 ? d3.deviation(lr) * Math.sqrt(per) * 100 : null;
    const hi = d3.max(v, (x) => x[1]), lo = d3.min(v, (x) => x[1]);
    const rr = isRate ? (last - v[0][1]) * 100 : (last / v[0][1] - 1) * 100;
    $("#q-stats").innerHTML = [["Máx. periodo", G.fmt(hi, d)], ["Mín. periodo", G.fmt(lo, d)], ["Var. periodo", isRate ? G.sig(rr) + G.fmt(Math.abs(rr), 0) + " pb" : G.pct(rr)],
      ["Volatilidad anual.", isRate || vol == null ? "—" : G.fmt(vol, 1) + "%"], ["Último dato", G.date(s.at(-1)[0])]]
      .map(([l, x]) => `<div><span>${l}</span><b>${x}</b></div>`).join("") +
      (isRate ? "" : `<div class="ovl"><button class="chip" data-o="m50" aria-pressed="${ov.m50}">MM 50</button><button class="chip" data-o="m200" aria-pressed="${ov.m200}">MM 200</button></div>`);
    document.querySelectorAll("[data-o]").forEach((b) => b.onclick = () => { ov[b.dataset.o] = !ov[b.dataset.o]; render(); });
    const series = [{ name: label(curId)[0], color: "var(--accent)", data: v, area: true, areaOpacity: .07 }];
    if (ov.m50 && !isRate) series.push({ name: "Media móvil 50", color: "var(--c2)", data: sma(s, 50).filter((x) => x[0] >= from), width: 1.2 });
    if (ov.m200 && !isRate) series.push({ name: "Media móvil 200", color: "var(--c3)", data: sma(s, 200).filter((x) => x[0] >= from), width: 1.2 });
    const o = { series, height: 400, yFmt: (y) => G.fmt(y, Math.abs(y) >= 1000 ? 0 : Math.abs(y) >= 10 ? 1 : d > 2 ? 3 : 2), tipFmt: (y) => G.fmt(y, d), endLabels: true };
    chart ? chart.set(o) : (chart = G.lineChart($("#q-chart"), o));
    const [src, k] = curId.split(":");
    $("#q-src").textContent = src === "fred" ? `Fuente: FRED · ${k} · ${meta[k]?.unidad || ""} · ${meta[k]?.freq || ""}` : src === "fx" ? "Fuente: Banco Central Europeo · tipo de referencia diario (14:15 CET)" : "Fuente: Binance · cierre diario UTC";
  }
  document.querySelectorAll("#ranges button").forEach((b) => b.addEventListener("click", () => {
    range = +b.dataset.r; document.querySelectorAll("#ranges button").forEach((x) => x.setAttribute("aria-pressed", x === b)); render(); }));

  /* ---------- Lista de seguimiento + matriz de rendimientos ---------- */
  const data = {};
  await Promise.all(WATCH.flatMap(([, ids]) => ids).map((id) => recent(id).then((s) => (data[id] = s)).catch(() => {})));
  $("#wl").innerHTML = `<thead><tr><th class="l">Activo</th><th>Último</th><th>1 día</th><th>30 s.</th></tr></thead><tbody>` +
    WATCH.map(([g, ids]) => `<tr class="grp-row"><td colspan="4" class="l">${g}</td></tr>` + ids.filter((id) => data[id]?.length > 2).map((id) => {
      const s = data[id], l = s.at(-1)[1], c = (l / s.at(-2)[1] - 1) * 100, [code, name] = label(id);
      return `<tr class="click" data-id="${id}" title="${G.esc(name)}"><td class="l"><span class="sym">${code}</span></td><td>${G.fmt(l, dec(id, l))}</td><td class="${G.dir(c)}">${G.pct(c)}</td><td>${G.spark(s.slice(-30).map((x) => x[1]), 64, 18)}</td></tr>`;
    }).join("")).join("") + "</tbody>";
  $("#wl").addEventListener("click", (e) => { const tr = e.target.closest("tr[data-id]"); if (tr) { load(tr.dataset.id); $("#main").scrollIntoView({ behavior: "smooth", block: "start" }); } });

  const now = new Date(), ytd = new Date(Date.UTC(now.getUTCFullYear() - 1, 11, 31));
  const H = [["1D", null], ["1S", 7], ["1M", 30], ["3M", 91], ["YTD", "ytd"], ["1A", 365], ["3A", 1095]];
  const rows = WATCH.flatMap(([g, ids]) => ids.filter((id) => data[id]?.length > 2).map((id) => {
    const s = data[id], last = s.at(-1)[0];
    const r = { id, g, code: label(id)[0], name: label(id)[1] };
    H.forEach(([k, d]) => { r[k] = d === null ? (s.at(-1)[1] / s.at(-2)[1] - 1) * 100 : ret(s, d === "ytd" ? ytd : new Date(last - d * DAY)); });
    return r;
  }));
  let sk = "1A", asc = false;
  const scale = Object.fromEntries(H.map(([k]) => [k, d3.quantile(rows.map((r) => Math.abs(r[k])).filter(isFinite).sort(d3.ascending), 0.9) || 1]));
  const cell = (v, k) => { if (v == null || !isFinite(v)) return `<td class="flat">—</td>`;
    const a = Math.min(Math.abs(v) / scale[k], 1) * 0.42; const c = v >= 0 ? `rgba(61,214,140,${a})` : `rgba(255,92,92,${a})`;
    return `<td style="background:${c}">${G.pct(v, 1)}</td>`; };
  function perf() {
    const srt = [...rows].sort((a, b) => ((a[sk] ?? -1e9) - (b[sk] ?? -1e9)) * (asc ? 1 : -1));
    $("#perf").innerHTML = `<thead><tr><th class="l">Activo</th><th class="l">Clase</th>${H.map(([k]) => `<th class="sortable" data-k="${k}"${k === sk ? ` aria-sort="${asc ? "ascending" : "descending"}"` : ""}>${k}</th>`).join("")}</tr></thead><tbody>` +
      srt.map((r) => `<tr class="click" data-id="${r.id}"><td class="name">${r.code}<span class="sub">${G.esc(r.name)}</span></td><td class="l muted">${r.g}</td>${H.map(([k]) => cell(r[k], k)).join("")}</tr>`).join("") + "</tbody>";
    $("#perf").querySelectorAll("th[data-k]").forEach((th) => th.onclick = () => { asc = th.dataset.k === sk ? !asc : false; sk = th.dataset.k; perf(); });
  }
  perf();
  $("#perf").addEventListener("click", (e) => { const tr = e.target.closest("tr[data-id]"); if (tr) { load(tr.dataset.id); $("#main").scrollIntoView({ behavior: "smooth" }); } });

  load(location.hash.slice(1) && uniq.includes(location.hash.slice(1)) ? location.hash.slice(1) : "fred:NASDAQCOM");

  /* ---------- KPIs ---------- */
  $("#k-open").textContent = G.MKTS.filter((m) => G.marketState(m).open).length + " / 5";
  const kpiRate = async (id, el, unit, d = 2) => { const s = await G.fred(id); const l = s.at(-1)[1], c = l - at(s, new Date(s.at(-1)[0] - 30 * DAY));
    $(el).textContent = G.fmt(l, d) + unit; $(el + "-s").innerHTML = `<span class="${G.dir(c)}">${G.sig(c)}${G.fmt(Math.abs(c), d)}</span> en 1 mes · ${G.date(s.at(-1)[0], { day: "numeric", month: "short" })}`; };
  kpiRate("T10Y2Y", "#k-curve", " pp"); kpiRate("VIXCLS", "#k-vix", "", 1); kpiRate("BAMLH0A0HYM2", "#k-hy", " pp");

  /* ---------- Curva de tipos ---------- */
  (async () => {
    const T = [["3M", "DGS3MO", 0.25], ["2A", "DGS2", 2], ["5A", "DGS5", 5], ["10A", "DGS10", 10], ["30A", "DGS30", 30]];
    const ss = await Promise.all(T.map(([, id]) => G.fred(id)));
    const end = ss[3].at(-1)[0];
    const snaps = [["Hoy", end, "var(--c1)"], ["Hace 1 año", new Date(end - 365 * DAY), "var(--c2)"], ["Hace 2 años", new Date(end - 730 * DAY), "var(--c3)"]]
      .map(([n, t, c]) => ({ n, c, pts: T.map(([k], i) => [k, at(ss[i], t)]) }));
    const el = $("#curve"), W = el.clientWidth || 360, Hh = 250, m = { t: 30, r: 40, b: 26, l: 8 };
    const x = d3.scalePoint().domain(T.map((t) => t[0])).range([m.l + 10, W - m.r - 10]);
    const y = d3.scaleLinear().domain(d3.extent(snaps.flatMap((s) => s.pts.map((p) => p[1])))).nice().range([Hh - m.b, m.t]);
    el.innerHTML = `<div class="legend" style="margin-bottom:8px">${snaps.map((s) => `<span><i style="background:${s.c}"></i>${s.n}</span>`).join("")}</div>
      <svg viewBox="0 0 ${W} ${Hh}" class="chart" style="width:100%">
      ${y.ticks(5).map((t) => `<line x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}" stroke="var(--line)"/><text x="${W - m.r + 8}" y="${y(t) + 3}" class="ax">${G.fmt(t, 1)}%</text>`).join("")}
      ${T.map(([k]) => `<text x="${x(k)}" y="${Hh - 6}" text-anchor="middle" class="ax">${k}</text>`).join("")}
      ${snaps.slice().reverse().map((s) => `<path d="${d3.line().x((p) => x(p[0])).y((p) => y(p[1]))(s.pts)}" fill="none" style="stroke:${s.c}" stroke-width="${s.n === "Hoy" ? 2 : 1.3}"/>
        ${s.pts.map((p) => `<circle cx="${x(p[0])}" cy="${y(p[1])}" r="${s.n === "Hoy" ? 3.5 : 2.5}" style="fill:${s.c}" stroke="var(--bg)" stroke-width="1.5"><title>${s.n} · ${p[0]}: ${G.fmt(p[1], 2)}%</title></circle>`).join("")}`).join("")}
      ${snaps[0].pts.map((p) => `<text x="${x(p[0])}" y="${y(p[1]) - 10}" text-anchor="middle" class="ax hi">${G.fmt(p[1], 2)}</text>`).join("")}
      </svg>`;
    const inv = snaps[0].pts[3][1] - snaps[0].pts[1][1];
    $("#curve-f").textContent = `A ${G.date(end)}: 10 años − 2 años = ${G.sig(inv)}${G.fmt(Math.abs(inv) * 100, 0)} pb (${inv < 0 ? "curva invertida" : "pendiente positiva"}).`;
  })().catch(() => ($("#curve").innerHTML = '<div class="loading">No disponible</div>'));

  /* ---------- Cruces de divisas ---------- */
  (async () => {
    const j = await G.fxRaw(G.iso(Date.now() - 60 * DAY)); const ds = Object.keys(j.rates).sort();
    const r1 = { USD: 1, ...j.rates[ds.at(-1)] }, r0 = { USD: 1, ...j.rates[ds.at(-2)] };
    const C = ["USD", "EUR", "JPY", "GBP", "CHF", "CNY", "AUD", "CAD"];
    $("#fx-asof").textContent = "BCE · " + G.date(ds.at(-1));
    const v = (a, b) => ((r1[b] / r1[a]) / (r0[b] / r0[a]) - 1) * 100;
    const mx = d3.max(C.flatMap((a) => C.map((b) => (a === b ? 0 : Math.abs(v(a, b)))))) || 1;
    $("#fxm").innerHTML = `<div class="tbl-wrap"><table class="data fxm"><thead><tr><th class="l"></th>${C.map((c) => `<th>${c}</th>`).join("")}</tr></thead><tbody>${C.map((a) => `<tr><td class="l sym">${a}</td>${C.map((b) => {
      if (a === b) return `<td class="flat">·</td>`; const x = v(a, b), al = Math.min(Math.abs(x) / mx, 1) * 0.45;
      return `<td style="background:${x >= 0 ? `rgba(61,214,140,${al})` : `rgba(255,92,92,${al})`}" title="${a} frente a ${b}: ${G.pct(x)}">${G.fmt(x, 2)}</td>`; }).join("")}</tr>`).join("")}</tbody></table></div>`;
  })().catch(() => ($("#fxm").innerHTML = '<div class="loading">No disponible</div>'));

  /* ---------- Bonos soberanos ---------- */
  (async () => {
    const B = [["Alemania", "IRLTLT01DEM156N"], ["España", "IRLTLT01ESM156N"], ["Italia", "IRLTLT01ITM156N"], ["Suiza", "IRLTLT01CHM156N"], ["Reino Unido", "IRLTLT01GBM156N"], ["Japón", "IRLTLT01JPM156N"], ["EE. UU.", "DGS10"]];
    const ss = await Promise.all(B.map(([, id]) => G.fred(id)));
    const bund = ss[0].at(-1)[1];
    $("#sov").innerHTML = `<thead><tr><th class="l">País</th><th>Rentab.</th><th>Dif. Bund</th><th>12 meses</th><th>Dato</th></tr></thead><tbody>${B.map(([n], i) => {
      const s = ss[i], l = s.at(-1)[1], y = at(s, new Date(s.at(-1)[0] - 365 * DAY)), c = (l - y) * 100;
      return `<tr><td class="name">${n}</td><td>${G.fmt(l, 2)}%</td><td>${i ? G.sig(l - bund) + G.fmt(Math.abs(l - bund) * 100, 0) : "—"}</td><td class="${G.dir(c)}">${G.sig(c)}${G.fmt(Math.abs(c), 0)} pb</td><td class="muted">${G.date(s.at(-1)[0], { month: "short", year: "2-digit" })}</td></tr>`; }).join("")}</tbody>`;
  })().catch(() => ($("#sov").innerHTML = '<tbody><tr><td class="loading">No disponible</td></tr></tbody>'));

  /* ---------- Termómetro de riesgo ---------- */
  (async () => {
    const [vix, hy, ig] = await Promise.all(["VIXCLS", "BAMLH0A0HYM2", "BAMLC0A0CM"].map(G.fred));
    const from = new Date(vix.at(-1)[0] - 3 * 365 * DAY), f = (s) => s.filter((d) => d[0] >= from);
    const el = $("#risk"); el.innerHTML = `<div class="risk-grid"><div><div class="mini-t">VIX · puntos</div><div id="r-vix"></div></div><div><div class="mini-t">Diferenciales de crédito · p.p.</div><div id="r-cr"></div></div></div>`;
    G.lineChart($("#r-vix"), { series: [{ name: "VIX", color: "var(--c4)", data: f(vix) }], height: 220, yFmt: (v) => G.fmt(v, 0), tipFmt: (v) => G.fmt(v, 2) });
    G.lineChart($("#r-cr"), { series: [{ name: "High yield", color: "var(--c1)", data: f(hy) }, { name: "Grado de inversión", color: "var(--c5)", data: f(ig) }], height: 220, yFmt: (v) => G.fmt(v, 1), tipFmt: (v) => G.fmt(v, 2) + " pp" });
  })().catch(() => ($("#risk").innerHTML = '<div class="loading">No disponible</div>'));

  /* ---------- Sesiones ---------- */
  const WD = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 0 };
  function next(m) {
    const p = new Intl.DateTimeFormat("en-GB", { timeZone: m.tz, hour: "2-digit", minute: "2-digit", weekday: "short", hour12: false }).formatToParts(new Date());
    const g = (t) => p.find((x) => x.type === t).value; let wd = WD[g("weekday")], mins = (+g("hour") % 24) * 60 + +g("minute");
    for (let add = 0; add < 8 * 1440; add += 1) {
      const t = mins + add, d = (wd + Math.floor(t / 1440)) % 7, mm = t % 1440, open = d >= 1 && d <= 5 && m.s.some(([a, b]) => mm >= a && mm < b);
      if (add === 0) var was = open; else if (open !== was) return { open: was, mins: add };
    }
    return { open: false, mins: 0 };
  }
  const fmtM = (x) => x >= 1440 ? `${Math.floor(x / 1440)} d ${Math.floor((x % 1440) / 60)} h` : `${Math.floor(x / 60)} h ${String(x % 60).padStart(2, "0")} min`;
  function sessions() {
    $("#sessions").innerHTML = `<table class="data"><thead><tr><th class="l">Plaza</th><th class="l">Bolsa</th><th>Hora local</th><th>Estado</th><th>Próximo cambio</th></tr></thead><tbody>${G.MKTS.map((m) => {
      const s = G.marketState(m), n = next(m);
      return `<tr><td class="name">${m.c}</td><td class="l muted">${m.x}</td><td>${s.hm}</td><td><span class="chip ${s.open ? "live" : ""}">${s.open ? "Abierta" : "Cerrada"}</span></td><td class="muted">${s.open ? "cierra en " : "abre en "}${fmtM(n.mins)}</td></tr>`; }).join("")}</tbody></table>`;
  }
  sessions(); setInterval(sessions, 30000);
})();
