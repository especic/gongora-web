/* ==========================================================================
   MAPA DE LA WEB — sistema orbital en gris
   G.sistema(contenedor, { mini, panel }) dibuja toda la web como un sistema:
   el núcleo es Góngora; cada sección es un planeta y sus apartados, satélites.
   Se gira arrastrando; al pasar por encima se detiene y muestra su contenido.
   ========================================================================== */
(() => {
  const SECCIONES = [
    { k: "terminal", n: "Terminal", h: "terminal.html", d: "Divisas, bolsas, bonos, materias primas y cripto en una pantalla, con la curva de tipos y la matriz de cruces.",
      s: [["Cotizaciones", "terminal.html#main"], ["Curva de tipos", "terminal.html#curve"], ["Divisas", "terminal.html#fxm"]] },
    { k: "espana", n: "España", h: "espana.html", d: "PIB, paro e inflación de España, sus 17 comunidades y sus 50 provincias, con quién gobierna en cada una.",
      s: [["Indicadores nacionales", "espana.html#es-kpis"], ["Explorador territorial", "espana.html#territorios"], ["Cómo leer los datos", "espana.html#aprender"]] },
    { k: "mapa", n: "Mundo", h: "mapa.html", d: "Más de veinte indicadores del Banco Mundial para 200 países, con línea temporal y ficha de cada país.",
      s: [["Mapa de indicadores", "mapa.html#map"], ["Distribución", "mapa.html#dist"]] },
    { k: "transporte", n: "Transporte", h: "transporte.html", d: "Todos los aviones en vuelo y el tráfico diario de los estrechos marítimos que mueven el comercio mundial.",
      s: [["Aviones en vuelo", "transporte.html#aviones"], ["Estrechos marítimos", "transporte.html#barcos"]] },
    { k: "laboratorio", n: "Laboratorio", h: "laboratorio.html", d: "Diseña una estrategia con reglas y pruébala contra décadas de datos históricos.",
      s: [["Reglas de entrada", "laboratorio.html#entry"], ["Resultados", "laboratorio.html#r-kpis"], ["Código", "laboratorio.html#code-box"]] },
    { k: "datos", n: "Datos", h: "datos.html", d: "Más de 200 series oficiales para comparar, transformar, correlacionar y descargar.",
      s: [["Catálogo", "datos.html#list"], ["Correlaciones", "datos.html#corr"], ["Muro de percentiles", "datos.html#wall"]] },
    { k: "informes", n: "Informes", h: "informes/index.html", d: "El informe semanal y la agenda de investigación.",
      s: [["Archivo", "informes/index.html#archive"]] },
    { k: "socios", n: "Socios", h: "socios.html", d: "Cuenta gratuita con informes detallados de cualquier país, región o activo, y tu propia biblioteca.",
      s: [["Hazte socio", "socios.html"], ["Mi cuenta", "cuenta.html"], ["Nuevo informe", "cuenta.html#nuevo"]] },
    { k: "contacto", n: "Contacto", h: "contacto.html", d: "Escríbeme directamente, o cuéntame qué necesita tu institución.",
      s: [["Mensaje", "contacto.html"], ["Para instituciones", "contacto.html#instituciones"], ["Privacidad", "privacidad.html"]] },
  ];
  G.SECCIONES = SECCIONES;

  G.sistema = (raiz, o = {}) => {
    if (!raiz || !window.d3) return;
    const quieto = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const RAIZ = document.documentElement.dataset.root || "";
    const url = (h) => RAIZ + h;
    const svg = d3.select(raiz).append("svg").attr("class", "sis").attr("role", "group").attr("aria-label", "Mapa de la web: secciones y apartados");
    const defs = svg.append("defs");
    defs.html(`
      <radialGradient id="sis-planeta" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#fbfaf7"/><stop offset=".45" stop-color="#a9adb5"/><stop offset="1" stop-color="#1c1f25"/></radialGradient>
      <radialGradient id="sis-nucleo" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ffffff"/><stop offset=".25" stop-color="#e9e7e1"/><stop offset=".6" stop-color="rgba(200,204,212,.25)"/><stop offset="1" stop-color="rgba(200,204,212,0)"/></radialGradient>
      <filter id="sis-glow" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="6"/></filter>`);
    const gOrb = svg.append("g").attr("class", "orb"), gLin = svg.append("g").attr("class", "lin"), gObj = svg.append("g").attr("class", "obj");
    const nucleo = gObj.append("g").attr("class", "nuc").datum({ z: 0, nuc: true });
    nucleo.append("circle").attr("class", "halo").attr("fill", "url(#sis-nucleo)");
    nucleo.append("circle").attr("class", "core");
    nucleo.append("text").attr("class", "nuc-t").attr("text-anchor", "middle").text("GÓNGORA");
    nucleo.append("text").attr("class", "nuc-s").attr("text-anchor", "middle").text("Research");

    const datos = SECCIONES.map((s, i) => ({ ...s, i, a0: (i / SECCIONES.length) * Math.PI * 2, sub: s.s.map(([n, h], j) => ({ n, h, j, m: s.s.length })) }));
    const lineas = gLin.selectAll("line.r").data(datos).join("line").attr("class", "r");
    const subLin = gLin.selectAll("g.sl").data(datos).join("g").attr("class", "sl");
    subLin.selectAll("line").data((d) => d.sub).join("line");
    const planetas = gObj.selectAll("a.pl").data(datos).join("a").attr("class", "pl").attr("href", (d) => url(d.h)).attr("aria-label", (d) => `${d.n}: ${d.d}`);
    planetas.append("circle").attr("class", "glow").attr("filter", "url(#sis-glow)");
    planetas.append("circle").attr("class", "body").attr("fill", "url(#sis-planeta)");
    planetas.filter((d) => d.k === "mapa" || d.k === "espana").append("ellipse").attr("class", "ring");
    planetas.append("text").attr("class", "idx").text((d) => String(d.i + 1).padStart(2, "0"));
    planetas.append("text").attr("class", "lbl").text((d) => d.n);
    const satelites = gObj.selectAll("g.sats").data(datos).join("g").attr("class", "sats");
    const sat = satelites.selectAll("a.st").data((d) => d.sub).join("a").attr("class", "st").attr("href", (d) => url(d.h)).attr("aria-label", (d) => d.n);
    sat.append("circle");
    sat.append("text").text((d) => d.n);
    const orbita = gOrb.append("ellipse").attr("class", "o1");
    gOrb.append("ellipse").attr("class", "o2");
    gOrb.append("ellipse").attr("class", "o3");

    let ultimaFirma = "", W = 0, H = 0, cx = 0, cy = 0, R = 0, tilt = 0.36, rot = quieto ? 0.35 : 0, vel = quieto ? 0 : 0.00004, objetivo = vel, foco = null, fijo = null, arrastre = null, t0 = performance.now();
    function medir() {
      W = raiz.clientWidth; H = raiz.clientHeight || Math.round(W * 0.6);
      svg.attr("viewBox", `0 0 ${W} ${H}`).attr("width", W).attr("height", H);
      cx = W * (o.cx ?? 0.5); cy = H * (o.cy ?? 0.52);
      R = Math.min(W * (o.r ?? (o.mini ? 0.40 : 0.36)), H * 1.05); tilt = W < 640 ? 0.5 : 0.36;
      orbita.attr("cx", cx).attr("cy", cy).attr("rx", R).attr("ry", R * tilt);
      gOrb.select(".o2").attr("cx", cx).attr("cy", cy).attr("rx", R * 0.55).attr("ry", R * 0.55 * tilt);
      gOrb.select(".o3").attr("cx", cx).attr("cy", cy).attr("rx", R * 1.32).attr("ry", R * 1.32 * tilt);
      const rn = Math.max(16, Math.min(34, R * 0.1));
      nucleo.select(".halo").attr("cx", cx).attr("cy", cy).attr("r", rn * 2.8);
      nucleo.select(".core").attr("cx", cx).attr("cy", cy).attr("r", rn);
      nucleo.select(".nuc-t").attr("x", cx).attr("y", cy + rn + 22);
      nucleo.select(".nuc-s").attr("x", cx).attr("y", cy + rn + 38);
    }
    function pos(d) {
      const a = d.a0 + rot, z = Math.sin(a);
      return { x: cx + R * Math.cos(a), y: cy + R * tilt * z, z, k: 0.72 + 0.38 * ((z + 1) / 2) };
    }
    function cuadro(t) {
      const dt = Math.min(64, t - t0); t0 = t;
      vel += (objetivo - vel) * 0.06;
      if (!arrastre) rot += vel * dt;
      const rp = Math.max(9, Math.min(17, R * 0.045));
      datos.forEach((d) => { Object.assign(d, pos(d)); d.r = rp * d.k; });
      planetas.attr("transform", (d) => `translate(${d.x},${d.y})`).style("--k", (d) => d.k)
        .classed("on", (d) => foco === d || fijo === d).classed("dim", (d) => (foco || fijo) && foco !== d && fijo !== d);
      planetas.select(".body").attr("r", (d) => d.r);
      planetas.select(".glow").attr("r", (d) => d.r * 1.6);
      planetas.select(".ring").attr("rx", (d) => d.r * 2).attr("ry", (d) => d.r * 0.55).attr("transform", "rotate(-18)");
      planetas.select(".idx").attr("y", (d) => -d.r - 10).attr("text-anchor", "middle");
      planetas.select(".lbl").attr("y", (d) => d.r + 18).attr("text-anchor", "middle");
      lineas.attr("x1", cx).attr("y1", cy).attr("x2", (d) => d.x).attr("y2", (d) => d.y).classed("on", (d) => foco === d || fijo === d);
      // Satélites: abiertos alrededor del planeta activo; recogidos en los demás
      const giro = t * 0.00025;
      datos.forEach((d) => {
        const abierto = foco === d || fijo === d, rs = abierto ? d.r * 4.2 + 26 : d.r * 1.9;
        d.sub.forEach((s) => {
          const a = (s.j / s.m) * Math.PI * 2 + (abierto ? -Math.PI / 2 : giro * (1 + d.i * 0.08)) + (abierto ? 0 : d.i);
          const tx = d.x + rs * Math.cos(a), ty = d.y + rs * (abierto ? 0.62 : tilt) * Math.sin(a);
          s.x = s.x == null ? tx : s.x + (tx - s.x) * 0.16; s.y = s.y == null ? ty : s.y + (ty - s.y) * 0.16; s.ab = abierto; s.z = d.z;
        });
      });
      sat.attr("transform", (s) => `translate(${s.x},${s.y})`).classed("ab", (s) => s.ab);
      subLin.each(function (d) { d3.select(this).selectAll("line").attr("x1", d.x).attr("y1", d.y).attr("x2", (s) => s.x).attr("y2", (s) => s.y); }).classed("ab", (d) => foco === d || fijo === d);
      // Profundidad: lo de detrás se dibuja antes que el núcleo (solo se reordena si cambia, para no perder el foco)
      const capas = [[0, -1, nucleo.node()]];
      planetas.each(function (d) { capas.push([d.z, 0, this]); });
      satelites.each(function (d) { capas.push([d.z, 1, this]); });
      capas.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const firma = capas.map((c) => c[2].__data__?.k || "n").join(",") + capas.map((c) => c[1]).join("");
      if (firma !== ultimaFirma) { ultimaFirma = firma; capas.forEach(([, , n]) => gObj.node().appendChild(n)); }
      if (!quieto) requestAnimationFrame(cuadro);
    }
    function activar(d, fijar) {
      foco = d; if (fijar !== undefined) fijo = fijar ? d : null;
      objetivo = foco || fijo ? 0 : quieto ? 0 : 0.00004;
      o.panel?.(fijo || foco);
      if (quieto) cuadro(performance.now());
    }
    planetas.on("pointerenter", (e, d) => activar(d)).on("pointerleave", () => activar(null))
      .on("focus", (e, d) => activar(d, true))
      .on("click", (e, d) => { if (o.mini || fijo === d || e.pointerType === "mouse") return; e.preventDefault(); activar(d, true); });   // táctil: el primer toque muestra la ficha
    sat.on("pointerenter", function (e, s) { const d = datos.find((x) => x.sub.includes(s)); activar(d); })
      .on("pointerleave", () => activar(null));
    // Arrastrar para girar
    svg.on("pointerdown", (e) => { if (e.target.closest("a")) return; arrastre = { x: e.clientX, r: rot }; svg.classed("drag", true); })
      .on("click", (e) => { if (!e.target.closest("a") && !arrastre?.movido) { fijo = null; activar(null); } });
    addEventListener("pointermove", (e) => { if (!arrastre) return; const dx = e.clientX - arrastre.x; if (Math.abs(dx) > 3) arrastre.movido = true; rot = arrastre.r + dx * 0.006; if (quieto) cuadro(performance.now()); });
    addEventListener("pointerup", () => { if (!arrastre) return; setTimeout(() => (arrastre = null), 0); svg.classed("drag", false); });
    medir();
    new ResizeObserver(() => { medir(); if (quieto) cuadro(performance.now()); }).observe(raiz);
    requestAnimationFrame(cuadro);
    return { seleccionar: (k) => activar(datos.find((d) => d.k === k), true), datos };
  };
})();
