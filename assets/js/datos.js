/* ==========================================================================
   GÓNGORA — Data center
   Catálogo de series (FRED local + BCE + Binance), explorador comparativo con
   transformaciones, estadísticas, correlaciones, muro de percentiles e inventario.
   ========================================================================== */
(async () => {
  const $ = (s) => document.querySelector(s);
  const DAY = 864e5, YEAR = 365.25 * DAY;
  const [cat, res] = await Promise.all([G.catalog(), G.get("datos/resumen.json").catch(() => ({ series: {} }))]);

  /* ---------------- Universo de series ---------------- */
  const items = [
    ...cat.series.map((s) => ({ id: "fred:" + s.id, k: s.id, n: s.nombre, g: s.cat, u: s.unidad, o: s.origen || "FRED", f: s.freq, t0: s.inicio, t1: s.fin, nObs: s.n, r: res.series[s.id] })),
    ...G.FX.map((c) => ({ id: "fx:" + c.s, k: c.s, n: `${c.s.slice(0, 3)}/${c.s.slice(3)} · ${c.n}`, g: "Divisas · BCE", u: `${c.s.slice(3)} por ${c.s.slice(0, 3)}`, o: "BCE", f: "diaria", t0: "1999-01-04", lazy: true })),
    ...G.CRYPTO.map((c) => ({ id: "bn:" + c.s, k: c.s, n: `${c.s.replace("USDT", "/USDT")} · ${c.n}`, g: "Cripto · Binance", u: "USDT", o: "Binance", f: "diaria", t0: "2017-08-17", lazy: true })),
  ];
  const byId = new Map(items.map((i) => [i.id, i]));
  const CATS = [...new Set(items.map((i) => i.g))];
  const diffU = (u) => /^%|p\.p\.|1 o 0/.test(u);               // tipos, diferenciales y tasas: cambios en puntos
  const LAG = { diaria: 30, semanal: 45, mensual: 200, trimestral: 400, anual: 800 };
  const stale = (it) => it.t1 && (Date.now() - Date.parse(it.t1)) / DAY > (LAG[it.f] || 400);
  const short = (it) => it.n.split(" · ")[0].replace(/ \((FMI|Fed H\.10|ICE BofA|Moody's|U\. Michigan|Coinbase)\)$/, "");

  /* ---------------- Formato con unidad ---------------- */
  const vfmt = (v, u) => {
    if (v == null || !isFinite(v)) return "—";
    if (/^%/.test(u)) return G.fmt(v, 2) + "%";
    if (u === "p.p.") return G.fmt(v, 2) + " p.p.";
    const a = Math.abs(v); return G.fmt(v, a >= 1e4 ? 0 : a >= 100 ? 1 : a >= 1 ? 2 : 4);
  };
  const chg = (a, b, u) => (a == null || b == null ? null : diffU(u) ? { v: b - a, s: G.sig(b - a) + G.fmt(Math.abs(b - a), 2) + " p.p." } : a > 0 ? { v: b / a - 1, s: G.pct((b / a - 1) * 100, 1) } : null);
  const axf = (v) => { const a = Math.abs(v); return a >= 1e4 ? G.big(v, a >= 1e6 ? 1 : 0) : G.fmt(v, a === 0 || a >= 10 ? 0 : a >= 1 ? 1 : 2); };

  /* ---------------- Cabecera ---------------- */
  $("#k-n").textContent = G.fmt(items.length, 0);
  $("#k-n-s").textContent = `${cat.series.length} FRED · ${G.FX.length} BCE · ${G.CRYPTO.length} Binance`;
  const nObs = d3.sum(cat.series, (s) => s.n);
  const kObs = $("#k-obs"); new IntersectionObserver((e, io) => { if (e[0].isIntersecting) { G.countTo(kObs, nObs, (v) => G.fmt(Math.round(v), 0), 1800); io.disconnect(); } }).observe(kObs);
  const oldest = cat.series.reduce((a, b) => (b.inicio < a.inicio ? b : a));
  $("#k-old").textContent = oldest.inicio.slice(0, 4); $("#k-old-s").textContent = oldest.nombre.split(" (")[0];
  const upd = new Date(cat.actualizado);
  $("#k-upd").textContent = G.date(upd, { day: "numeric", month: "short" }); $("#k-upd-s").textContent = upd.toISOString().slice(11, 16) + " UTC · FRED";

  /* ---------------- Utilidades de series ---------------- */
  const idxAt = (s, t) => { let lo = 0, hi = s.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (s[m][0] <= t) { r = m; lo = m + 1; } else hi = m - 1; } return r; };
  const load = (id) => G.series(id).then((s) => s.filter((d) => isFinite(d[1])));
  // Mismo resumen que genera scripts/actualizar_datos.py, para las series que llegan en directo
  function summarize(s) {
    const last = s.at(-1), i1 = idxAt(s, last[0] - 365 * DAY), v = s.map((d) => d[1]);
    const t5 = last[0] - 5 * 365 * DAY, tr = s.filter((d) => d[0] >= t5), step = Math.max(1, Math.ceil(tr.length / 60));
    const sp = tr.filter((_, i) => (i + 1) % step === 0).map((d) => d[1]); if (sp.at(-1) !== last[1]) sp.push(last[1]);
    const imax = d3.maxIndex(v), imin = d3.minIndex(v);
    return { prev: s.at(-2)?.[1], a1: i1 >= 0 ? s[i1][1] : null, max: v[imax], maxt: G.iso(s[imax][0]), min: v[imin], mint: G.iso(s[imin][0]),
      pct: Math.round((1000 * v.filter((x) => x <= last[1]).length) / v.length) / 10, sp, last: last[1], t1: G.iso(last[0]), n: s.length };
  }

  /* ---------------- Estado ---------------- */
  let sel = [], mode = "lvl", years = 20, logS = false, showRec = true, chart = null, rec = [], lastView = null;
  const PAL = G.colors;
  const parseHash = () => decodeURIComponent(location.hash.slice(1)).split(",").map((x) => x.trim()).filter(Boolean).map((x) => (x.includes(":") ? x : "fred:" + x.toUpperCase())).filter((id) => byId.has(id));
  const syncHash = () => history.replaceState(null, "", "#" + sel.map((s) => (s.id.startsWith("fred:") ? s.id.slice(5) : s.id)).join(","));
  const note = (html) => ($("#note").innerHTML = html || "");
  function add(id, silent) {
    if (sel.some((s) => s.id === id)) return;
    if (sel.length >= 5) { note(`<span class="warn">Máximo cinco series a la vez.</span> Quita una para añadir «${G.esc(short(byId.get(id)))}».`); return; }
    const used = new Set(sel.map((s) => s.c)); sel.push({ id, c: PAL.find((c) => !used.has(c)) });
    if (!silent) { syncHash(); render(); }
  }
  function toggle(id) { const i = sel.findIndex((s) => s.id === id); if (i >= 0) { sel.splice(i, 1); syncHash(); render(); } else add(id); }

  /* ---------------- Lista lateral ---------------- */
  const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  items.forEach((i) => (i.q = norm(`${i.n} ${i.k} ${i.g} ${i.o} ${i.u}`)));
  function list() {
    const q = norm($("#q").value.trim()), on = new Map(sel.map((s) => [s.id, s.c]));
    const shown = q ? items.filter((i) => q.split(/\s+/).every((w) => i.q.includes(w))) : items;
    $("#side-n").textContent = `${shown.length} de ${items.length}`;
    $("#list").innerHTML = CATS.map((g) => { const xs = shown.filter((i) => i.g === g); if (!xs.length) return "";
      return `<div class="dc-g">${g}<span>${xs.length}</span></div>` + xs.map((i) => `<button class="dc-it${on.has(i.id) ? " on" : ""}" data-id="${i.id}" style="--c:${on.get(i.id) || "transparent"}"><span class="nm">${G.esc(i.n)}</span><span class="cd">${i.k}${stale(i) ? " · sin datos nuevos" : ""}</span></button>`).join(""); }).join("")
      || `<div class="profile-empty">Sin resultados para «${G.esc($("#q").value)}».</div>`;
  }
  $("#q").addEventListener("input", list);
  $("#list").addEventListener("click", (e) => { const b = e.target.closest(".dc-it"); if (b) toggle(b.dataset.id); });

  /* ---------------- Recesiones (NBER) ---------------- */
  load("fred:USREC").then((s) => { let st = null;
    s.forEach((d, i) => { if (d[1] === 1 && st == null) st = d[0]; if (d[1] !== 1 && st != null) { rec.push({ x0: st, x1: d[0], label: "" }); st = null; } if (i === s.length - 1 && st != null) rec.push({ x0: st, x1: d[0], label: "" }); });
    if (showRec && chart) render(); }).catch(() => {});

  /* ---------------- Transformaciones ---------------- */
  function transform(s, it, x0) {
    if (mode === "yoy") {
      const d = diffU(it.u), out = [];
      for (let i = 0; i < s.length; i++) { if (s[i][0] < x0) continue; const j = idxAt(s, s[i][0] - 365 * DAY);
        if (j < 0 || s[i][0] - s[j][0] > 400 * DAY) continue; const a = s[j][1], b = s[i][1];
        const v = d ? b - a : a > 0 ? (b / a - 1) * 100 : NaN; if (isFinite(v)) out.push([s[i][0], v]); }
      return out;
    }
    const vis = s.filter((d) => d[0] >= x0);
    if (mode === "b100") { const b = vis[0]?.[1]; return b > 0 ? vis.map((d) => [d[0], (d[1] / b) * 100]) : null; }
    if (mode === "z") { const m = d3.mean(vis, (d) => d[1]), sd = d3.deviation(vis, (d) => d[1]); return sd ? vis.map((d) => [d[0], (d[1] - m) / sd]) : null; }
    return vis;
  }
  const thin = (s, max = 1800) => { if (s.length <= max) return s; const k = Math.ceil(s.length / max); return s.filter((_, i) => i % k === 0 || i === s.length - 1); };
  const tipF = (it) => mode === "lvl" ? (v) => vfmt(v, it.u) : mode === "yoy" ? (v) => (diffU(it.u) ? G.sig(v) + G.fmt(Math.abs(v), 2) + " p.p." : G.pct(v, 1)) : (v) => G.fmt(v, mode === "z" ? 2 : 1);

  /* ---------------- Render del explorador ---------------- */
  let token = 0;
  async function render() {
    list();
    $("#sel").innerHTML = sel.length ? sel.map((s) => { const it = byId.get(s.id);
      return `<span class="dc-chip" style="--c:${s.c}"><i></i>${G.esc(short(it))}<span class="u">${G.esc(it.u)}</span><button data-x="${s.id}" aria-label="Quitar ${G.esc(short(it))}">✕</button></span>`; }).join("")
      : `<span class="muted">Elige series en el catálogo de la izquierda.</span>`;
    const my = ++token;
    if (!sel.length) { chart?.set({ series: [] }); $("#stats").innerHTML = ""; $("#corr").innerHTML = ""; note(""); return; }
    $(".dc-main").classList.add("busy");
    let data;
    try { data = await Promise.all(sel.map((s) => load(s.id))); }
    catch (e) { note(`<span class="warn">No se pudo cargar una de las series.</span> ${G.esc(e.message || "")}`); $(".dc-main").classList.remove("busy"); return; }
    if (my !== token) return;
    $(".dc-main").classList.remove("busy");
    const tEnd = d3.max(data, (s) => s.at(-1)[0]), x0 = years ? new Date(+tEnd - years * YEAR) : d3.min(data, (s) => s[0][0]);
    const notes = [], series = [];
    sel.forEach((s, k) => { const it = byId.get(s.id), d = transform(data[k], it, x0);
      if (!d) { notes.push(`«${G.esc(short(it))}» no admite ${mode === "b100" ? "base 100 (su primer valor visible es ≤ 0)" : "puntuación z (sin variación)"}.`); return; }
      if (!d.length) { notes.push(`«${G.esc(short(it))}» no tiene datos en el periodo elegido.`); return; }
      series.push({ name: short(it) + (mode === "yoy" && diffU(it.u) ? " (p.p.)" : ""), color: s.c, data: thin(d), full: d, it, width: 1.6, fmt: tipF(it) }); });
    const units = [...new Set(sel.map((s) => byId.get(s.id).u))];
    if (mode === "lvl" && units.length > 1) notes.push(`Unidades distintas (${units.map(G.esc).join(" · ")}). Para compararlas usa <button class="lnk" data-m="b100">Base 100</button> o <button class="lnk" data-m="z">Puntuación z</button>.`);
    if (mode === "yoy" && new Set(sel.map((s) => diffU(byId.get(s.id).u))).size > 1) notes.push("Se mezclan variaciones en % y en puntos porcentuales sobre el mismo eje.");
    const allPos = series.every((s) => s.data.every((d) => d[1] > 0));
    if (logS && !allPos) notes.push("Escala logarítmica no disponible: hay valores ≤ 0.");
    note(notes.join(" "));
    const yf = mode === "lvl" && units.length === 1 && /^%/.test(units[0]) ? (v) => G.fmt(v, Math.abs(v) < 10 ? 1 : 0) + "%" : mode === "yoy" && sel.every((s) => !diffU(byId.get(s.id).u)) ? (v) => G.fmt(v, 0) + "%" : axf;
    const opts = { height: innerWidth < 640 ? 320 : 420, series, log: logS && allPos, xDomain: [x0, tEnd], bands: showRec ? rec : [], yFmt: yf, zero: mode !== "lvl" && mode !== "b100" };
    chart ? chart.set(opts) : (chart = G.lineChart($("#chart"), opts));
    lastView = { series, x0, tEnd };
    stats(data); corr(series, x0);
  }
  $("#sel").addEventListener("click", (e) => { const b = e.target.closest("[data-x]"); if (b) toggle(b.dataset.x); });
  $("#note").addEventListener("click", (e) => { const b = e.target.closest("[data-m]"); if (b) setMode(b.dataset.m); });
  const seg = (id, attr, fn) => document.querySelectorAll(`#${id} button`).forEach((b) => b.addEventListener("click", () => { document.querySelectorAll(`#${id} button`).forEach((x) => x.setAttribute("aria-pressed", x === b)); fn(b.dataset[attr]); render(); }));
  function setMode(m) { mode = m; document.querySelectorAll("#mode button").forEach((x) => x.setAttribute("aria-pressed", x.dataset.m === m)); render(); }
  seg("mode", "m", (v) => (mode = v)); seg("range", "y", (v) => (years = +v)); seg("scale", "l", (v) => (logS = v === "1"));
  $("#rec").addEventListener("click", () => { showRec = !showRec; $("#rec").setAttribute("aria-pressed", showRec); render(); });

  /* ---------------- Estadísticas ---------------- */
  function stats(data) {
    $("#stats").innerHTML = `<thead><tr><th class="l">Serie</th><th>Último</th><th class="l">Fecha</th><th>Var. 1 año</th><th>Máx. histórico</th><th>Mín. histórico</th><th>Percentil</th><th title="Desviaciones típicas respecto a la media de 5 años">z · 5 años</th><th title="Desviación típica anualizada de las variaciones del último año">Volatilidad 1A</th><th>Obs.</th><th class="l">Frecuencia</th><th class="l">Origen</th></tr></thead><tbody>` +
      sel.map((s, k) => { const it = byId.get(s.id), d = data[k], r = summarize(d), last = d.at(-1), c = chg(r.a1, r.last, it.u);
        const t5 = d.filter((x) => x[0] >= +last[0] - 5 * 365 * DAY).map((x) => x[1]), z = (r.last - d3.mean(t5)) / d3.deviation(t5);
        const y1 = d.filter((x) => x[0] >= +last[0] - 365 * DAY), dif = diffU(it.u);
        const ch = d3.pairs(y1).map(([a, b]) => (dif ? b[1] - a[1] : a[1] > 0 && b[1] > 0 ? Math.log(b[1] / a[1]) : NaN)).filter(isFinite);
        const vol = ch.length > 3 ? d3.deviation(ch) * Math.sqrt(ch.length) : NaN;
        return `<tr><td class="name"><i class="sw" style="background:${s.c};width:10px;height:10px;border-radius:2px;margin-right:9px"></i>${G.esc(short(it))}<span class="sub">${it.k}</span></td>
          <td>${vfmt(r.last, it.u)}</td><td class="l muted">${G.date(last[0])}</td><td class="${c ? G.dir(c.v) : ""}">${c ? c.s : "—"}</td>
          <td>${vfmt(r.max, it.u)}<span class="yr">${r.maxt.slice(0, 4)}</span></td><td>${vfmt(r.min, it.u)}<span class="yr">${r.mint.slice(0, 4)}</span></td>
          <td><span class="pbar"><i style="width:${r.pct}%"></i></span>${G.fmt(r.pct, 0)}</td><td>${isFinite(z) ? (z > 0 ? "+" : "") + G.fmt(z, 2) : "—"}</td>
          <td>${isFinite(vol) ? (dif ? G.fmt(vol, 2) + " p.p." : G.fmt(vol * 100, 1) + "%") : "—"}</td><td>${G.fmt(r.n, 0)}</td><td class="l muted">${it.f}</td><td class="l muted">${G.esc(it.o)}</td></tr>`; }).join("") + "</tbody>";
  }

  /* ---------------- Correlaciones (variaciones mensuales) ---------------- */
  function corr(series, x0) {
    const box = $("#corr");
    if (series.length < 2) { box.innerHTML = `<div class="muted" style="font-size:13px;line-height:1.6">Añade al menos dos series para ver cómo se mueven entre sí.</div>`; return; }
    const monthly = series.map((s) => { const m = new Map(); s.full.forEach((d) => m.set(G.iso(d[0]).slice(0, 7), d[1])); // último dato de cada mes
      const ks = [...m.keys()].sort(), out = new Map(), dif = mode !== "lvl" || diffU(s.it.u);
      ks.forEach((k, i) => { if (!i) return; const a = m.get(ks[i - 1]), b = m.get(k), v = dif ? b - a : a > 0 && b > 0 ? Math.log(b / a) : NaN; if (isFinite(v)) out.set(k, v); });
      return out; });
    const rho = (A, B) => { const ks = [...A.keys()].filter((k) => B.has(k)); if (ks.length < 12) return { r: NaN, n: ks.length };
      const a = ks.map((k) => A.get(k)), b = ks.map((k) => B.get(k)), ma = d3.mean(a), mb = d3.mean(b);
      let sab = 0, saa = 0, sbb = 0; for (let i = 0; i < a.length; i++) { sab += (a[i] - ma) * (b[i] - mb); saa += (a[i] - ma) ** 2; sbb += (b[i] - mb) ** 2; }
      return { r: sab / Math.sqrt(saa * sbb), n: ks.length }; };
    const col = (r) => (isFinite(r) ? (r >= 0 ? `rgba(224,96,46,${Math.abs(r) * 0.55})` : `rgba(91,140,255,${Math.abs(r) * 0.55})`) : "transparent");
    let nmin = Infinity;
    const rows = series.map((s, i) => `<tr><th class="l"><i style="background:${s.color}"></i>${i + 1}</th>${series.map((_, j) => { if (i === j) return `<td class="dg">1</td>`;
      const { r, n } = rho(monthly[i], monthly[j]); nmin = Math.min(nmin, n); return `<td style="background:${col(r)}" title="${G.esc(series[i].name)} × ${G.esc(series[j].name)} · ${n} meses">${isFinite(r) ? G.fmt(r, 2) : "—"}</td>`; }).join("")}</tr>`).join("");
    box.innerHTML = `<table class="corr"><thead><tr><th></th>${series.map((s, i) => `<th><i style="background:${s.color}"></i>${i + 1}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table>
      <ol class="corr-k">${series.map((s) => `<li><i style="background:${s.color}"></i>${G.esc(s.name)}</li>`).join("")}</ol>
      <div class="corr-f">Correlación de Pearson de las variaciones mensuales${mode === "lvl" ? " (logarítmicas en precios e índices; en puntos en tipos)" : " de la serie transformada"}. Mínimo de ${isFinite(nmin) ? G.fmt(nmin, 0) : "—"} meses en común. <span class="neg">■</span> negativa <span class="pos">■</span> positiva</div>`;
  }

  /* ---------------- CSV de la vista actual ---------------- */
  $("#csv").addEventListener("click", () => {
    if (!lastView?.series.length) return;
    const S = lastView.series, dates = [...new Set(S.flatMap((s) => s.full.map((d) => G.iso(d[0]))))].sort();
    const maps = S.map((s) => new Map(s.full.map((d) => [G.iso(d[0]), d[1]])));
    const lbl = { lvl: "nivel", yoy: "interanual", b100: "base100", z: "z" }[mode];
    const head = ["fecha", ...S.map((s) => `"${s.name.replace(/"/g, "'")} [${s.it.k}] (${lbl}; ${s.it.u})"`)];
    const body = dates.map((d) => [d, ...maps.map((m) => (m.has(d) ? +m.get(d).toPrecision(8) : ""))].join(","));
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([[head.join(","), ...body].join("\n")], { type: "text/csv" }));
    a.download = `gongora-datos-${sel.map((s) => s.id.split(":")[1]).join("-").slice(0, 60)}-${lbl}.csv`; a.click(); URL.revokeObjectURL(a.href);
  });

  /* ---------------- Muro de percentiles ---------------- */
  const pcol = d3.scaleLinear().domain([0, 50, 100]).range(["#3d6be0", "#262a31", "#e0602e"]).interpolate(d3.interpolateLab);
  function wall() {
    const fr = items.filter((i) => i.r);
    $("#wall-n").textContent = `${fr.length} series · último dato disponible`;
    $("#wall").innerHTML = CATS.map((g) => { const xs = fr.filter((i) => i.g === g); if (!xs.length) return "";
      return `<div class="wall-g"><div class="wall-h">${g}<span>${xs.length}</span></div><div class="wall-t">${xs.map((i, k) => { const old = stale(i);
        return `<button class="tile${old ? " old" : ""}" data-id="${i.id}" style="--tc:${pcol(i.r.pct)};--i:${k}" title="${G.esc(i.n)} · ${vfmt(i.r.sp.at(-1), i.u)} · percentil ${G.fmt(i.r.pct, 0)}${old ? " · sin datos nuevos desde " + G.date(i.t1) : ""}">
          <span class="tn">${G.esc(short(i))}</span><span class="tp"><b>p${G.fmt(i.r.pct, 0)}</b><em>${G.esc(i.k)}</em></span></button>`; }).join("")}</div></div>`; }).join("");
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -10% 0px" });
    document.querySelectorAll(".wall-g").forEach((g) => io.observe(g));
  }
  $("#wall").addEventListener("click", (e) => { const b = e.target.closest(".tile"); if (!b) return; add(b.dataset.id); document.querySelector(".dc-grid").scrollIntoView({ behavior: "smooth", block: "start" }); });

  /* ---------------- Inventario ---------------- */
  let sortK = "g", sortD = 1;
  $("#f-cat").innerHTML = `<option value="">Todas las categorías (${CATS.length})</option>` + CATS.map((g) => `<option>${g}</option>`).join("");
  const COLS = [["n", "Serie", "l"], ["g", "Categoría", "l"], ["last", "Último", ""], ["c1", "Var. 1 año", ""], ["sp", "5 años", "l nos"], ["pct", "Percentil", ""], ["t0", "Desde", ""], ["f", "Frecuencia", "l"], ["o", "Origen", "l"], ["st", "Estado", "l"]];
  const rowVal = (i) => { const r = i.r, c = r ? chg(r.a1, r.sp.at(-1), i.u) : null;
    return { n: i.n, g: CATS.indexOf(i.g) * 1e3 + items.indexOf(i), last: r ? r.sp.at(-1) : null, c1: c ? c.v : null, pct: r ? r.pct : null, t0: i.t0, f: i.f, o: i.o, st: stale(i) ? 1 : 0, c }; };
  function inv() {
    const q = norm($("#f-q").value.trim()), g = $("#f-cat").value;
    const xs = items.filter((i) => (!g || i.g === g) && (!q || q.split(/\s+/).every((w) => i.q.includes(w)))).map((i) => ({ i, v: rowVal(i) }));
    xs.sort((a, b) => { const x = a.v[sortK], y = b.v[sortK]; if (x == null) return 1; if (y == null) return -1; return (x < y ? -1 : x > y ? 1 : 0) * sortD; });
    $("#inv-n").textContent = `${xs.length} series`;
    $("#inv").innerHTML = `<thead><tr>${COLS.map(([k, l, c]) => `<th class="${c.includes("l") ? "l" : ""} ${c.includes("nos") ? "" : "sortable"}" data-k="${c.includes("nos") ? "" : k}"${sortK === k ? ` aria-sort="${sortD > 0 ? "ascending" : "descending"}"` : ""}>${l}</th>`).join("")}</tr></thead><tbody>` +
      xs.map(({ i, v }) => { const r = i.r;
        return `<tr class="click" data-id="${i.id}"><td class="name">${G.esc(short(i))}<span class="sub">${i.k}</span></td><td class="l muted">${i.g}</td>
          <td>${r ? vfmt(v.last, i.u) : '<span class="muted">—</span>'}<span class="yr" title="${G.esc(i.u)}">${G.esc(/^%|p\.p\./.test(i.u) ? "" : i.u.replace(/^índice .*/, "índice").replace(/ \(.*\)$/, ""))}</span></td>
          <td class="${v.c ? G.dir(v.c.v) : ""}">${v.c ? v.c.s : "—"}</td><td class="l">${r ? G.spark(r.sp, 72, 20) : ""}</td>
          <td>${r ? `<span class="pbar"><i style="width:${r.pct}%;background:${pcol(r.pct)}"></i></span>${G.fmt(r.pct, 0)}` : "—"}</td>
          <td>${i.t0.slice(0, 4)}</td><td class="l muted">${i.f}</td><td class="l muted">${G.esc(i.o)}</td>
          <td class="l">${stale(i) ? `<span class="chip off" title="Último dato: ${G.date(i.t1)}">sin datos nuevos</span>` : i.lazy && !r ? '<span class="chip">en directo</span>' : '<span class="chip live">al día</span>'}</td></tr>`; }).join("") + "</tbody>";
  }
  $("#inv").addEventListener("click", (e) => {
    const th = e.target.closest("th[data-k]"); if (th && th.dataset.k) { const k = th.dataset.k; sortD = sortK === k ? -sortD : k === "c1" || k === "pct" ? -1 : 1; sortK = k; inv(); return; }
    const tr = e.target.closest("tr[data-id]"); if (tr) { add(tr.dataset.id); document.querySelector(".dc-grid").scrollIntoView({ behavior: "smooth", block: "start" }); }
  });
  $("#f-cat").addEventListener("change", inv); $("#f-q").addEventListener("input", inv);
  // Divisas (BCE) y cripto (Binance): estadísticas al llegar al inventario
  new IntersectionObserver(async (e, io) => { if (!e[0].isIntersecting) return; io.disconnect();
    for (const i of items.filter((x) => x.lazy)) { try { const s = await load(i.id); i.r = summarize(s); i.t1 = i.r.t1; inv(); } catch {} } }).observe($("#inv"));

  /* ---------------- Arranque ---------------- */
  const start = parseHash();
  (start.length ? start : ["fred:DGS10", "fred:DGS2", "fred:DFF"]).slice(0, 5).forEach((id) => add(id, true));
  syncHash(); wall(); inv(); render();
  addEventListener("hashchange", () => { parseHash().forEach((id) => add(id, true)); syncHash(); render(); document.querySelector(".dc-grid").scrollIntoView({ block: "start" }); });
})();
