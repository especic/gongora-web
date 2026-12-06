/* ==========================================================================
   GÓNGORA — Informe semanal
   Rellena la tabla de mercados y los gráficos con datos reales hasta la fecha
   de cierre del informe (atributo data-semana="AAAA-MM-DD" en <article>).
   Como la fecha es fija, las cifras de un informe archivado no cambian.

   Filas:    <tr data-s="fred:SP500" data-k="pct|pb|pt">  (variación en %, puntos básicos o puntos)
   Gráficos: <div data-chart="fred:DCOILBRENTEU" data-meses="12" data-titulo="…"></div>
   ========================================================================== */
(async () => {
  const art = document.querySelector("[data-semana]"); if (!art) return;
  const DAY = 864e5, end = new Date(art.dataset.semana + "T23:59:59Z");
  const y0 = Date.UTC(end.getUTCFullYear(), 0, 1) - 1;                      // último cierre del año anterior
  const idx = (s, t) => { let lo = 0, hi = s.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (s[m][0] <= t) { r = m; lo = m + 1; } else hi = m - 1; } return r; };
  const from = `${end.getUTCFullYear() - 1}-11-01`;
  const get = (id) => { const [src, k] = id.split(":"); return src === "fx" ? G.fxSeries(k, from) : G.series(id); };
  const dec = (v, id) => { if (id.startsWith("fx:")) return id.includes("JPY") ? 2 : 4; const a = Math.abs(v); return a >= 1000 ? 0 : a >= 100 ? 1 : 2; };
  const cell = (v, k) => {
    if (v == null || !isFinite(v)) return `<span class="muted">—</span>`;
    const s = k === "pb" ? `${G.sig(v)}${G.fmt(Math.abs(v), 0)} pb` : k === "pt" ? `${G.sig(v)}${G.fmt(Math.abs(v), 2)}` : G.pct(v, 2);
    return `<span class="${G.dir(k === "pb" ? Math.round(v) : v)}">${s}</span>`;
  };
  let stale = 0;
  await Promise.all([...document.querySelectorAll("tr[data-s]")].map(async (tr) => {
    const k = tr.dataset.k || "pct", td = tr.querySelectorAll("td");
    try {
      const s = (await get(tr.dataset.s)).filter((d) => isFinite(d[1]));
      const i = idx(s, +end), w = idx(s, +end - 7 * DAY), y = idx(s, y0);
      if (i < 0) throw new Error("sin datos");
      const c = s[i][1], ch = (j) => (j < 0 ? null : k === "pb" ? (c - s[j][1]) * 100 : k === "pt" ? c - s[j][1] : (c / s[j][1] - 1) * 100);
      td[1].textContent = k === "pb" ? G.fmt(c, 2) + (tr.dataset.u === "pp" ? " p.p." : "%") : G.fmt(c, dec(c, tr.dataset.s));
      if (+end - s[i][0] > 4 * DAY) { td[1].innerHTML += `<sup title="Último dato disponible: ${G.date(s[i][0])}">*</sup>`; stale++; }
      td[2].innerHTML = cell(ch(w), k); td[3].innerHTML = cell(ch(y), k);
    } catch { td[1].innerHTML = `<span class="muted" title="No se pudo cargar">n. d.</span>`; }
  }));
  const f = document.querySelector("[data-semana-nota]");
  if (f) f.textContent = `Cierres hasta el ${G.date(art.dataset.semana + "T00:00:00Z", { day: "numeric", month: "long", year: "numeric" })}. Semana: frente al último cierre 7 días antes. Año: frente al último cierre de ${end.getUTCFullYear() - 1}. pb = puntos básicos.${stale ? " * Último dato disponible anterior a la fecha de cierre." : ""} Fuentes: FRED, BCE, Binance.`;

  document.querySelectorAll("[data-chart]").forEach(async (el) => {
    const id = el.dataset.chart, m = +el.dataset.meses || 12, start = +end - m * 30.44 * DAY;
    try {
      const s = (await get(id)).filter((d) => d[0] >= start && d[0] <= end);
      el.innerHTML = `<div class="mini-t">${G.esc(el.dataset.titulo || id)}</div><div class="ch"></div><div class="src">${G.esc(el.dataset.fuente || "Fuente: FRED")}</div>`;
      G.lineChart(el.querySelector(".ch"), { height: 260, series: [{ name: el.dataset.titulo || id, color: "var(--c1)", data: s, area: true, areaOpacity: 0.08 }], yFmt: (v) => G.auto(v) });
    } catch { el.innerHTML = `<div class="chart-slot">No se pudo cargar ${G.esc(id)}</div>`; }
  });
})();
