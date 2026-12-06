/* ==========================================================================
   INFORME DETALLADO
   dossier.html?tipo=pais&ref=ESP            país (Banco Mundial + Wikidata)
   dossier.html?tipo=region&ref=C13 | P28    comunidad o provincia de España (INE, Eurostat, Wikidata)
   dossier.html?tipo=activo&ref=fred:SP500   activo de mercado (FRED, BCE vía Frankfurter, Binance)
   Para socios: sin cuenta se ve el resumen y el resto queda difuminado.
   ========================================================================== */
(() => {
  const $ = (s) => document.querySelector(s);
  const q = new URLSearchParams(location.search);
  const TIPO = q.get("tipo"), REF = (q.get("ref") || "").slice(0, 80);
  const Y1 = new Date().getUTCFullYear();
  const INK = "#edeae3", GRIS = "#6f747d";

  /* ---------- Formatos ---------- */
  const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const fechaP = (p) => {
    let m = /^(\d{4})T(\d)$/.exec(p); if (m) return new Date(Date.UTC(+m[1], (m[2] - 1) * 3, 1));
    m = /^(\d{4})-(\d{2})$/.exec(p); if (m) return new Date(Date.UTC(+m[1], m[2] - 1, 1));
    return new Date(Date.UTC(+p, 0, 1));
  };
  const fmtP = (p) => {
    let m = /^(\d{4})T(\d)$/.exec(p); if (m) return `T${m[2]} ${m[1]}`;
    m = /^(\d{4})-(\d{2})$/.exec(p); if (m) return `${MES[m[2] - 1]} ${m[1]}`;
    return String(p);
  };
  const pct = (d = 1) => (v) => G.fmt(v, d) + " %";
  const usd = (v) => G.big(v) + " $";
  const dif = (v, d = 1, u = " p.p.") => `${v > 0 ? "+" : v < 0 ? "−" : ""}${G.fmt(Math.abs(v), d)}${u}`;
  const ordinal = (n, de) => `${n}.º de ${de}`;

  /* ---------- Piezas del informe ---------- */
  let nSec = 0;
  const indice = [];
  function kpis(lista) {
    $("#d-kpis").innerHTML = lista.map((k, i) => `<div class="dos-kpi" style="--i:${i}"><span class="l">${k.l}</span><b class="v" data-i="${i}">${k.fmt(k.v)}</b><span class="p">${k.sub || ""}</span>${k.spark ? `<span class="sp">${G.spark(k.spark, 120, 26, "var(--ink-3)")}</span>` : ""}</div>`).join("");
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
      lista.forEach((k, i) => { if (isFinite(k.v)) G.countTo($(`#d-kpis [data-i="${i}"]`), k.v, k.fmt, 1100); });
  }
  /** Una sección: gráfico + qué mide + cómo leerlo + cifras clave (+ banda comparativa opcional) */
  function seccion(s) {
    const id = "s" + ++nSec;
    indice.push([id, s.n]);
    const el = document.createElement("article");
    el.className = "dos-sec"; el.id = id;
    el.innerHTML = `<div class="dos-sec-h"><span class="n">${String(nSec).padStart(2, "0")}</span><h2>${G.esc(s.n)}</h2><span class="u">${G.esc(s.u || "")}</span></div>
      <div class="dos-sec-g">
        <div class="dos-plot"><div class="dos-chart"></div>${s.franja ? '<div class="dos-strip"></div>' : ""}<p class="dos-src">${G.esc(s.src || "")}</p></div>
        <aside class="dos-read">
          ${s.que ? `<h4>Qué mide</h4><p>${s.que}</p>` : ""}
          ${s.leer ? `<h4>Cómo leerlo</h4><p>${s.leer}</p>` : ""}
          <dl class="dos-stats">${(s.stats || []).filter(Boolean).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
        </aside>
      </div>`;
    $("#d-cuerpo").appendChild(el);
    const ch = el.querySelector(".dos-chart");
    if (s.dibujar) s.dibujar(ch);
    else if (s.series?.some((x) => x.data.length > 1)) G.lineChart(ch, { series: s.series, height: s.alto || 300, yFmt: s.yFmt, zero: s.zero, log: s.log });
    else ch.innerHTML = `<p class="empty">Sin serie histórica para este indicador.</p>`;
    if (s.franja) franja(el.querySelector(".dos-strip"), s.franja);
    return el;
  }
  /** Franja comparativa: todos los territorios o países en una línea, con el elegido resaltado */
  function franja(el, { items, actual, fmt, titulo }) {
    const v = items.filter((d) => d.v != null && isFinite(d.v));
    if (v.length < 3) return;
    const W = 600, H = 64, x = d3.scaleLinear().domain(d3.extent(v, (d) => d.v)).range([14, W - 14]).nice();
    const a = v.find((d) => d.k === actual), mn = d3.least(v, (d) => d.v), mx = d3.greatest(v, (d) => d.v);
    el.innerHTML = `<div class="dos-strip-t">${titulo}</div><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
      <line x1="14" x2="${W - 14}" y1="30" y2="30" class="ax"/>
      ${v.map((d) => `<circle cx="${x(d.v).toFixed(1)}" cy="30" r="${d.k === actual ? 0 : 3.2}" class="pt"><title>${G.esc(d.n)}: ${fmt(d.v)}</title></circle>`).join("")}
      ${a ? `<circle cx="${x(a.v)}" cy="30" r="7" class="me"/><line x1="${x(a.v)}" x2="${x(a.v)}" y1="8" y2="22" class="me-l"/>` : ""}
    </svg><div class="dos-strip-e"><span>${G.esc(mn.n)} · ${fmt(mn.v)}</span>${a ? `<b style="left:${(x(a.v) / W) * 100}%">${G.esc(a.n)} · ${fmt(a.v)}</b>` : ""}<span>${G.esc(mx.n)} · ${fmt(mx.v)}</span></div>`;
  }
  function pintarIndice() {
    if (indice.length < 3) return;
    $("#d-indice").hidden = false;
    $("#d-indice").innerHTML = `<span>En este informe</span>${indice.map(([id, n], i) => `<a href="#${id}"><em>${String(i + 1).padStart(2, "0")}</em>${G.esc(n)}</a>`).join("")}`;
  }
  function cargos(lista) {
    const v = lista.filter(([, c]) => c !== undefined);
    if (!v.length) return;
    $("#d-gov").hidden = false;
    $("#d-gov").innerHTML = v.map(([rol, c]) => `<div><span>${rol}</span><b>${c ? G.esc(c.nombre) : "Sin dato en Wikidata"}</b>${c?.desde ? `<em>desde ${G.desde(c.desde)}</em>` : "<em>&nbsp;</em>"}${c?.wikidata ? `<a href="https://www.wikidata.org/wiki/${c.wikidata}" target="_blank" rel="noopener" aria-label="Ver en Wikidata">↗</a>` : ""}</div>`).join("") +
      `<p class="dos-gov-src">Cargos en vigor según Wikidata, consultado cada día.</p>`;
  }
  function cabecera({ tipo, titulo, id, meta }) {
    document.title = `${titulo} · Informe detallado — Góngora Research`;
    $("#d-tipo").textContent = tipo; $("#d-id").textContent = id || "";
    $("#d-titulo").textContent = titulo; $("#d-meta").innerHTML = meta || "";
  }
  function error(msg) {
    cabecera({ tipo: "Informe detallado", titulo: "No se ha podido crear el informe." });
    $("#d-meta").innerHTML = `${G.esc(msg)} <a href="cuenta.html#nuevo">Elige otro</a>.`;
  }

  /* ==========================================================================
     PAÍS
     ========================================================================== */
  const PAIS = [
    { id: "NY.GDP.MKTP.KD.ZG", n: "Crecimiento del PIB real", u: "% anual", f: pct(1), mundo: true, zero: true,
      que: "Cuánto aumenta cada año la producción de bienes y servicios, descontando la subida de los precios.",
      leer: "Las economías avanzadas suelen crecer entre el 1 % y el 3 %; las emergentes, más deprisa, porque parten de niveles más bajos. Las caídas marcan recesiones." },
    { id: "NY.GDP.PCAP.CD", n: "PIB per cápita", u: "US$ corrientes", f: usd, mundo: true,
      que: "Producción anual dividida entre los habitantes, en dólares al tipo de cambio de cada año.",
      leer: "Es la medida más usada del nivel de vida medio. Al estar en dólares, también se mueve con el tipo de cambio." },
    { id: "NY.GDP.MKTP.CD", n: "PIB total", u: "US$ corrientes", f: usd,
      que: "Valor de todo lo que produce la economía en un año, en dólares corrientes.",
      leer: "Mide el tamaño de la economía, no la riqueza de sus habitantes: para eso está el PIB per cápita." },
    { id: "FP.CPI.TOTL.ZG", n: "Inflación", u: "IPC, % anual", f: pct(1), mundo: true, zero: true,
      que: "Subida media de los precios de consumo en un año.",
      leer: "La mayoría de bancos centrales buscan alrededor del 2 %. Una inflación muy alta reduce el poder de compra; una negativa (deflación) puede frenar el gasto." },
    { id: "SL.UEM.TOTL.ZS", n: "Desempleo", u: "% población activa (estimación OIT)", f: pct(1), mundo: true,
      que: "Porcentaje de las personas que quieren trabajar y no encuentran empleo.",
      leer: "La Organización Internacional del Trabajo armoniza la definición para poder comparar países." },
    { id: "GC.DOD.TOTL.GD.ZS", n: "Deuda del gobierno central", u: "% del PIB", f: pct(1),
      que: "Lo que debe el gobierno central, en proporción al PIB de un año.",
      leer: "No incluye siempre a regiones y ayuntamientos, por eso puede diferir de otras cifras de deuda pública. Muchos países no la publican cada año." },
    { id: "BN.CAB.XOKA.GD.ZS", n: "Cuenta corriente", u: "saldo, % del PIB", f: pct(1), zero: true,
      que: "Diferencia entre lo que el país ingresa del exterior (exportaciones, rentas) y lo que paga.",
      leer: "Un superávit indica que el país ahorra más de lo que invierte y presta al resto del mundo; un déficit, que se financia desde fuera." },
    { id: "NE.EXP.GNFS.ZS", n: "Exportaciones", u: "bienes y servicios, % del PIB", f: pct(1), mundo: true,
      que: "Ventas al exterior en proporción a la economía.",
      leer: "Los países pequeños y muy abiertos al comercio suelen tener porcentajes más altos." },
    { id: "SP.POP.TOTL", n: "Población", u: "habitantes", f: (v) => G.big(v),
      que: "Personas residentes a mitad de año.", leer: "El crecimiento de la población influye en el del PIB: por eso conviene mirar también el PIB per cápita." },
    { id: "SP.DYN.LE00.IN", n: "Esperanza de vida", u: "años al nacer", f: (v) => G.fmt(v, 1) + " años", mundo: true,
      que: "Años que viviría de media un recién nacido si se mantuvieran las condiciones de mortalidad actuales.",
      leer: "Resume salud, nutrición y servicios públicos. Las caídas puntuales suelen deberse a epidemias o conflictos." },
  ];
  const REG = [["Europe", "Europa y Asia Central"], ["East Asia", "Asia oriental y Pacífico"], ["Latin", "América Latina y Caribe"], ["Middle East", "Oriente Medio y Norte de África"], ["North America", "Norteamérica"], ["South Asia", "Asia meridional"], ["Sub-Saharan", "África subsahariana"]];
  const INC = [["High", "Renta alta"], ["Upper middle", "Renta media-alta"], ["Lower middle", "Renta media-baja"], ["Low", "Renta baja"]];
  const tr = (arr, s) => (arr.find(([k]) => (s || "").startsWith(k)) || [, s || "—"])[1];

  async function informePais(iso) {
    const REAL = new Set(Object.values(window.ISO_N3 || {}));
    if (!/^[A-Z]{3}$/.test(iso) || !REAL.has(iso)) return error("No reconocemos ese país.");
    const [meta, filas, lideres] = await Promise.all([
      G.get(`https://api.worldbank.org/v2/country/${iso}?format=json`).then((j) => j[1]?.[0]),
      G.get(`https://api.worldbank.org/v2/country/${iso};WLD/indicator/${PAIS.map((p) => p.id).join(";")}?source=2&format=json&date=1990:${Y1}&per_page=20000`).then((j) => j[1] || []),
      G.get("datos/mundo/lideres.json").then((j) => j.paises?.[iso]).catch(() => null),
    ]);
    if (!meta) return error("El Banco Mundial no tiene datos de ese país ahora mismo.");
    const nombre = G.regionName(meta.iso2Code, meta.name);
    const serie = (id, pais) => filas.filter((r) => r.indicator.id === id && r.countryiso3code === pais && r.value != null).map((r) => [new Date(Date.UTC(+r.date, 0, 1)), r.value, +r.date]).sort((a, b) => a[0] - b[0]);
    cabecera({ tipo: "Informe de país", titulo: nombre, id: iso,
      meta: `${tr(REG, meta.region?.value)} · ${tr(INC, meta.incomeLevel?.value)}${meta.capitalCity ? ` · Capital: ${G.esc(meta.capitalCity)}` : ""} · Datos del Banco Mundial (Indicadores del Desarrollo Mundial)` });
    cargos(lideres === null ? [] : [["Jefatura del Estado", lideres?.jefe_estado ?? null], ["Jefatura del Gobierno", lideres?.jefe_gobierno ?? null]]);

    const S = Object.fromEntries(PAIS.map((p) => [p.id, serie(p.id, iso)]));
    const k = (id, l) => { const s = S[id]; return s.length ? { l, v: s.at(-1)[1], fmt: PAIS.find((p) => p.id === id).f, sub: String(s.at(-1)[2]), spark: s.slice(-15).map((d) => d[1]) } : null; };
    kpis([k("NY.GDP.MKTP.CD", "PIB"), k("NY.GDP.PCAP.CD", "PIB per cápita"), k("NY.GDP.MKTP.KD.ZG", "Crecimiento"), k("FP.CPI.TOTL.ZG", "Inflación"), k("SL.UEM.TOTL.ZS", "Desempleo"), k("SP.POP.TOTL", "Población")].filter(Boolean));

    const secs = [];
    PAIS.forEach((p) => {
      const s = S[p.id]; if (!s.length) return;
      const w = p.mundo ? serie(p.id, "WLD").filter((d) => d[0] >= s[0][0]) : [];
      const last = s.at(-1), hace10 = s.find((d) => d[2] === last[2] - 10);
      const mx = d3.greatest(s, (d) => d[1]), mn = d3.least(s, (d) => d[1]);
      const wl = w.find((d) => d[2] === last[2]);
      secs.push([p, seccion({
        n: p.n, u: p.u, que: p.que, leer: p.leer, zero: p.zero, yFmt: p.f, src: `Banco Mundial · ${p.id}`,
        series: [{ name: nombre, color: INK, data: s, area: !p.zero, width: 1.8 }, ...(w.length ? [{ name: "Mundo", color: GRIS, data: w, dash: "4 3", width: 1.3 }] : [])],
        stats: [["Último dato", `${p.f(last[1])} <em>${last[2]}</em>`],
          hace10 && ["Hace 10 años", `${p.f(hace10[1])} <em>${hace10[2]}</em>`],
          ["Máximo desde " + s[0][2], `${p.f(mx[1])} <em>${mx[2]}</em>`], ["Mínimo desde " + s[0][2], `${p.f(mn[1])} <em>${mn[2]}</em>`],
          wl && ["Media mundial", `${p.f(wl[1])} <em>${wl[2]}</em>`]],
        franja: null,
      })]);
    });
    pintarIndice();
    // Puesto mundial de cada indicador (se completa en segundo plano)
    secs.forEach(([p, el]) => G.wb(p.id, "all", "mrnev=1").then((rows) => {
      const v = rows.filter((r) => REAL.has(r.countryiso3code)).map((r) => ({ k: r.countryiso3code, n: G.regionName(r.country.id, r.country.value), v: r.value, y: r.date }));
      const orden = [...v].sort((a, b) => b.v - a.v), i = orden.findIndex((r) => r.k === iso);
      if (i >= 0) el.querySelector(".dos-stats").insertAdjacentHTML("afterbegin", `<div><dt>Puesto mundial</dt><dd>${ordinal(i + 1, orden.length)} <em>países y territorios, de mayor a menor</em></dd></div>`);
      const plot = el.querySelector(".dos-plot"), d = document.createElement("div"); d.className = "dos-strip"; plot.insertBefore(d, plot.querySelector(".dos-src"));
      franja(d, { items: v, actual: iso, fmt: p.f, titulo: `${nombre} frente al resto de países y territorios · último dato de cada uno` });
    }).catch(() => {}));
    return { titulo: nombre };
  }

  /* ==========================================================================
     REGIÓN DE ESPAÑA
     ========================================================================== */
  const IND = {
    paro: { n: "Tasa de paro", fmt: pct(1), src: "INE · Encuesta de Población Activa", malo: "alto",
      que: "Porcentaje de la población activa —quienes trabajan o buscan trabajo— que no tiene empleo.",
      leer: "Sale de una encuesta trimestral a hogares (EPA). No es lo mismo que el paro registrado en las oficinas de empleo, que se publica cada mes." },
    pibpc: { n: "PIB per cápita", fmt: (v) => G.fmt(v, 0) + " €", src: "INE · Contabilidad Regional de España", malo: "bajo",
      que: "Valor de todo lo que se produce en un año dividido entre los habitantes, a precios corrientes.",
      leer: "Permite comparar territorios de distinto tamaño. No mide cómo se reparte la riqueza ni el coste de la vida, que también varía entre regiones." },
    crec: { n: "Crecimiento real del PIB", fmt: (v) => G.pct(v, 1), src: "INE · Contabilidad Regional (volumen encadenado)", malo: "bajo", zero: true,
      que: "Variación anual del PIB descontando la subida de los precios.", leer: "Indica si de verdad se produce más que el año anterior. El INE lo publica por comunidades, no por provincias." },
    ipc: { n: "Inflación (IPC anual)", fmt: pct(1), src: "INE · Índice de Precios de Consumo", malo: "alto", zero: true,
      que: "Cuánto han subido los precios de una cesta de consumo típica respecto al mismo mes del año anterior.",
      leer: "El Banco Central Europeo busca un 2 % a medio plazo para toda la zona euro; las diferencias entre territorios suelen ser pequeñas." },
    actividad: { n: "Tasa de actividad", fmt: pct(1), src: "INE · Encuesta de Población Activa", malo: "bajo",
      que: "Porcentaje de las personas de 16 o más años que trabajan o buscan trabajo.",
      leer: "Una tasa baja puede deberse a una población envejecida o a muchos estudiantes, no solo a falta de empleo." },
    empleo: { n: "Tasa de empleo", fmt: pct(1), src: "INE · Encuesta de Población Activa", malo: "bajo",
      que: "Porcentaje de las personas de 16 o más años que tienen trabajo.", leer: "Combina actividad y paro: sube cuando más gente trabaja, aunque el paro no cambie." },
    pob: { n: "Población", fmt: (v) => G.fmt(v, 0), src: "Eurostat a partir del INE (1 de enero)", malo: null,
      que: "Personas residentes a 1 de enero.", leer: "Ayuda a poner en contexto el resto de cifras: un mismo PIB no significa lo mismo con más o menos habitantes." },
  };
  const tipoTerr = (t) => (["18", "19"].includes(t.code) && t.nivel === "ccaa") || (["51", "52"].includes(t.code) && t.nivel === "prov") ? "Ciudad autónoma" : t.nivel === "ccaa" ? "Comunidad autónoma" : "Provincia";
  const cargoDip = (p) => (["35", "38"].includes(p.code) ? "Presidencia del cabildo" : p.code === "07" ? "Presidencia del consell" : ["51", "52"].includes(p.code) ? "Presidencia de la ciudad" : "Presidencia de la diputación");

  async function informeRegion(ref) {
    const m = /^([CP])(\d{2})$/.exec(ref);
    if (!m) return error("No reconocemos ese territorio.");
    const D = await G.get("datos/espana/espana.json");
    const N = D.nacional, CC = D.ccaa.map((c) => ({ ...c, nivel: "ccaa" })), PR = D.provincias.map((p) => ({ ...p, nivel: "prov" }));
    const grupo = m[1] === "C" ? CC : PR, t = grupo.find((x) => x.code === m[2]);
    if (!t) return error("No reconocemos ese territorio.");
    const madre = t.nivel === "prov" ? CC.find((c) => c.code === t.ccaa) : null;
    const tipo = tipoTerr(t);
    cabecera({ tipo: `Informe · ${tipo}`, titulo: t.nombre, id: t.iso,
      meta: `${madre ? `Provincia de ${G.esc(madre.nombre)} · Capital: ${G.esc(t.capital)} · ` : ""}Datos del INE y Eurostat, comprobados el ${new Date(D.actualizado).toLocaleDateString("es-ES", { dateStyle: "long" })}` });
    cargos(t.nivel === "ccaa" ? [[["18", "19"].includes(t.code) ? "Presidencia de la ciudad" : "Presidencia autonómica", t.presidente ?? null]]
      : [[cargoDip(t), t.diputacion ?? null], [`Alcaldía de ${t.capital}`, t.alcalde ?? null], ...(madre && madre.provincias.length > 1 ? [["Presidencia autonómica", madre.presidente ?? null]] : [])]);

    const ult = (s) => (s?.length ? s.at(-1) : null);
    const claves = Object.keys(IND).filter((k) => t[k]?.length);
    kpis(claves.slice(0, 6).map((k) => ({ l: IND[k].n, v: ult(t[k])[1], fmt: IND[k].fmt, sub: fmtP(ult(t[k])[0]), spark: t[k].length > 2 ? t[k].map((d) => d[1]) : null })));

    claves.forEach((k) => {
      const I = IND[k], s = t[k].map(([p, v]) => [fechaP(p), v]), u = ult(t[k]);
      const natS = k === "pob" ? null : N[k];
      const nat = natS ? natS.filter(([p]) => fechaP(p) >= s[0][0]).map(([p, v]) => [fechaP(p), v]) : [];
      const natMismo = natS?.find((d) => d[0] === u[0]);
      const pares = grupo.filter((x) => x[k]?.length && ult(x[k])[0] === u[0]);
      const orden = [...pares].sort((a, b) => ult(b[k])[1] - ult(a[k])[1]), pos = orden.findIndex((x) => x.code === t.code) + 1;
      const antes = t[k].length > 1 ? t[k][0] : null;
      seccion({
        n: I.n, u: fmtP(u[0]), que: I.que, leer: I.leer, zero: I.zero, yFmt: I.fmt, src: I.src,
        series: [{ name: t.nombre, color: INK, data: s, area: !I.zero, width: 1.8 }, ...(nat.length > 1 ? [{ name: "España", color: GRIS, data: nat, dash: "4 3", width: 1.3 }] : [])],
        stats: [["Último dato", `${I.fmt(u[1])} <em>${fmtP(u[0])}</em>`],
          pos && ["Puesto", `${ordinal(pos, orden.length)} <em>${t.nivel === "ccaa" ? "comunidades" : "provincias"}, de mayor a menor</em>`],
          natMismo && ["España", `${I.fmt(natMismo[1])} <em>${k === "pibpc" ? dif(u[1] - natMismo[1], 0, " €") : dif(u[1] - natMismo[1])}</em>`],
          antes && antes[0] !== u[0] && ["Evolución", `${I.fmt(antes[1])} → ${I.fmt(u[1])} <em>${fmtP(antes[0])} – ${fmtP(u[0])}</em>`]],
        franja: { items: pares.map((x) => ({ k: x.code, n: x.nombre, v: ult(x[k])[1] })), actual: t.code, fmt: I.fmt, titulo: `${t.nombre} frente al resto de ${t.nivel === "ccaa" ? "comunidades" : "provincias"} · ${fmtP(u[0])}` },
      });
    });

    // Provincias de la comunidad
    if (t.nivel === "ccaa" && t.provincias.length > 1) {
      const provs = t.provincias.map((c) => PR.find((p) => p.code === c)).filter(Boolean), cols = ["paro", "pibpc", "ipc", "actividad", "pob"].filter((k) => provs.some((p) => p[k]?.length));
      seccion({
        n: `Provincias de ${t.nombre}`, u: "último dato de cada indicador",
        que: "Las mismas cifras, provincia a provincia. Pulsa una para abrir su propio informe.",
        leer: "Dentro de una misma comunidad puede haber diferencias grandes: suelen reflejar la estructura productiva (turismo, industria, agricultura) y la edad de la población.",
        dibujar: (el) => {
          el.innerHTML = `<div class="dos-table-w"><table class="dos-table"><thead><tr><th>Provincia</th>${cols.map((k) => `<th>${IND[k].n}</th>`).join("")}</tr></thead><tbody>${provs.map((p) => `<tr><td><a href="dossier.html?tipo=region&ref=P${p.code}">${G.esc(p.nombre)}</a></td>${cols.map((k) => `<td>${p[k]?.length ? IND[k].fmt(ult(p[k])[1]) : "—"}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
        },
        src: "INE · Eurostat",
      });
    }
    if (madre) $("#d-meta").insertAdjacentHTML("beforeend", ` · <a href="dossier.html?tipo=region&ref=C${madre.code}">Informe de ${G.esc(madre.nombre)}</a>`);
    $("#d-meta").insertAdjacentHTML("beforeend", ` · <a href="espana.html#${t.nivel === "ccaa" ? "C" : "P"}${t.code}">Ver en el mapa</a>`);
    pintarIndice();
    return { titulo: t.nombre };
  }

  /* ==========================================================================
     ACTIVO DE MERCADO
     ========================================================================== */
  async function informeActivo(ref) {
    const activos = await G.assets(), a = activos.find((x) => x.id === ref);
    if (!a) return error("No reconocemos ese activo.");
    cabecera({ tipo: `Informe de mercado · ${a.g}`, titulo: a.n, id: ref.split(":")[1], meta: `Fuente: ${a.src}. Precios de cierre; el último dato puede tener uno o varios días de retraso.` });
    const datos = (await G.series(ref)).filter((d) => d[1] != null && isFinite(d[1]) && d[1] > 0);
    if (datos.length < 30) return error("No hay datos suficientes de ese activo ahora mismo.");
    const ultimo = datos.at(-1), t0 = datos[0];
    const anios = (ultimo[0] - t0[0]) / (365.25 * 864e5);
    const porAnio = (datos.length - 1) / anios;    // observaciones por año (≈252 en bolsa, ≈365 en cripto)
    const hace = (dias) => { const t = +ultimo[0] - dias * 864e5; return datos[Math.max(0, d3.bisector((d) => +d[0]).left(datos, t) - 0)] || null; };
    const varDesde = (p) => (p ? (ultimo[1] / p[1] - 1) * 100 : null);
    const inicioAnio = datos.find((d) => d[0].getUTCFullYear() === ultimo[0].getUTCFullYear());
    const cagr = (Math.pow(ultimo[1] / t0[1], 1 / anios) - 1) * 100;
    const rets = datos.slice(1).map((d, i) => Math.log(d[1] / datos[i][1]));
    const vol = d3.deviation(rets) * Math.sqrt(porAnio) * 100;
    // Caídas desde máximos
    let pico = datos[0], peor = { dd: 0 }, dd = [];
    datos.forEach((d) => { if (d[1] > pico[1]) pico = d; const x = (d[1] / pico[1] - 1) * 100; dd.push([d[0], x]); if (x < peor.dd) peor = { dd: x, pico: pico[0], valle: d[0] }; });
    const ddHoy = dd.at(-1)[1];
    const max = d3.greatest(datos, (d) => d[1]), min = d3.least(datos, (d) => d[1]);
    // Rentabilidad por año natural
    const porAnioNat = d3.rollups(datos, (v) => v.at(-1)[1], (d) => d[0].getUTCFullYear()).sort((x, y) => x[0] - y[0]);
    const anual = porAnioNat.slice(1).map(([y, v], i) => ({ y, r: (v / porAnioNat[i][1] - 1) * 100, parcial: y === ultimo[0].getUTCFullYear() }));
    // Volatilidad móvil de un año
    const ventana = Math.round(porAnio), volMovil = [];
    for (let i = ventana; i < rets.length; i += Math.max(1, Math.round(ventana / 50))) volMovil.push([datos[i + 1][0], d3.deviation(rets.slice(i - ventana, i)) * Math.sqrt(porAnio) * 100]);
    const dec = ultimo[1] >= 1000 ? 0 : ultimo[1] >= 10 ? 2 : 4, fv = (v) => G.fmt(v, dec);
    const r1 = varDesde(hace(365)), r5 = anios >= 5 ? varDesde(hace(365 * 5)) : null;

    kpis([
      { l: "Último cierre", v: ultimo[1], fmt: fv, sub: G.date(ultimo[0]) },
      { l: "1 año", v: r1, fmt: (v) => G.pct(v, 1), sub: "variación del precio" },
      { l: "En lo que va de año", v: varDesde(inicioAnio), fmt: (v) => G.pct(v, 1), sub: `desde el ${G.date(inicioAnio[0], { day: "numeric", month: "short" })}` },
      { l: `Anual desde ${t0[0].getUTCFullYear()}`, v: cagr, fmt: (v) => G.pct(v, 1), sub: "tasa compuesta" },
      { l: "Volatilidad", v: vol, fmt: (v) => G.fmt(v, 1) + " %", sub: "anualizada, todo el periodo" },
      { l: "Peor caída", v: peor.dd, fmt: (v) => G.pct(v, 1), sub: "desde un máximo" },
    ].filter((k) => k.v != null && isFinite(k.v)));

    const rango = max[1] / min[1];
    seccion({
      n: "Evolución del precio", u: `${G.date(t0[0])} – ${G.date(ultimo[0])}`, log: rango > 8, yFmt: fv, src: `${a.src} · ${ref}`,
      que: "Precio de cierre de cada sesión durante todo el periodo disponible.",
      leer: rango > 8 ? "La escala es logarítmica: la misma distancia vertical significa el mismo porcentaje de subida o bajada, algo útil cuando el precio cambia mucho." : "Fíjate en la tendencia de fondo y en los episodios de caída: el gráfico de abajo los mide.",
      series: [{ name: a.n, color: INK, data: datos, area: true, width: 1.5 }],
      stats: [["Último cierre", `${fv(ultimo[1])} <em>${G.date(ultimo[0])}</em>`], ["1 mes", G.pct(varDesde(hace(30)), 1)], r1 != null && ["1 año", G.pct(r1, 1)], r5 != null && ["5 años", G.pct(r5, 1)],
        ["Máximo del periodo", `${fv(max[1])} <em>${G.date(max[0])}</em>`], ["Mínimo del periodo", `${fv(min[1])} <em>${G.date(min[0])}</em>`]],
    });
    seccion({
      n: "Caídas desde máximos", u: "drawdown, %", zero: true, yFmt: (v) => G.fmt(v, 0) + " %", src: "Cálculo propio a partir de los precios de cierre",
      que: "Cuánto está el precio por debajo del máximo anterior en cada momento.",
      leer: "Es una forma intuitiva de ver el riesgo: cuánto se habría llegado a perder y cuánto se tardó en recuperar. Que algo cayera en el pasado no dice cuándo ni cuánto caerá en el futuro.",
      series: [{ name: "Caída desde máximo", color: "#ff5c5c", data: dd, area: true, width: 1.2 }],
      stats: [["Peor caída", `${G.pct(peor.dd, 1)} <em>${peor.pico ? `${G.date(peor.pico)} → ${G.date(peor.valle)}` : ""}</em>`], ["Distancia al máximo hoy", G.pct(ddHoy, 1)]],
    });
    if (anual.length >= 2) seccion({
      n: "Rentabilidad por año natural", u: "variación del precio, %", src: "Cálculo propio a partir de los precios de cierre",
      que: "Cuánto subió o bajó el precio de un 31 de diciembre al siguiente.",
      leer: "Ayuda a ver que los años buenos y malos se alternan sin un patrón fijo. El último año está incompleto. No incluye dividendos ni intereses.",
      dibujar: (el) => barrasAnuales(el, anual),
      stats: [["Mejor año", (() => { const b = d3.greatest(anual.filter((x) => !x.parcial), (x) => x.r); return b ? `${G.pct(b.r, 1)} <em>${b.y}</em>` : "—"; })()],
        ["Peor año", (() => { const b = d3.least(anual.filter((x) => !x.parcial), (x) => x.r); return b ? `${G.pct(b.r, 1)} <em>${b.y}</em>` : "—"; })()],
        ["Años en positivo", `${anual.filter((x) => !x.parcial && x.r > 0).length} de ${anual.filter((x) => !x.parcial).length}`]],
    });
    if (volMovil.length > 10) seccion({
      n: "Volatilidad de los últimos 12 meses", u: "anualizada, %", yFmt: (v) => G.fmt(v, 0) + " %", src: "Cálculo propio: desviación típica de las variaciones diarias",
      que: "Cuánto se mueve el precio de un día a otro, medido sobre el año anterior a cada fecha y expresado en términos anuales.",
      leer: "Sube en momentos de nerviosismo y baja en épocas tranquilas. Una volatilidad del 20 % significa, a grandes rasgos, que en un año normal el precio puede moverse un 20 % arriba o abajo.",
      series: [{ name: "Volatilidad 12 meses", color: "#9aa0a8", data: volMovil, area: true, width: 1.3 }],
      stats: [["Hoy", G.fmt(volMovil.at(-1)[1], 1) + " %"], ["Media del periodo", G.fmt(d3.mean(volMovil, (d) => d[1]), 1) + " %"], ["Máxima", `${G.fmt(d3.max(volMovil, (d) => d[1]), 1)} % <em>${G.date(d3.greatest(volMovil, (d) => d[1])[0])}</em>`]],
    });
    pintarIndice();
    return { titulo: a.n };
  }
  function barrasAnuales(el, anual) {
    const W = Math.max(320, el.clientWidth || 700), H = 280, m = { t: 16, r: 8, b: 26, l: 8 };
    const x = d3.scaleBand().domain(anual.map((d) => d.y)).range([m.l, W - m.r]).padding(0.25);
    const ext = d3.extent([0, ...anual.map((d) => d.r)]), y = d3.scaleLinear().domain(ext).nice().range([H - m.b, m.t]);
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" class="dos-bars" role="img" aria-label="Rentabilidad por año">
      <line x1="${m.l}" x2="${W - m.r}" y1="${y(0)}" y2="${y(0)}" class="z"/>
      ${anual.map((d, i) => `<g style="--i:${i}"><rect x="${x(d.y)}" width="${x.bandwidth()}" y="${Math.min(y(0), y(d.r))}" height="${Math.abs(y(d.r) - y(0))}" class="${d.r >= 0 ? "up" : "down"}${d.parcial ? " parcial" : ""}"><title>${d.y}${d.parcial ? " (en curso)" : ""}: ${G.pct(d.r, 1)}</title></rect>
        ${x.bandwidth() > 22 ? `<text x="${x(d.y) + x.bandwidth() / 2}" y="${d.r >= 0 ? y(d.r) - 5 : y(d.r) + 12}" text-anchor="middle" class="v">${G.fmt(d.r, 0)}</text>` : ""}
        <text x="${x(d.y) + x.bandwidth() / 2}" y="${H - 8}" text-anchor="middle" class="ax">${anual.length > 14 ? String(d.y).slice(2) : d.y}</text></g>`).join("")}</svg>`;
  }

  /* ==========================================================================
     Arranque, acceso de socios y acciones
     ========================================================================== */
  document.addEventListener("DOMContentLoaded", async () => {
    const volver = location.pathname + location.search;
    $("#gate-reg").href = `socios.html?volver=${encodeURIComponent(volver)}`;
    $("#gate-ent").href = `socios.html?entrar&volver=${encodeURIComponent(volver)}`;
    const [cfg, yo] = await Promise.all([fetch("/api/config").then((r) => (r.ok ? r.json() : {})).catch(() => ({})), G.yo()]);
    const bloqueado = !!cfg.cuentas && !yo;
    if (bloqueado) { $("#d-zona").classList.add("locked"); $("#d-gate").hidden = false; }

    let r;
    try {
      r = TIPO === "pais" ? await informePais(REF.toUpperCase())
        : TIPO === "region" ? await informeRegion(REF.toUpperCase())
        : TIPO === "activo" ? await informeActivo(REF)
        : (location.replace("cuenta.html#nuevo"), null);
    } catch (e) { console.error(e); return error("Una de las fuentes de datos no responde ahora mismo. Prueba de nuevo en unos minutos."); }
    if (!r) return;
    G.reveal();

    $("#d-acciones").hidden = false;
    $("#d-pdf").addEventListener("click", () => {
      if (bloqueado) { location.href = $("#gate-reg").href; return; }
      window.print();
    });
    $("#d-copiar").addEventListener("click", async (e) => {
      try { await navigator.clipboard.writeText(location.href); e.currentTarget.textContent = "Enlace copiado"; } catch { prompt("Copia el enlace:", location.href); }
    });
    const bg = $("#d-guardar");
    if (!cfg.cuentas) { bg.hidden = true; return; }
    const marcar = () => { bg.classList.add("saved"); bg.querySelector("span").textContent = "Guardado en tu biblioteca"; };
    if (yo) fetch("/api/informes").then((x) => x.json()).then((j) => { if ((j.informes || []).some((i) => i.tipo === TIPO && i.ref === REF)) marcar(); }).catch(() => {});
    bg.addEventListener("click", async () => {
      if (!yo) { location.href = $("#gate-reg").href; return; }
      if (bg.classList.contains("saved")) { location.href = "cuenta.html#biblioteca"; return; }
      bg.classList.add("loading");
      try {
        const x = await fetch("/api/informes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tipo: TIPO, ref: REF, titulo: r.titulo }) });
        if (!x.ok) throw new Error();
        marcar();
      } catch { bg.querySelector("span").textContent = "No se pudo guardar. Reintentar"; }
      bg.classList.remove("loading");
    });
  });
})();
