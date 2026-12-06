/* ==========================================================================
   ESPAÑA — indicadores nacionales, explorador por comunidades y provincias y cargos actuales
   Datos: datos/espana/espana.json (scripts/espana.py, cada día con GitHub Actions)
   Mapa: es-atlas (Instituto Geográfico Nacional) con proyección compuesta para Canarias
   ========================================================================== */
const $ = (s) => document.querySelector(s);

/* ---------- Periodos y fechas ---------- */
const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const fecha = (p) => {
  let m = /^(\d{4})T(\d)$/.exec(p); if (m) return new Date(Date.UTC(+m[1], (m[2] - 1) * 3, 1));
  m = /^(\d{4})-(\d{2})$/.exec(p); if (m) return new Date(Date.UTC(+m[1], m[2] - 1, 1));
  return new Date(Date.UTC(+p, 0, 1));
};
const fmtP = (p) => {
  let m = /^(\d{4})T(\d)$/.exec(p); if (m) return `T${m[2]} ${m[1]}`;
  m = /^(\d{4})-(\d{2})$/.exec(p); if (m) return `${MES[m[2] - 1]} ${m[1]}`;
  return String(p);
};
const ult = (s) => (s && s.length ? { v: s.at(-1)[1], p: s.at(-1)[0] } : null);

/* ---------- Indicadores ---------- */
const IND = {
  paro: { n: "Tasa de paro", corto: "Paro", fmt: (v) => G.fmt(v, 1) + " %", src: "INE · Encuesta de Población Activa", niveles: ["ccaa", "prov"], peor: "alto",
    que: "Porcentaje de la población activa —quienes trabajan o buscan trabajo— que no tiene empleo.",
    leer: "Es la medida del desempleo que se compara entre países. Sale de una encuesta trimestral a hogares, por eso se publica cada tres meses." },
  pibpc: { n: "PIB per cápita", corto: "PIB per cápita", fmt: (v) => G.fmt(v, 0) + " €", src: "INE · Contabilidad Regional", niveles: ["ccaa", "prov"], peor: "bajo",
    que: "Valor de todo lo que se produce en un año dividido entre los habitantes, a precios corrientes.",
    leer: "Permite comparar el nivel de riqueza de territorios de distinto tamaño. No mide cómo se reparte esa riqueza." },
  ipc: { n: "Inflación (IPC anual)", corto: "Inflación", fmt: (v) => G.fmt(v, 1) + " %", src: "INE · Índice de Precios de Consumo", niveles: ["ccaa", "prov"], peor: "alto",
    que: "Cuánto han subido los precios de una cesta de consumo típica respecto al mismo mes del año anterior.",
    leer: "El Banco Central Europeo busca una inflación del 2 % a medio plazo para el conjunto de la zona euro." },
  pob: { n: "Población", corto: "Población", fmt: (v) => G.fmt(v, 0), src: "Eurostat a partir del INE (1 de enero)", niveles: ["ccaa", "prov"], peor: null,
    que: "Personas residentes a 1 de enero.", leer: "Ayuda a poner en contexto el resto de cifras: un mismo PIB no significa lo mismo con más o menos habitantes." },
  crec: { n: "Crecimiento real del PIB", corto: "Crecimiento", fmt: (v) => G.pct(v, 1), src: "INE · Contabilidad Regional (volumen)", niveles: ["ccaa"], peor: "bajo",
    que: "Variación anual del PIB descontando la subida de los precios.", leer: "Indica si de verdad se produce más que el año anterior. Solo se publica por comunidades." },
  actividad: { n: "Tasa de actividad", corto: "Actividad", fmt: (v) => G.fmt(v, 1) + " %", src: "INE · Encuesta de Población Activa", niveles: ["prov"], peor: "bajo",
    que: "Porcentaje de las personas de 16 o más años que trabajan o buscan trabajo.", leer: "Una tasa baja puede deberse a una población envejecida o a muchos estudiantes, no solo a falta de empleo." },
};
const NAT = {
  pib_anual: { n: "Crecimiento del PIB", fmt: (v) => G.pct(v, 1), src: "INE · Contabilidad Nacional Trimestral (datos corregidos de estacionalidad y calendario)",
    que: "Variación del PIB real respecto al mismo trimestre del año anterior.", leer: "Dos trimestres seguidos de caída del PIB trimestral suelen llamarse «recesión técnica»." },
  paro: IND.paro,
  ipc: { ...IND.ipc, src: "INE · IPC, índice general nacional" },
  deuda: { n: "Deuda pública", fmt: (v) => G.fmt(v, 1) + " % del PIB", src: "Eurostat · deuda de las administraciones públicas (criterio de Maastricht)",
    que: "Lo que deben todas las administraciones públicas, en proporción al PIB de un año.", leer: "Las reglas fiscales europeas toman como referencia el 60 % del PIB." },
};

const nombreTipo = (t) => (t.code === "18" || t.code === "19" || t.code === "51" || t.code === "52" ? "Ciudad autónoma" : t.nivel === "ccaa" ? "Comunidad autónoma" : "Provincia");
const cargoDip = (p) => (["35", "38"].includes(p.code) ? "Presidencia del cabildo" : p.code === "07" ? "Presidencia del consell" : ["51", "52"].includes(p.code) ? "Presidencia de la ciudad" : "Presidencia de la diputación");

document.addEventListener("DOMContentLoaded", async () => {
  let D;
  try { D = await G.get("datos/espana/espana.json"); }
  catch { $("#es-kpis").innerHTML = '<p class="empty">Los datos de España no están disponibles ahora mismo.</p>'; return; }
  const N = D.nacional;
  const CC = D.ccaa.map((c) => ({ ...c, nivel: "ccaa" })), PR = D.provincias.map((p) => ({ ...p, nivel: "prov" }));
  const porCod = { ccaa: Object.fromEntries(CC.map((c) => [c.code, c])), prov: Object.fromEntries(PR.map((p) => [p.code, p])) };
  $("#es-fuentes").textContent = `Fuentes: ${Object.values(D.fuentes).join(" · ")} Última comprobación: ${new Date(D.actualizado).toLocaleString("es-ES", { dateStyle: "long", timeStyle: "short" })}.`;

  /* ---------- Cargos nacionales ---------- */
  const L = N.lideres || {};
  const cargoHTML = (rol, c) => c ? `<div><span>${rol}</span><b>${G.esc(c.nombre)}</b>${c.desde ? `<em>desde ${G.desde(c.desde)}</em>` : ""}</div>` : "";
  $("#es-lideres").innerHTML = cargoHTML("Jefatura del Estado", L.jefe_estado) + cargoHTML("Presidencia del Gobierno", L.jefe_gobierno) +
    (L.jefe_estado || L.jefe_gobierno ? '<a class="src" href="https://www.wikidata.org" target="_blank" rel="noopener">Fuente: Wikidata</a>' : "");

  /* ---------- KPIs nacionales con animación ---------- */
  const pobN = ult(N.pob), pibN = ult(N.pib);
  const KP = [
    ["pob", "Población", pobN, (v) => G.fmt(v / 1e6, 2) + " M", pobN && (() => { const m = /^(\d{4})T(\d)$/.exec(pobN.p); return m ? `a 1 de ${["enero", "abril", "julio", "octubre"][m[2] - 1]} de ${m[1]}` : fmtP(pobN.p); })(), "INE · Estadística Continua de Población"],
    ["pib", "PIB anual", pibN, (v) => G.fmt(v / 1e12, 2) + " bill. €", pibN && fmtP(pibN.p), "INE · Contabilidad Regional, precios corrientes"],
    ["pib_anual", "Crecimiento del PIB", ult(N.pib_anual), (v) => G.pct(v, 1), ult(N.pib_anual) && `${fmtP(ult(N.pib_anual).p)} · interanual`, NAT.pib_anual.src],
    ["paro", "Tasa de paro", ult(N.paro), (v) => G.fmt(v, 2) + " %", ult(N.paro) && fmtP(ult(N.paro).p), IND.paro.src],
    ["ipc", "Inflación", ult(N.ipc), (v) => G.fmt(v, 1) + " %", ult(N.ipc) && fmtP(ult(N.ipc).p), NAT.ipc.src],
    ["deuda", "Deuda pública", ult(N.deuda), (v) => G.fmt(v, 1) + " %", ult(N.deuda) && `${fmtP(ult(N.deuda).p)} · % del PIB`, NAT.deuda.src],
  ].filter((k) => k[2]);
  $("#es-kpis").innerHTML = KP.map(([k, l, , , p, src], i) => `<button class="es-kpi${NAT[k] ? " clk" : ""}" data-k="${k}" style="--d:${i * 0.06}s" data-reveal title="${G.esc(src)}">
    <span class="l">${l}</span><span class="v" data-v>—</span><span class="p">${p}</span>${N[k]?.length > 3 ? `<span class="sp">${G.spark(N[k].slice(-24).map((d) => d[1]), 110, 26, "var(--ink-3)")}</span>` : ""}</button>`).join("");
  G.reveal($("#es-kpis"));
  KP.forEach(([k, , u, fmt]) => G.countTo($(`#es-kpis [data-k="${k}"] [data-v]`), u.v, fmt, 1500));

  /* ---------- Gráfico nacional + panel didáctico ---------- */
  let chart;
  const verNacional = (k) => {
    const m = NAT[k], s = (N[k] || []).map(([p, v]) => [fecha(p), v]);
    document.querySelectorAll("#es-nat-seg button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.k === k));
    document.querySelectorAll("#es-kpis .es-kpi").forEach((b) => b.classList.toggle("on", b.dataset.k === k));
    const opts = { height: 300, zero: k !== "deuda", series: [{ name: m.n, color: "var(--ink)", data: s, area: true, areaOpacity: 0.07 }], yFmt: (v) => G.fmt(v, 0) + (k === "deuda" ? "" : " %"), tipFmt: m.fmt };
    chart ? chart.set(opts) : (chart = G.lineChart($("#es-nat-chart"), opts));
    const u = ult(N[k]);
    $("#es-nat-src").textContent = `Fuente: ${m.src}`;
    const l = $("#es-learn"); l.classList.remove("in"); void l.offsetWidth;
    l.innerHTML = `<div class="pnl-h"><span>Para entenderlo</span></div><div class="pnl-b">
      <h3>${m.n}</h3><div class="learn-v">${u ? m.fmt(u.v) : "—"}<em>${u ? fmtP(u.p) : ""}</em></div>
      <h4>Qué mide</h4><p>${m.que}</p><h4>Cómo leerlo</h4><p>${m.leer}</p></div>`;
    l.classList.add("in");
  };
  document.querySelectorAll("#es-nat-seg button").forEach((b) => b.addEventListener("click", () => verNacional(b.dataset.k)));
  document.querySelectorAll("#es-kpis .es-kpi.clk").forEach((b) => b.addEventListener("click", () => { verNacional(b.dataset.k); $(".es-nat").scrollIntoView({ behavior: "smooth", block: "center" }); }));
  verNacional("pib_anual");

  /* ==========================================================================
     Explorador territorial
     ========================================================================== */
  let nivel = "ccaa", ind = "paro", foco = null, sel = null;   // foco: comunidad ampliada · sel: territorio elegido
  const indSeg = $("#es-ind");
  const pintarIndicadores = () => {
    indSeg.innerHTML = Object.entries(IND).map(([k, m]) => `<button data-v="${k}" aria-pressed="${k === ind}"${m.niveles.includes(nivel) ? "" : " disabled"}>${m.corto}</button>`).join("");
    indSeg.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { ind = b.dataset.v; pintarIndicadores(); actualizar(); }));
  };
  F_seg($("#es-nivel"), (v) => { nivel = v; if (!IND[ind].niveles.includes(nivel)) ind = "paro"; pintarIndicadores(); actualizar(); });
  pintarIndicadores();

  const topo = await G.get("https://cdn.jsdelivr.net/npm/es-atlas@0.6.0/es/provinces.json");
  const fProv = topojson.feature(topo, topo.objects.provinces).features.filter((f) => porCod.prov[f.id]);
  const fCcaa = topojson.feature(topo, topo.objects.autonomous_regions).features.filter((f) => porCod.ccaa[f.id]);
  const svg = d3.select("#es-map"), tip = $("#es-tip");
  const gZoom = svg.append("g"), gFill = gZoom.append("g"), gLines = gZoom.append("g").attr("class", "es-lines");
  let path, proj, W = 0, H = 0;

  const territorios = () => (nivel === "ccaa" && !foco ? CC : foco ? PR.filter((p) => p.ccaa === foco) : PR);
  const valor = (t, k = ind) => ult(t[k])?.v;

  function dibujar() {
    W = $(".es-map-wrap").clientWidth; H = Math.round(Math.min(W * 0.8, 640));
    svg.attr("viewBox", `0 0 ${W} ${H}`).attr("height", H);
    proj = d3.geoConicConformalSpain().fitExtent([[10, 10], [W - 10, H - 10]], { type: "FeatureCollection", features: fProv });
    path = d3.geoPath(proj);
    gFill.selectAll("path").remove(); gLines.selectAll("*").remove();
    gFill.selectAll("path.pv").data(fProv, (f) => f.id).join("path").attr("class", "pv").attr("d", path)
      .style("--i", (f, i) => i).on("pointermove", mover).on("pointerleave", () => tip.classList.remove("on")).on("click", (e, f) => elegir(f));
    gFill.selectAll("path.cc").data(fCcaa, (f) => f.id).join("path").attr("class", "cc").attr("d", path)
      .on("pointermove", mover).on("pointerleave", () => tip.classList.remove("on")).on("click", (e, f) => elegir(f));
    gLines.append("path").attr("class", "comp").attr("d", proj.getCompositionBorders());
    actualizar(false);
  }

  function escala(lista) {
    const vals = lista.map((t) => valor(t)).filter((v) => v != null);
    const [a, b] = d3.extent(vals);
    const s = d3.scaleSequential(d3.interpolateRgb("#1b1f26", "#eceae4")).domain(ind === "pob" ? [Math.sqrt(a), Math.sqrt(b)] : [a, b]);
    return { color: (v) => (v == null ? "url(#es-hatch)" : s(ind === "pob" ? Math.sqrt(v) : v)), min: a, max: b };
  }

  function actualizar(anim = true) {
    const ccaaVista = nivel === "ccaa" && !foco;
    const lista = territorios(), esc = escala(lista), dur = anim ? 650 : 0;
    $("#es-reset").hidden = !foco;
    svg.classed("lvl-ccaa", ccaaVista).classed("lvl-prov", !ccaaVista);
    gFill.selectAll("path.cc").transition().duration(dur).style("fill", (f) => (ccaaVista ? esc.color(valor(porCod.ccaa[f.id])) : "transparent"))
      .style("opacity", (f) => (foco && f.id !== foco ? 0.25 : 1));
    gFill.selectAll("path.pv").transition().duration(dur).style("fill", (f) => {
      const p = porCod.prov[f.id];
      if (ccaaVista) return "transparent";
      if (foco && p.ccaa !== foco) return "#0c0e11";
      return esc.color(valor(p));
    });
    marcarSeleccion();
    leyenda(esc); ranking(lista);
    if (!sel) panelGeneral(lista);
  }

  function marcarSeleccion() {
    gFill.selectAll("path.cc").classed("sel", (f) => sel?.nivel === "ccaa" && f.id === sel.code);
    gFill.selectAll("path.pv").classed("sel", (f) => sel?.nivel === "prov" && f.id === sel.code);
  }

  function leyenda(esc) {
    const m = IND[ind];
    $("#es-legend").innerHTML = esc.min == null ? "" : `<span>${m.n}</span><div class="bar"></div><div class="ends"><em>${m.fmt(esc.min)}</em><em>${m.fmt(esc.max)}</em></div>`;
  }

  function mover(e, f) {
    const t = d3.select(this).classed("cc") ? porCod.ccaa[f.id] : porCod.prov[f.id];
    if (!t) return;
    const u = ult(t[ind]), [x, y] = d3.pointer(e, $(".es-map-wrap"));
    tip.innerHTML = `<div class="d">${nombreTipo(t)}</div><div class="r"><span>${G.esc(t.nombre)}</span><b>${u ? IND[ind].fmt(u.v) : "sin dato"}</b></div>${u ? `<div class="d">${fmtP(u.p)}</div>` : ""}`;
    tip.style.left = Math.min(x + 16, W - 200) + "px"; tip.style.top = y + 12 + "px"; tip.classList.add("on");
  }

  function zoomA(feature) {
    const t = d3.transition().duration(800).ease(d3.easeCubicInOut);
    if (!feature) { gZoom.transition(t).attr("transform", "translate(0,0) scale(1)"); return; }
    const [[x0, y0], [x1, y1]] = path.bounds(feature), k = Math.min(6, 0.82 / Math.max((x1 - x0) / W, (y1 - y0) / H));
    gZoom.transition(t).attr("transform", `translate(${W / 2 - k * (x0 + x1) / 2},${H / 2 - k * (y0 + y1) / 2}) scale(${k})`);
  }

  function elegir(f) {
    const esCcaa = nivel === "ccaa" && !foco;
    if (esCcaa) {
      const c = porCod.ccaa[f.id]; foco = c.code; sel = c;
      zoomA(fCcaa.find((x) => x.id === c.code));
    } else {
      const p = porCod.prov[f.id];
      if (foco && p.ccaa !== foco) { foco = p.ccaa; zoomA(fCcaa.find((x) => x.id === foco)); }
      sel = p;
    }
    actualizar(); panelTerritorio(sel);
  }
  $("#es-reset").addEventListener("click", () => { foco = null; sel = null; zoomA(null); actualizar(); });

  /* ---------- Panel lateral ---------- */
  const side = $("#es-side");
  const animarPanel = (html) => { side.classList.remove("in"); side.innerHTML = html; void side.offsetWidth; side.classList.add("in"); };

  function panelGeneral(lista) {
    const m = IND[ind], orden = lista.filter((t) => valor(t) != null).sort((a, b) => valor(b) - valor(a));
    const nat = ind === "pob" ? null : ult(ind === "crec" ? N.crec : N[ind]);
    animarPanel(`<span class="eyebrow"><b>●</b> ${foco ? G.esc(porCod.ccaa[foco].nombre) : "España"}</span>
      <h3 class="es-side-t">${m.n}</h3>
      ${nat ? `<div class="learn-v">${m.fmt(nat.v)}<em>España · ${fmtP(nat.p)}</em></div>` : ""}
      <p class="es-side-q">${m.que}</p>
      ${orden.length ? `<div class="es-extremos"><div><span>Más alto</span><b>${G.esc(orden[0].nombre)}</b><em>${m.fmt(valor(orden[0]))}</em></div>
        <div><span>Más bajo</span><b>${G.esc(orden.at(-1).nombre)}</b><em>${m.fmt(valor(orden.at(-1)))}</em></div></div>` : ""}
      <p class="es-side-hint">Pulsa una ${nivel === "ccaa" && !foco ? "comunidad" : "provincia"} en el mapa para ver su ficha y quién gobierna.</p>`);
  }

  function panelTerritorio(t) {
    const esProv = t.nivel === "prov", ref = (esProv ? "P" : "C") + t.code;
    const cargos = esProv
      ? [[cargoDip(t), t.diputacion], [`Alcaldía de ${t.capital}`, t.alcalde]]
      : [[t.code === "18" || t.code === "19" ? "Presidencia de la ciudad" : "Presidencia autonómica", t.presidente]];
    const lista = esProv ? PR : CC;
    const filas = Object.entries(IND).filter(([k]) => t[k]?.length).map(([k, m]) => {
      const u = ult(t[k]), orden = lista.filter((x) => valor(x, k) != null).sort((a, b) => valor(b, k) - valor(a, k));
      const pos = orden.findIndex((x) => x.code === t.code) + 1;
      // Diferencia con España solo para el mismo periodo (p. ej., el IPC nacional adelantado sale antes que el regional)
      const natMismo = k === "pob" ? null : (k === "crec" ? N.crec : N[k])?.find((d) => d[0] === u.p);
      const dif = natMismo ? u.v - natMismo[1] : null;
      return `<div class="es-row${k === ind ? " on" : ""}"><span class="k">${m.corto}</span><b>${m.fmt(u.v)}</b>
        <em>${fmtP(u.p)}${pos ? ` · ${pos}.º de ${orden.length}` : ""}${dif != null && Math.abs(dif) > 1e-9 ? ` · ${dif > 0 ? "+" : "−"}${G.fmt(Math.abs(dif), k === "pibpc" ? 0 : 1)}${k === "pibpc" ? " €" : " p.p."} vs. España` : ""}</em></div>`;
    }).join("");
    const sparks = [["paro", "Paro, últimos trimestres"], ["ipc", "Inflación, últimos meses"]].filter(([k]) => t[k]?.length > 3)
      .map(([k, l]) => `<div class="es-spark"><span>${l}</span>${G.spark(t[k].slice(-24).map((d) => d[1]), 240, 36, "var(--ink-2)")}</div>`).join("");
    const provs = !esProv && t.provincias.length > 1 ? `<div class="es-provs"><span class="k">Provincias</span>${t.provincias.map((c) => `<button data-p="${c}">${G.esc(porCod.prov[c].nombre)}</button>`).join("")}</div>` : "";
    animarPanel(`<span class="eyebrow"><b>●</b> ${nombreTipo(t)}${esProv ? ` · ${G.esc(porCod.ccaa[t.ccaa].nombre)}` : ""}</span>
      <h3 class="es-side-t">${G.esc(t.nombre)}</h3>${esProv ? `<p class="es-cap">Capital: ${G.esc(t.capital)}</p>` : ""}
      <div class="es-gov">${cargos.map(([rol, c]) => `<div><span>${rol}</span><b>${c ? G.esc(c.nombre) : "Sin dato en Wikidata"}</b>${c?.desde ? `<em>desde ${G.desde(c.desde, "short")}</em>` : ""}${c?.wikidata ? `<a href="https://www.wikidata.org/wiki/${c.wikidata}" target="_blank" rel="noopener" aria-label="Ver en Wikidata">↗</a>` : ""}</div>`).join("")}</div>
      <div class="es-rows">${filas}</div>${sparks}${provs}
      <a class="btn primary wide" href="dossier.html?tipo=region&ref=${ref}">Informe detallado de ${G.esc(t.nombre)} <span class="arr">→</span></a>`);
    side.querySelectorAll("[data-p]").forEach((b) => b.addEventListener("click", () => { sel = porCod.prov[b.dataset.p]; if (nivel === "ccaa") { nivel = "prov"; $("#es-nivel [data-v=prov]").click(); } actualizar(); panelTerritorio(sel); }));
  }

  /* ---------- Ranking ---------- */
  function ranking(lista) {
    const m = IND[ind], orden = lista.filter((t) => valor(t) != null).sort((a, b) => valor(b) - valor(a));
    const max = d3.max(orden, (t) => Math.abs(valor(t))) || 1;
    const per = [...new Set(orden.map((t) => ult(t[ind]).p))];
    $("#es-rank-t").textContent = `${m.n} · ${foco ? porCod.ccaa[foco].nombre : nivel === "ccaa" ? "por comunidades" : "por provincias"}`;
    $("#es-rank-p").textContent = `${per.map(fmtP).join(", ")} · ${m.src}`;
    $("#es-rank").innerHTML = orden.map((t, i) => `<button class="es-rk${sel?.code === t.code && sel?.nivel === t.nivel ? " on" : ""}" data-c="${t.code}" data-n="${t.nivel}" style="--w:${(Math.abs(valor(t)) / max) * 100}%;--i:${i}">
      <span class="i">${i + 1}</span><span class="t">${G.esc(t.nombre)}</span><span class="b"><i></i></span><b>${m.fmt(valor(t))}</b></button>`).join("");
    $("#es-rank").querySelectorAll(".es-rk").forEach((b) => b.addEventListener("click", () => {
      const f = (b.dataset.n === "ccaa" ? fCcaa : fProv).find((x) => x.id === b.dataset.c);
      if (f) elegir(f);
    }));
  }

  // Patrón para territorios sin dato
  svg.append("defs").html('<pattern id="es-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#0d0f13"/><line x1="0" y1="0" x2="0" y2="6" stroke="#262a31" stroke-width="2"/></pattern>');
  dibujar();
  new ResizeObserver(() => { if ($(".es-map-wrap").clientWidth !== W) { dibujar(); if (foco) zoomA(fCcaa.find((x) => x.id === foco)); } }).observe($(".es-map-wrap"));
  if (location.hash.startsWith("#P") || location.hash.startsWith("#C")) {   // enlace directo a un territorio
    const cod = location.hash.slice(2), f = (location.hash[1] === "C" ? fCcaa : fProv).find((x) => x.id === cod);
    if (f) { if (location.hash[1] === "P") $("#es-nivel [data-v=prov]").click(); elegir(f); $("#territorios").scrollIntoView(); }
  }
});

/* Control segmentado sencillo (sin depender de formularios.js) */
function F_seg(el, onChange) {
  const btns = [...el.querySelectorAll("button")];
  btns.forEach((b) => b.addEventListener("click", () => { btns.forEach((x) => x.setAttribute("aria-pressed", x === b)); onChange(b.dataset.v); }));
}
