/* ==========================================================================
   PORTADA — secciones nuevas: mapa de la web, España en cifras y socios
   ========================================================================== */
document.addEventListener("DOMContentLoaded", () => {
  const $ = (s) => document.querySelector(s);

  /* ---------- Mapa de la web (sistema orbital en miniatura) ---------- */
  G.cielo($(".uni-sky"), { densidad: 2200, horizonte: { y: 1.7, r: 1.2 } });
  G.cielo($(".home-socio-sky"), { densidad: 3200 });
  const stage = $("#uni-stage");
  if (stage) {   // se crea al acercarse, para no gastar nada mientras se ve el globo
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); G.sistema(stage, { mini: true, r: 0.42, cy: 0.5 }); } }, { rootMargin: "200px" });
    io.observe(stage);
  }

  /* ---------- Si ya eres socio, los botones llevan a tu cuenta ---------- */
  G.yo().then((u) => {
    if (!u) return;
    document.querySelectorAll("[data-socio]").forEach((a) => { a.href = "cuenta.html#nuevo"; a.innerHTML = 'Crear un informe <span class="arr">→</span>'; });
  });

  /* ---------- España en cifras ---------- */
  const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const fmtP = (p) => { let m = /^(\d{4})T(\d)$/.exec(p); if (m) return `T${m[2]} ${m[1]}`; m = /^(\d{4})-(\d{2})$/.exec(p); if (m) return `${MES[m[2] - 1]} ${m[1]}`; return String(p); };
  G.get("datos/espana/espana.json").then((D) => {
    const N = D.nacional, u = (s) => s?.at(-1);
    const k = [
      ["Paro", N.paro, (v) => G.fmt(v, 1) + " %", "EPA"],
      ["Inflación", N.ipc, (v) => G.fmt(v, 1) + " %", "IPC anual"],
      ["Crecimiento del PIB", N.pib_anual, (v) => G.pct(v, 1), "interanual"],
      ["Deuda pública", N.deuda, (v) => G.fmt(v, 1) + " %", "del PIB"],
    ].filter(([, s]) => s?.length);
    const box = $("#hes-kpis");
    box.innerHTML = k.map(([l, s, f, x], i) => `<a class="hes-kpi" href="espana.html" data-reveal style="--d:${i * 0.07}s"><span class="l">${l}</span><b data-i="${i}">${f(u(s)[1])}</b><span class="p">${fmtP(u(s)[0])} · ${x}</span>${G.spark(s.slice(-16).map((d) => d[1]), 160, 30, "var(--ink-3)")}</a>`).join("")
      + (N.lideres?.jefe_gobierno ? `<div class="hes-gov" data-reveal style="--d:.3s"><span>Presidencia del Gobierno</span><b>${G.esc(N.lideres.jefe_gobierno.nombre)}</b></div>` : "");
    G.reveal(box);
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return; io.disconnect();
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches) k.forEach(([, s, f], i) => G.countTo(box.querySelector(`[data-i="${i}"]`), u(s)[1], f, 1200));
    }); io.observe(box);

    // Paro por comunidad, de mayor a menor
    const cc = D.ccaa.filter((c) => c.paro?.length).map((c) => ({ n: c.nombre, v: u(c.paro)[1], p: u(c.paro)[0], code: c.code })).sort((a, b) => b.v - a.v);
    const max = cc[0]?.v || 1, nac = u(N.paro)?.[1];
    $("#hes-rank-p").textContent = cc.length ? `${fmtP(cc[0].p)} · INE, EPA` : "";
    $("#hes-bars").innerHTML = cc.map((c, i) => `<a class="hes-bar${nac != null && c.v > nac ? " hi" : ""}" href="espana.html#C${c.code}" style="--w:${(c.v / max) * 100}%;--i:${i}"><span class="t">${G.esc(c.n)}</span><span class="b"><i></i></span><b>${G.fmt(c.v, 1)} %</b></a>`).join("")
      + (nac != null ? `<p class="hes-note">Barras más claras: por encima de la media de España (${G.fmt(nac, 1)} %).</p>` : "");
  }).catch(() => { const s = $("#espana"); if (s) s.hidden = true; });
});
