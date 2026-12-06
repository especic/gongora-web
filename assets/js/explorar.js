/* ==========================================================================
   MAPA DE LA WEB — página completa (sistema orbital + índice en lista)
   ========================================================================== */
document.addEventListener("DOMContentLoaded", () => {
  const $ = (s) => document.querySelector(s);
  G.cielo($(".xp-sky"), { densidad: 1900, horizonte: { y: 1.62, r: 1.1 } });
  const panel = $("#xp-panel");
  const pintar = (d) => {
    panel.classList.remove("in"); void panel.offsetWidth; panel.classList.add("in");
    if (!d) {
      panel.innerHTML = `<span class="eyebrow"><b>●</b> Elige un planeta</span><p class="xp-panel-d">Cada planeta es una sección; sus satélites, los apartados que hay dentro.</p>`;
      return;
    }
    panel.innerHTML = `<span class="eyebrow"><b>●</b> ${String(d.i + 1).padStart(2, "0")} / ${String(G.SECCIONES.length).padStart(2, "0")}</span>
      <h2>${G.esc(d.n)}</h2><p class="xp-panel-d">${G.esc(d.d)}</p>
      <ul>${d.s.map(([n, h]) => `<li><a href="${h}">${G.esc(n)}<i>→</i></a></li>`).join("")}</ul>
      <a class="btn primary wide" href="${d.h}">Entrar en ${G.esc(d.n)} <span class="arr">→</span></a>`;
  };
  G.sistema($("#xp-stage"), { panel: pintar, cy: 0.63, ...(innerWidth > 1040 ? { cx: 0.44, r: 0.31 } : { r: 0.38 }) });
  $("#xp-list").innerHTML = G.SECCIONES.map((s, i) => `<div class="xp-col" data-reveal style="--d:${(i % 3) * 0.06}s">
    <a class="xp-col-h" href="${s.h}"><span>${String(i + 1).padStart(2, "0")}</span><b>${G.esc(s.n)}</b><i>↗</i></a>
    <p>${G.esc(s.d)}</p>
    <ul>${s.s.map(([n, h]) => `<li><a href="${h}">${G.esc(n)}</a></li>`).join("")}</ul></div>`).join("");
  G.reveal($("#xp-list"));
});
