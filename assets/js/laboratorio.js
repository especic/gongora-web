/* ==========================================================================
   GÓNGORA — Laboratorio de backtesting
   Motor: señales al cierre del día t, ejecución al cierre de t+1 (sin sesgo de
   anticipación). Costes por cada cambio de posición. Métricas anualizadas con la
   frecuencia real de la serie.
   ========================================================================== */
(async () => {
  const $ = (s) => document.querySelector(s);

  /* ---------------- Catálogo de indicadores ---------------- */
  const IND = {
    PRICE: { n: "Precio de cierre" }, SMA: { n: "Media móvil simple", p: 50 }, EMA: { n: "Media móvil exponencial", p: 20 },
    RSI: { n: "RSI", p: 14 }, ROC: { n: "Momentum % (ROC)", p: 126 }, BBU: { n: "Banda de Bollinger superior", p: 20 },
    BBL: { n: "Banda de Bollinger inferior", p: 20 }, MAX: { n: "Máximo de N días previos", p: 55 }, MIN: { n: "Mínimo de N días previos", p: 20 },
    MACD: { n: "MACD (12, 26)" }, MACDS: { n: "Señal del MACD (9)" }, VOL: { n: "Volatilidad anualizada %", p: 20 }, VAL: { n: "Valor fijo" },
  };
  const OPS = { gt: "es mayor que", lt: "es menor que", xa: "cruza por encima de", xb: "cruza por debajo de" };
  const R = (ak, ap, op, bk, bp) => ({ a: { k: ak, p: ap }, op, b: bk === "VAL" ? { k: "VAL", v: bp } : { k: bk, p: bp } });
  const PRESETS = [
    { n: "Tendencia · cruce de medias 50/200", e: [R("SMA", 50, "gt", "SMA", 200)], x: [R("SMA", 50, "lt", "SMA", 200)] },
    { n: "Tendencia · precio sobre la media de 200", e: [R("PRICE", 0, "gt", "SMA", 200)], x: [R("PRICE", 0, "lt", "SMA", 200)] },
    { n: "Reversión · RSI sobrevendido", e: [R("RSI", 14, "lt", "VAL", 30)], x: [R("RSI", 14, "gt", "VAL", 55)] },
    { n: "Ruptura · canal de Donchian 55/20", e: [R("PRICE", 0, "gt", "MAX", 55)], x: [R("PRICE", 0, "lt", "MIN", 20)] },
    { n: "Momentum · rentabilidad de 12 meses", e: [R("ROC", 252, "gt", "VAL", 0)], x: [R("ROC", 252, "lt", "VAL", 0)] },
    { n: "Reversión · bandas de Bollinger", e: [R("PRICE", 0, "lt", "BBL", 20)], x: [R("PRICE", 0, "gt", "SMA", 20)] },
    { n: "Impulso · cruce del MACD", e: [R("MACD", 0, "xa", "MACDS", 0)], x: [R("MACD", 0, "xb", "MACDS", 0)] },
    { n: "Filtro de volatilidad · tendencia en calma", e: [R("PRICE", 0, "gt", "SMA", 100), R("VOL", 20, "lt", "VAL", 25)], x: [R("PRICE", 0, "lt", "SMA", 100), R("VOL", 20, "gt", "VAL", 35)] },
  ];
  $("#preset").innerHTML = `<option value="">— Estrategia personalizada —</option>` + PRESETS.map((p, i) => `<option value="${i}">${p.n}</option>`).join("");

  /* ---------------- Activos ---------------- */
  const assets = await G.assets();
  $("#k-assets").textContent = assets.length;
  const oldest = assets.slice().sort((a, b) => (a.from < b.from ? -1 : 1))[0];
  if (oldest) { $("#k-hist").textContent = oldest.from.slice(0, 4); $("#k-hist-s").textContent = oldest.n.split(" · ")[0]; }
  const groups = [...new Set(assets.map((a) => a.g))];
  $("#asset").innerHTML = groups.map((g) => `<optgroup label="${g}">${assets.filter((a) => a.g === g).map((a) => `<option value="${a.id}">${G.esc(a.n)}</option>`).join("")}</optgroup>`).join("");
  const h = decodeURIComponent(location.hash.slice(1));
  $("#asset").value = assets.some((a) => a.id === h) ? h : "fred:NASDAQCOM";
  $("#to").value = G.iso(Date.now());

  /* ---------------- Editor de reglas ---------------- */
  const indOpts = (sel, val) => Object.entries(IND).filter(([k]) => val || k !== "VAL").map(([k, v]) => `<option value="${k}"${k === sel ? " selected" : ""}>${v.n}</option>`).join("");
  function ruleRow(r) {
    const d = document.createElement("div"); d.className = "rule";
    d.innerHTML = `<div class="rl"><select class="select ra">${indOpts(r.a.k)}</select><input class="input rap" type="number" min="1" value="${r.a.p ?? IND[r.a.k].p ?? ""}"></div>
      <select class="select rop">${Object.entries(OPS).map(([k, v]) => `<option value="${k}"${k === r.op ? " selected" : ""}>${v}</option>`).join("")}</select>
      <div class="rl"><select class="select rb">${indOpts(r.b.k, true)}</select><input class="input rbp" type="number" step="any" value="${r.b.k === "VAL" ? r.b.v : r.b.p ?? IND[r.b.k].p ?? ""}"></div>
      <button class="btn ghost sm rx" aria-label="Quitar condición">✕</button>`;
    const sync = () => { d.querySelector(".rap").hidden = IND[d.querySelector(".ra").value].p == null;
      const bk = d.querySelector(".rb").value; d.querySelector(".rbp").hidden = bk !== "VAL" && IND[bk].p == null; d.querySelector(".rbp").placeholder = bk === "VAL" ? "valor" : "días"; };
    d.querySelector(".ra").onchange = (e) => { d.querySelector(".rap").value = IND[e.target.value].p ?? ""; sync(); custom(); };
    d.querySelector(".rb").onchange = (e) => { d.querySelector(".rbp").value = e.target.value === "VAL" ? 0 : IND[e.target.value].p ?? ""; sync(); custom(); };
    d.querySelectorAll("input,.rop").forEach((x) => x.addEventListener("change", custom));
    d.querySelector(".rx").onclick = () => { d.remove(); custom(); };
    sync(); return d;
  }
  const custom = () => ($("#preset").value = "");
  function setRules(e, x) { $("#entry").innerHTML = ""; $("#exit").innerHTML = ""; e.forEach((r) => $("#entry").appendChild(ruleRow(r))); x.forEach((r) => $("#exit").appendChild(ruleRow(r))); }
  const readRules = (id) => [...document.querySelectorAll(`#${id} .rule`)].map((d) => { const bk = d.querySelector(".rb").value;
    return { a: { k: d.querySelector(".ra").value, p: +d.querySelector(".rap").value || 0 }, op: d.querySelector(".rop").value,
      b: bk === "VAL" ? { k: "VAL", v: +d.querySelector(".rbp").value || 0 } : { k: bk, p: +d.querySelector(".rbp").value || 0 } }; });
  document.querySelectorAll("[data-add]").forEach((b) => b.onclick = () => { $("#" + b.dataset.add).appendChild(ruleRow(R("PRICE", 0, "gt", "SMA", 50))); custom(); });
  $("#preset").onchange = (e) => { const p = PRESETS[e.target.value]; if (p) setRules(p.e, p.x); };
  $("#oos").oninput = (e) => ($("#oos-v").textContent = e.target.value);
  $("#preset").value = "0"; setRules(PRESETS[0].e, PRESETS[0].x);

  /* ---------------- Indicadores ---------------- */
  function indicators(c, ppy) {
    const n = c.length, memo = {};
    const sma = (p) => { const o = new Float64Array(n).fill(NaN); let s = 0; for (let i = 0; i < n; i++) { s += c[i]; if (i >= p) s -= c[i - p]; if (i >= p - 1) o[i] = s / p; } return o; };
    const ema = (src, p) => { const o = new Float64Array(n).fill(NaN), a = 2 / (p + 1); let e = NaN, k = 0;
      for (let i = 0; i < n; i++) { const v = src[i]; if (!isFinite(v)) continue; e = isFinite(e) ? a * v + (1 - a) * e : v; if (++k >= p) o[i] = e; } return o; };
    const std = (p) => { const o = new Float64Array(n).fill(NaN), m = sma(p); for (let i = p - 1; i < n; i++) { let s = 0; for (let j = i - p + 1; j <= i; j++) s += (c[j] - m[i]) ** 2; o[i] = Math.sqrt(s / p); } return o; };
    const get = (k, p) => {
      const key = k + ":" + p; if (memo[key]) return memo[key];
      let o;
      if (k === "PRICE") o = c;
      else if (k === "SMA") o = sma(p);
      else if (k === "EMA") o = ema(c, p);
      else if (k === "RSI") { o = new Float64Array(n).fill(NaN); let g = 0, l = 0;
        for (let i = 1; i < n; i++) { const d = c[i] - c[i - 1], up = Math.max(d, 0), dn = Math.max(-d, 0);
          if (i <= p) { g += up / p; l += dn / p; if (i === p) o[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); }
          else { g = (g * (p - 1) + up) / p; l = (l * (p - 1) + dn) / p; o[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); } } }
      else if (k === "ROC") { o = new Float64Array(n).fill(NaN); for (let i = p; i < n; i++) o[i] = (c[i] / c[i - p] - 1) * 100; }
      else if (k === "BBU" || k === "BBL") { const m = sma(p), s = std(p), sg = k === "BBU" ? 2 : -2; o = m.map((v, i) => v + sg * s[i]); }
      else if (k === "MAX" || k === "MIN") { o = new Float64Array(n).fill(NaN); const f = k === "MAX" ? Math.max : Math.min;
        for (let i = p; i < n; i++) { let v = c[i - p]; for (let j = i - p + 1; j < i; j++) v = f(v, c[j]); o[i] = v; } }
      else if (k === "MACD") { const a = ema(c, 12), b = ema(c, 26); o = a.map((v, i) => v - b[i]); }
      else if (k === "MACDS") o = ema(get("MACD", 0), 9);
      else if (k === "VOL") { o = new Float64Array(n).fill(NaN); const lr = c.map((v, i) => (i ? Math.log(v / c[i - 1]) : NaN));
        for (let i = p; i < n; i++) { let m = 0; for (let j = i - p + 1; j <= i; j++) m += lr[j]; m /= p; let s = 0; for (let j = i - p + 1; j <= i; j++) s += (lr[j] - m) ** 2; o[i] = Math.sqrt(s / (p - 1)) * Math.sqrt(ppy) * 100; } }
      return (memo[key] = o);
    };
    return (side) => (side.k === "VAL" ? { length: n, v: side.v, at: () => side.v } : { at: ((a) => (i) => a[i])(get(side.k, Math.max(1, Math.round(side.p || 1)))) });
  }
  const test = (rule, I, i) => {
    const A = I(rule.a), B = I(rule.b), a = A.at(i), b = B.at(i);
    if (!isFinite(a) || !isFinite(b)) return false;
    if (rule.op === "gt") return a > b; if (rule.op === "lt") return a < b;
    const a0 = A.at(i - 1), b0 = B.at(i - 1); if (!isFinite(a0) || !isFinite(b0)) return false;
    return rule.op === "xa" ? a > b && a0 <= b0 : a < b && a0 >= b0;
  };

  /* ---------------- Simulación ---------------- */
  function simulate(t, c, cfg) {
    const n = c.length, years = (t[n - 1] - t[0]) / (365.25 * 864e5), ppy = (n - 1) / years;
    const I = indicators(c, ppy), fee = cfg.fee / 1e4, sl = cfg.sl / 100, tp = cfg.tp / 100;
    const ret = new Float64Array(n), held = new Int8Array(n), trades = [];
    // open.g acumula el rendimiento diario de la posición: así el resultado de cada operación
    // coincide exactamente con la curva de capital también en los cortos (rebalanceo diario).
    let pos = 0, pending = null, reason = "", open = null, armL = true, armS = true;
    for (let i = 0; i < n; i++) {
      if (i > 0) { ret[i] = pos * (c[i] / c[i - 1] - 1); if (open) open.g *= 1 + ret[i]; }
      if (pending !== null && pending !== pos) {             // ejecución al cierre de hoy
        ret[i] -= Math.abs(pending - pos) * fee;
        if (open) { trades.push({ ...open, xt: t[i], xpx: c[i], r: open.g - 1 - 2 * fee, days: Math.round((t[i] - open.t) / 864e5), why: reason }); open = null; }
        if (pending !== 0) open = { d: pending, t: t[i], px: c[i], g: 1 };
        pos = pending;
      }
      pending = null; held[i] = pos;
      const eOK = cfg.entry.length > 0 && cfg.entry.every((r) => test(r, I, i));
      const xOK = cfg.exit.some((r) => test(r, I, i));
      if (!eOK) armL = true;                                 // tras un stop, espera a que la señal se reinicie
      if (!xOK) armS = true;
      let next = pos, why = "Señal";
      if (open) { const r = open.g - 1;
        if (sl > 0 && r <= -sl) { next = 0; why = "Stop loss"; }
        else if (tp > 0 && r >= tp) { next = 0; why = "Take profit"; }
        if (next === 0) open.d > 0 ? (armL = false) : (armS = false); }
      if (next === pos) {
        if (pos === 1 && xOK) next = cfg.side === "ls" ? -1 : 0;
        else if (pos === -1 && eOK) next = 1;
        else if (pos === 0 && eOK && armL) next = 1;
        else if (pos === 0 && cfg.side === "ls" && xOK && armS) next = -1;
      }
      if (next !== pos && i < n - 1) { pending = next; reason = why; }
    }
    if (open) trades.push({ ...open, xt: t[n - 1], xpx: c[n - 1], r: open.g - 1 - fee, days: Math.round((t[n - 1] - open.t) / 864e5), why: "Abierta", live: true });
    const bh = new Float64Array(n); for (let i = 1; i < n; i++) bh[i] = c[i] / c[i - 1] - 1; bh[1] -= fee;
    return { ret, bh, held, trades, ppy, I };
  }
  function metrics(r, t, a, b, ppy) {
    let eq = 1, pk = 1, mdd = 0, s = 0, s2 = 0, dn = 0, k = 0;
    for (let i = a + 1; i <= b; i++) { eq *= 1 + r[i]; pk = Math.max(pk, eq); mdd = Math.min(mdd, eq / pk - 1); s += r[i]; s2 += r[i] * r[i]; dn += Math.min(r[i], 0) ** 2; k++; }
    const yrs = (t[b] - t[a]) / (365.25 * 864e5), mean = s / k, sd = Math.sqrt(Math.max(s2 / k - mean * mean, 0)) * Math.sqrt(k / (k - 1 || 1));
    const cagr = eq ** (1 / yrs) - 1, vol = sd * Math.sqrt(ppy);
    return { total: eq - 1, cagr, vol, sharpe: vol ? (mean * ppy) / vol : NaN, sortino: dn ? (mean * ppy) / (Math.sqrt(dn / k) * Math.sqrt(ppy)) : NaN, mdd, calmar: mdd ? cagr / -mdd : NaN, yrs };
  }
  function tradeStats(tr) {
    const w = tr.filter((x) => x.r > 0), l = tr.filter((x) => x.r <= 0), gw = d3.sum(w, (x) => x.r), gl = -d3.sum(l, (x) => x.r);
    return { n: tr.length, win: tr.length ? w.length / tr.length : NaN, pf: gl ? gw / gl : w.length ? Infinity : NaN, aw: d3.mean(w, (x) => x.r), al: d3.mean(l, (x) => x.r),
      best: d3.max(tr, (x) => x.r), worst: d3.min(tr, (x) => x.r), days: d3.mean(tr, (x) => x.days) };
  }

  /* ---------------- Ejecución y resultados ---------------- */
  let eqC, ddC, pxC, logScale = false, last = null;
  const P = (v, d = 1) => (v == null || !isFinite(v) ? "—" : G.pct(v * 100, d));
  const U = (v, d = 1) => (v == null || !isFinite(v) ? "—" : G.fmt(v * 100, d) + "%");   // proporciones sin signo
  const N = (v, d = 2) => (v == null || !isFinite(v) ? (v === Infinity ? "∞" : "—") : G.fmt(v, d));
  async function run() {
    const btn = $("#run"); btn.disabled = true; btn.innerHTML = "Calculando…"; $(".results").classList.add("busy");
    try {
      const id = $("#asset").value, raw = await G.series(id);
      const from = new Date($("#from").value || "1900-01-01"), to = new Date(($("#to").value || "2100-01-01") + "T23:59:59Z");
      const s = raw.filter((d) => d[0] >= from && d[0] <= to && isFinite(d[1]) && d[1] > 0);
      if (s.length < 260) throw new Error("Hace falta al menos un año de datos en el periodo elegido.");
      const t = s.map((d) => d[0]), c = Float64Array.from(s, (d) => d[1]);
      const cfg = { entry: readRules("entry"), exit: readRules("exit"), side: $("#side").value, sl: +$("#sl").value || 0, tp: +$("#tp").value || 0, fee: +$("#fee").value || 0, cap: +$("#cap").value || 10000, oos: +$("#oos").value };
      if (!cfg.entry.length) throw new Error("Añade al menos una condición de entrada.");
      const sim = simulate(t, c, cfg), n = c.length, split = cfg.oos ? Math.floor((n - 1) * (1 - cfg.oos / 100)) : n - 1;
      const m = metrics(sim.ret, t, 0, n - 1, sim.ppy), b = metrics(sim.bh, t, 0, n - 1, sim.ppy), ts = tradeStats(sim.trades.filter((x) => !x.live));
      const mi = cfg.oos ? metrics(sim.ret, t, 0, split, sim.ppy) : null, mo = cfg.oos ? metrics(sim.ret, t, split, n - 1, sim.ppy) : null;
      const exp = d3.mean(sim.held, (h) => (h !== 0 ? 1 : 0));
      last = { id, t, c, sim, m, b, ts, cfg, split };
      const name = assets.find((a) => a.id === id)?.n || id;
      $("#r-title").textContent = name; $("#r-sub").textContent = `${G.date(t[0])} – ${G.date(t[n - 1])} · ${G.fmt(n, 0)} sesiones · ${G.fmt(m.yrs, 1)} años`;

      const tile = (l, v, cmp, good) => `<div class="rk"><div class="l">${l}</div><div class="v ${good == null ? "" : good ? "up" : "down"}">${v}</div><div class="s">${cmp}</div></div>`;
      $("#r-kpis").innerHTML = [
        tile("Rentabilidad total", P(m.total, 0), "C&M " + P(b.total, 0), m.total >= b.total),
        tile("Rentab. anual (CAGR)", P(m.cagr), "C&M " + P(b.cagr), m.cagr >= b.cagr),
        tile("Ratio de Sharpe", N(m.sharpe), "C&M " + N(b.sharpe), m.sharpe >= b.sharpe),
        tile("Máx. drawdown", P(m.mdd), "C&M " + P(b.mdd), m.mdd >= b.mdd),
        tile("% de acierto", U(ts.win, 0), `${ts.n} operaciones cerradas`, null),
        tile("Profit factor", N(ts.pf), "ganancias / pérdidas", ts.pf > 1),
        tile("Ganancia media", P(ts.aw), "pérdida media " + P(ts.al), null),
        tile("Exposición", U(exp, 0), "del tiempo invertido", null),
      ].join("");

      // Curvas
      $("#eq-t").textContent = `Evolución de ${G.fmt(cfg.cap, 0)} invertidos`;
      const eqS = [], bhS = [], ddS = []; let e = cfg.cap, eb = cfg.cap, pk = cfg.cap;
      for (let i = 0; i < n; i++) { e *= 1 + sim.ret[i]; eb *= 1 + sim.bh[i]; pk = Math.max(pk, e); eqS.push([t[i], e]); bhS.push([t[i], eb]); ddS.push([t[i], (e / pk - 1) * 100]); }
      const bands = cfg.oos ? [{ x0: t[split], x1: t[n - 1], label: "FUERA DE MUESTRA" }] : [];
      const eo = { height: 340, log: logScale, bands, series: [{ name: "Estrategia", color: "var(--c1)", data: eqS, width: 1.8 }, { name: "Comprar y mantener", color: "var(--ink-3)", data: bhS, width: 1.2 }], yFmt: (v) => G.big(v, 0), tipFmt: (v) => G.fmt(v, 0) };
      eqC ? eqC.set(eo) : (eqC = G.lineChart($("#eq"), eo));
      const dO = { height: 170, series: [{ name: "Drawdown", color: "var(--down)", data: ddS, area: true, areaOpacity: .18, width: 1 }], yFmt: (v) => G.fmt(v, 0) + "%", tipFmt: (v) => G.fmt(v, 1) + "%", bands, endLabels: false };
      ddC ? ddC.set(dO) : (ddC = G.lineChart($("#dd"), dO));
      const tr = sim.trades.slice(-300), marks = tr.flatMap((x) => [{ t: x.t, v: x.px, up: x.d > 0 }, ...(x.live ? [] : [{ t: x.xt, v: x.xpx, up: x.d < 0, c: "var(--warn)" }])]);
      const pO = { height: 280, log: true, series: [{ name: "Precio", color: "var(--ink-2)", data: s, width: 1.1 }], marks, yFmt: (v) => G.auto(v), tipFmt: (v) => G.auto(v), endLabels: false };
      pxC ? pxC.set(pO) : (pxC = G.lineChart($("#px"), pO));

      // Comparativa
      const rows = [["Rentabilidad total", "total", P], ["Rentabilidad anual (CAGR)", "cagr", P], ["Volatilidad anual", "vol", U], ["Ratio de Sharpe", "sharpe", N], ["Ratio de Sortino", "sortino", N], ["Máximo drawdown", "mdd", P], ["Ratio de Calmar", "calmar", N]];
      $("#cmp").innerHTML = `<thead><tr><th class="l">Métrica</th><th>Estrategia</th><th>Comprar y mantener</th>${cfg.oos ? "<th>Dentro de muestra</th><th>Fuera de muestra</th>" : ""}</tr></thead><tbody>` +
        rows.map(([l, k, f]) => `<tr><td class="name">${l}</td><td>${f(m[k])}</td><td class="muted">${f(b[k])}</td>${cfg.oos ? `<td>${f(mi[k])}</td><td>${f(mo[k])}</td>` : ""}</tr>`).join("") +
        `<tr class="grp-row"><td colspan="${cfg.oos ? 5 : 3}" class="l">Operaciones · cerradas, por fecha de entrada</td></tr>` +
        (() => {
          const closed = sim.trades.filter((x) => !x.live), cut = t[split];
          const seg = (a, b, f) => ({ ...tradeStats(closed.filter(f)), exp: d3.mean(sim.held.subarray(a, b + 1), (h) => (h !== 0 ? 1 : 0)) });
          const S = [{ ...ts, exp }, ...(cfg.oos ? [seg(0, split, (x) => x.t <= cut), seg(split + 1, n - 1, (x) => x.t > cut)] : [])];
          return [["Nº de operaciones", (s) => G.fmt(s.n, 0)], ["% de acierto", (s) => U(s.win, 1)], ["Profit factor", (s) => N(s.pf)], ["Ganancia media", (s) => P(s.aw, 2)], ["Pérdida media", (s) => P(s.al, 2)],
            ["Ratio ganancia/pérdida", (s) => N(s.aw / -s.al)], ["Mejor operación", (s) => P(s.best, 1)], ["Peor operación", (s) => P(s.worst, 1)], ["Duración media", (s) => (isFinite(s.days) ? G.fmt(s.days, 0) + " días" : "—")], ["Exposición al mercado", (s) => U(s.exp, 1)]]
            .map(([l, f]) => `<tr><td class="name">${l}</td><td>${f(S[0])}</td><td class="muted">${l === "Exposición al mercado" ? "100,0%" : "—"}</td>${cfg.oos ? `<td>${f(S[1])}</td><td>${f(S[2])}</td>` : ""}</tr>`).join("");
        })() + "</tbody>";

      // Rentabilidad mensual
      const mm = d3.rollup(d3.range(1, n), (ix) => ix.reduce((a, i) => a * (1 + sim.ret[i]), 1) - 1, (i) => t[i].getUTCFullYear(), (i) => t[i].getUTCMonth());
      const yrsL = [...mm.keys()].sort((a, b) => b - a), MES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
      const hc = (v, k = 0.08) => (v == null ? "" : `background:${v >= 0 ? `rgba(61,214,140,${Math.min(Math.abs(v) / k, 1) * 0.45})` : `rgba(255,92,92,${Math.min(Math.abs(v) / k, 1) * 0.45})`}`);
      $("#mret").innerHTML = `<thead><tr><th class="l">Año</th>${MES.map((x) => `<th>${x}</th>`).join("")}<th>Año</th></tr></thead><tbody>${yrsL.map((y) => { const row = mm.get(y), yr = [...row.values()].reduce((a, v) => a * (1 + v), 1) - 1;
        return `<tr><td class="l sym">${y}</td>${MES.map((_, k) => { const v = row.get(k); return v === 0 ? `<td class="muted" title="Sin posición">·</td>` : `<td style="${hc(v)}">${v == null ? "" : G.fmt(v * 100, 1)}</td>`; }).join("")}<td style="${hc(yr, 0.3)}"><b>${G.fmt(yr * 100, 1)}</b></td></tr>`; }).join("")}</tbody>`;

      // Operaciones
      $("#tr-n").textContent = `${sim.trades.length} operaciones`;
      $("#trades").innerHTML = `<thead><tr><th class="l">#</th><th class="l">Tipo</th><th class="l">Entrada</th><th>Precio</th><th class="l">Salida</th><th>Precio</th><th>Días</th><th>Resultado</th><th class="l">Motivo</th></tr></thead><tbody>` +
        sim.trades.slice().reverse().map((x, i) => `<tr><td class="l muted">${sim.trades.length - i}</td><td class="l"><span class="chip">${x.d > 0 ? "Largo" : "Corto"}</span></td><td class="l">${G.date(x.t)}</td><td>${G.auto(x.px)}</td><td class="l">${x.live ? "—" : G.date(x.xt)}</td><td>${G.auto(x.xpx)}</td><td>${x.days}</td><td class="${G.dir(x.r)}">${G.pct(x.r * 100, 2)}</td><td class="l muted">${x.why}</td></tr>`).join("") + "</tbody>";
      code(cfg, name);
      try { localStorage.setItem("gongora.lab.last", JSON.stringify({ id, ...cfg, from: $("#from").value, to: $("#to").value })); } catch {}
    } catch (e) {
      console.error(e); $("#r-kpis").innerHTML = `<div class="loading" style="grid-column:1/-1">${G.esc(e.message || "No se pudieron cargar los datos.")}</div>`;
    } finally { btn.disabled = false; btn.innerHTML = 'Ejecutar backtest <span class="arr">→</span>'; $(".results").classList.remove("busy"); }
  }
  $("#run").onclick = run;
  document.querySelectorAll("#eq-scale button").forEach((b) => b.onclick = () => { logScale = b.dataset.l === "1"; document.querySelectorAll("#eq-scale button").forEach((x) => x.setAttribute("aria-pressed", x === b)); eqC?.set({ log: logScale }); });
  $("#asset").onchange = () => { const a = assets.find((x) => x.id === $("#asset").value); if (a && a.from > $("#from").value) $("#from").value = a.from.length === 4 ? a.from + "-01-01" : a.from; };

  /* ---------------- CSV ---------------- */
  $("#csv").onclick = () => {
    if (!last) return;
    const rows = [["n", "tipo", "fecha_entrada", "precio_entrada", "fecha_salida", "precio_salida", "dias", "resultado_pct", "motivo"],
      ...last.sim.trades.map((x, i) => [i + 1, x.d > 0 ? "largo" : "corto", G.iso(x.t), x.px, x.live ? "" : G.iso(x.xt), x.xpx, x.days, (x.r * 100).toFixed(3), x.why])];
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([rows.map((r) => r.join(",")).join("\n")], { type: "text/csv" }));
    a.download = `gongora-backtest-${last.id.replace(":", "-")}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };

  /* ---------------- Código Python equivalente ---------------- */
  const py = (s) => ({ PRICE: "c", SMA: `c.rolling(${s.p}).mean()`, EMA: `c.ewm(span=${s.p}, adjust=False).mean()`, RSI: `rsi(c, ${s.p})`, ROC: `c.pct_change(${s.p}) * 100`,
    BBU: `c.rolling(${s.p}).mean() + 2 * c.rolling(${s.p}).std(ddof=0)`, BBL: `c.rolling(${s.p}).mean() - 2 * c.rolling(${s.p}).std(ddof=0)`, MAX: `c.rolling(${s.p}).max().shift(1)`, MIN: `c.rolling(${s.p}).min().shift(1)`,
    MACD: "macd", MACDS: "macd.ewm(span=9, adjust=False).mean()", VOL: `np.log(c).diff().rolling(${s.p}).std() * np.sqrt(252) * 100`, VAL: String(s.v) })[s.k];
  const cond = (r) => { const a = py(r.a), b = py(r.b);
    return r.op === "gt" ? `(${a} > ${b})` : r.op === "lt" ? `(${a} < ${b})` : `((${a}) ${r.op === "xa" ? ">" : "<"} (${b})) & ((${a}).shift(1) ${r.op === "xa" ? "<=" : ">="} (${b}).shift(1))`; };
  // Resaltado de sintaxis mínimo: comentarios, cadenas, palabras clave, números y llamadas
  const KW = /\b(import|as|def|return|for|in|if|elif|else|and|or|not|True|False|None)\b/g;
  const hl = (src) => src.split("\n").map((line) => {
    const h = line.indexOf("#"), body = h >= 0 ? line.slice(0, h) : line, com = h >= 0 ? line.slice(h) : "";
    const parts = body.split(/("[^"]*")/g).map((p, k) => k % 2 ? `<span class="s">${G.esc(p)}</span>`
      : G.esc(p).replace(/\b(\d[\d_]*(?:\.\d+)?)\b/g, '<span class="n">$1</span>').replace(KW, '<span class="k">$1</span>').replace(/\b([a-z_]+)(?=\()/g, '<span class="f">$1</span>'));
    return parts.join("") + (com ? `<span class="c">${G.esc(com)}</span>` : "");
  }).join("\n");
  function code(cfg, name) {
    $("#code").innerHTML = hl(`# ${name} · generado por Góngora Research
import numpy as np, pandas as pd

def rsi(s, n):
    d = s.diff()
    up, dn = d.clip(lower=0), -d.clip(upper=0)
    rs = up.ewm(alpha=1/n, adjust=False).mean() / dn.ewm(alpha=1/n, adjust=False).mean()
    return 100 - 100 / (1 + rs)

c = precios["close"]            # serie diaria de cierres
macd = c.ewm(span=12, adjust=False).mean() - c.ewm(span=26, adjust=False).mean()

entrada = ${cfg.entry.map(cond).join(" & \\\n          ") || "False"}
salida  = ${cfg.exit.map(cond).join(" | \\\n          ") || "False"}

pos, estado = [], 0
for e, s in zip(entrada.fillna(False), salida.fillna(False)):
    if estado == 0 and e: estado = 1
    elif estado == 1 and s: estado = ${cfg.side === "ls" ? "-1" : "0"}${cfg.side === "ls" ? "\n    elif estado == -1 and e: estado = 1" : ""}
    pos.append(estado)

pos = pd.Series(pos, index=c.index).shift(2).fillna(0)   # señal en t, ejecución al cierre de t+1
costes = pos.diff().abs().fillna(0) * ${cfg.fee} / 10_000
ret = pos * c.pct_change().fillna(0) - costes
equity = ${cfg.cap} * (1 + ret).cumprod()
${cfg.sl || cfg.tp ? "# Nota: el stop loss y el take profit de la web no se incluyen en esta versión simplificada.\n" : ""}`);
  }
  $("#code-btn").onclick = () => { const b = $("#code-box"); b.hidden = !b.hidden; $("#code-btn").textContent = b.hidden ? "Ver en Python" : "Ocultar código"; };

  /* ---------------- Estrategias guardadas ---------------- */
  const KEY = "gongora.lab.saved";
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
  const store = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch {} };
  function savedList() {
    const s = load();
    $("#saved").innerHTML = s.length ? `<div class="mini-t" style="margin:6px 0">Guardadas en este navegador</div>` + s.map((x, i) => `<div class="sv"><button class="sv-l" data-i="${i}">${G.esc(x.name)}</button><button class="btn ghost sm" data-d="${i}" aria-label="Borrar">✕</button></div>`).join("") : "";
  }
  $("#save").onclick = () => {
    const s = load(), a = assets.find((x) => x.id === $("#asset").value);
    s.unshift({ name: `${$("#preset").selectedOptions[0]?.value ? $("#preset").selectedOptions[0].text.split(" · ")[1] : "Personalizada"} · ${a ? a.n.split(" · ")[0] : ""}`, id: $("#asset").value, entry: readRules("entry"), exit: readRules("exit"),
      side: $("#side").value, sl: $("#sl").value, tp: $("#tp").value, fee: $("#fee").value, cap: $("#cap").value, oos: $("#oos").value, from: $("#from").value, to: $("#to").value });
    store(s.slice(0, 12)); savedList();
  };
  $("#saved").onclick = (e) => {
    const s = load();
    if (e.target.dataset.d != null) { s.splice(+e.target.dataset.d, 1); store(s); savedList(); return; }
    const x = s[e.target.dataset.i]; if (!x) return;
    $("#asset").value = x.id; setRules(x.entry, x.exit); ["side", "sl", "tp", "fee", "cap", "oos", "from", "to"].forEach((k) => ($("#" + k).value = x[k]));
    $("#oos-v").textContent = x.oos; $("#preset").value = ""; run();
  };
  savedList();
  run();
})();
