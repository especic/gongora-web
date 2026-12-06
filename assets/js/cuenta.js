/* ==========================================================================
   ÁREA DE SOCIO — nuevo informe, biblioteca y datos de la cuenta
   ========================================================================== */
(() => {
  const $ = (s) => document.querySelector(s);
  const norm = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const TIPOS = { pais: "País", region: "España", activo: "Mercado" };
  const SUG = [["pais", "CHE", "Suiza"], ["pais", "ESP", "España"], ["region", "C13", "Comunidad de Madrid"], ["pais", "USA", "Estados Unidos"], ["activo", "fred:SP500", "S&P 500"], ["activo", "fx:EURCHF", "EUR/CHF"]];
  const REG = [["Europe", "Europa y Asia Central"], ["East Asia", "Asia oriental y Pacífico"], ["Latin", "América Latina y Caribe"], ["Middle East", "Oriente Medio y Norte de África"], ["North America", "Norteamérica"], ["South Asia", "Asia meridional"], ["Sub-Saharan", "África subsahariana"]];
  const enlace = (tipo, ref) => `dossier.html?tipo=${tipo}&ref=${encodeURIComponent(ref)}`;

  /* ---------- Opciones de cada tipo de informe (se cargan una vez) ---------- */
  const opciones = {};
  async function cargar(tipo) {
    if (opciones[tipo]) return opciones[tipo];
    if (tipo === "pais") {
      const REAL = new Set(Object.values(window.ISO_N3 || {}));
      const j = await G.get("https://api.worldbank.org/v2/country?format=json&per_page=400");
      opciones.pais = (j[1] || []).filter((c) => REAL.has(c.id) && c.region?.id !== "NA")
        .map((c) => ({ ref: c.id, n: G.regionName(c.iso2Code, c.name), s: (REG.find(([k]) => (c.region?.value || "").startsWith(k)) || [, ""])[1] }))
        .sort((a, b) => a.n.localeCompare(b.n, "es"));
    } else if (tipo === "region") {
      const D = await G.get("datos/espana/espana.json");
      const cc = Object.fromEntries(D.ccaa.map((c) => [c.code, c.nombre]));
      opciones.region = [
        ...D.ccaa.map((c) => ({ ref: "C" + c.code, n: c.nombre, s: ["18", "19"].includes(c.code) ? "Ciudad autónoma" : "Comunidad autónoma" })),
        ...D.provincias.filter((p) => !["51", "52"].includes(p.code)).map((p) => ({ ref: "P" + p.code, n: p.nombre, s: "Provincia · " + cc[p.ccaa] })),
      ];
    } else {
      opciones.activo = (await G.assets()).map((a) => ({ ref: a.id, n: a.n, s: a.g }));
    }
    return opciones[tipo];
  }

  let tipo = "pais";
  const PH = { pais: "Busca un país…", region: "Busca una comunidad o provincia…", activo: "Busca un índice, divisa, materia prima o cripto…" };
  async function pintarOpciones() {
    const box = $("#a-opciones"), txt = norm($("#a-buscar").value.trim());
    let lista;
    try { lista = await cargar(tipo); } catch { box.innerHTML = '<p class="empty">No se ha podido cargar la lista. Prueba de nuevo en un momento.</p>'; return; }
    const f = lista.filter((o) => !txt || norm(o.n).includes(txt) || norm(o.ref).includes(txt) || norm(o.s).includes(txt)).slice(0, 60);
    box.innerHTML = f.length ? f.map((o, i) => `<a class="acc-opt" role="option" href="${enlace(tipo, o.ref)}" style="--i:${Math.min(i, 20)}"><b>${G.esc(o.n)}</b><span>${G.esc(o.s)}</span><i>→</i></a>`).join("")
      : '<p class="empty">Sin resultados. Prueba con otro nombre.</p>';
  }

  /* ---------- Biblioteca ---------- */
  async function biblioteca() {
    const box = $("#a-informes");
    let lista = [];
    try { lista = (await fetch("/api/informes").then((r) => r.json())).informes || []; } catch { box.innerHTML = '<p class="empty">No se ha podido cargar tu biblioteca.</p>'; return; }
    $("#a-n").textContent = lista.length ? `${lista.length} ${lista.length === 1 ? "informe" : "informes"}` : "";
    if (!lista.length) {
      box.innerHTML = `<div class="acc-empty"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h4v16H5zM10 4h4v16h-4z"/><path d="M15.5 5l3.8-1 3 15.6-3.8.9z"/></svg><b>Todavía no has guardado ningún informe.</b><span>Abre uno y pulsa «Guardar en mi biblioteca». Siempre se abrirá con los datos más recientes.</span></div>`;
      return;
    }
    box.innerHTML = lista.map((i, k) => `<article class="acc-rep" style="--i:${k}">
      <span class="t">${TIPOS[i.tipo] || i.tipo}</span><h3><a href="${enlace(i.tipo, i.ref)}">${G.esc(i.titulo)}</a></h3>
      <span class="d">Guardado el ${G.date(i.creado)}</span>
      <div class="a"><a class="btn sm" href="${enlace(i.tipo, i.ref)}">Abrir</a><button class="btn sm ghost" data-del="${G.esc(i.id)}" type="button">Quitar</button></div></article>`).join("");
    box.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", async () => {
      b.disabled = true;
      const r = await fetch(`/api/informes?id=${encodeURIComponent(b.dataset.del)}`, { method: "DELETE" }).catch(() => null);
      if (r?.ok) { b.closest(".acc-rep").classList.add("out"); setTimeout(biblioteca, 300); } else b.disabled = false;
    }));
  }

  document.addEventListener("DOMContentLoaded", async () => {
    const u = await G.yo();
    if (!u) { location.replace(`socios.html?volver=${encodeURIComponent(location.pathname + location.hash)}`); return; }
    G.cielo($(".acc-sky"), { densidad: 3800 });
    const nombre = (u.nombre || "").trim().split(/\s+/)[0] || "";
    $("#a-hola").innerHTML = `Hola${nombre ? ", " + G.esc(nombre) : ""}. <span class="serif">¿Qué quieres entender hoy?</span>`;
    if (new URLSearchParams(location.search).has("bienvenida")) { $("#a-bienvenida").hidden = false; history.replaceState(null, "", location.pathname + location.hash); }

    // Nuevo informe
    $("#a-tipo").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
      $("#a-tipo").querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b));
      tipo = b.dataset.v; $("#a-buscar").placeholder = PH[tipo]; $("#a-buscar").value = ""; pintarOpciones(); $("#a-buscar").focus();
    }));
    $("#a-buscar").addEventListener("input", pintarOpciones);
    $("#a-buscar").addEventListener("keydown", (e) => { if (e.key === "Enter") { const a = $("#a-opciones .acc-opt"); if (a) location.href = a.href; } });
    $("#a-sugerencias").innerHTML = SUG.map(([t, r, n]) => `<a class="chip" href="${enlace(t, r)}">${G.esc(n)}</a>`).join("");
    pintarOpciones();
    biblioteca();

    // Datos de la cuenta
    $("#a-datos").innerHTML = `<div><dt>Nombre</dt><dd>${G.esc(u.nombre || "—")}</dd></div><div><dt>Correo</dt><dd>${G.esc(u.email)}</dd></div>
      <div><dt>Acceso</dt><dd>${[u.password && "Correo y contraseña", u.google && "Google"].filter(Boolean).join(" · ") || "—"}</dd></div><div><dt>Socio desde</dt><dd>${G.date(u.creado, { day: "numeric", month: "long", year: "numeric" })}</dd></div>`;
    $("#a-salir").addEventListener("click", async () => {
      await fetch("/api/auth/salir", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => {});
      location.href = "index.html";
    });
    $("#a-borrar").addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = e.currentTarget, v = f.confirmar.value.trim();
      if (v !== "BORRAR") { f.confirmar.classList.add("bad"); f.confirmar.focus(); return; }
      const b = f.querySelector("button"); b.classList.add("loading");
      const r = await fetch("/api/cuenta/borrar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirmar: v }) }).catch(() => null);
      if (r?.ok) location.href = "index.html?adios=1"; else { b.classList.remove("loading"); f.insertAdjacentHTML("beforeend", '<div class="alert err">No se pudo borrar la cuenta. Prueba de nuevo.</div>'); }
    });
  });
})();
