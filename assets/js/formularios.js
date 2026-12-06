/* ==========================================================================
   Formularios: llamadas a la API, errores por campo, estados de carga,
   verificación anti-bots (Turnstile, si está activada), contraseñas y códigos.
   Lo usan contacto.js, socios.js y cuenta.js.
   ========================================================================== */
window.F = {};

F.config = () => (F._cfg ||= fetch("/api/config").then((r) => (r.ok ? r.json() : {})).catch(() => ({})));

F.api = async (ruta, body, method = body ? "POST" : "GET") => {
  let r;
  try {
    r = await fetch(ruta, { method, headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined, credentials: "same-origin" });
  } catch { throw Object.assign(new Error("Sin conexión. Comprueba tu red e inténtalo de nuevo."), { status: 0 }); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.ok === false) throw Object.assign(new Error(d.error || `Error ${r.status}`), { status: r.status, data: d, campo: d.campo });
  return d;
};

/* Errores visibles: alerta del formulario + campo marcado */
F.alerta = (form, msg, tipo = "err") => {
  const a = form.querySelector(".alert"); if (!a) return;
  if (!msg) { a.hidden = true; return; }
  a.className = "alert " + tipo; a.textContent = msg; a.hidden = false;
};
F.limpiar = (form) => { F.alerta(form, null); form.querySelectorAll(".bad").forEach((e) => e.classList.remove("bad")); };
F.marcar = (form, campo) => {
  const el = campo && form.querySelector(`[name="${campo}"]`);
  if (!el) return;
  (el.closest(".fx, .check, .otp") || el).classList.add("bad");
  if (el.type !== "checkbox") el.focus();
};
F.cargando = (btn, on) => {
  btn.disabled = on; btn.classList.toggle("loading", on);
  btn.setAttribute("aria-busy", on);
};

/* Envío genérico: valida en el navegador, muestra errores del servidor y gestiona el botón */
F.enviar = async (form, fn) => {
  F.limpiar(form);
  const btn = form.querySelector('button[type="submit"]');
  const inval = [...form.querySelectorAll("[required]")].find((el) => (el.type === "checkbox" ? !el.checked : !el.value.trim()) || !el.checkValidity());
  if (inval) {
    F.marcar(form, inval.name);
    F.alerta(form, inval.type === "checkbox" ? "Marca la casilla para continuar." : inval.type === "email" ? "Revisa el correo electrónico." : "Completa los campos marcados.");
    return;
  }
  F.cargando(btn, true);
  try { await fn(); }
  catch (e) { F.alerta(form, e.message); F.marcar(form, e.campo); F.turnstileReset(form); }
  finally { F.cargando(btn, false); }
};

/* Turnstile: solo se carga si el servidor lo tiene configurado */
F.turnstile = async (form) => {
  const cfg = await F.config(), slot = form.querySelector(".ts-slot");
  if (!cfg.turnstile || !slot) return;
  if (!window.turnstile) await new Promise((ok) => { const s = document.createElement("script"); s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"; s.onload = ok; document.head.appendChild(s); });
  form._ts = window.turnstile.render(slot, { sitekey: cfg.turnstile, theme: "dark", language: "es", size: "flexible" });
};
F.turnstileToken = (form) => (form._ts != null && window.turnstile ? window.turnstile.getResponse(form._ts) : undefined);
F.turnstileReset = (form) => { if (form._ts != null && window.turnstile) window.turnstile.reset(form._ts); };

/* Control segmentado accesible */
F.seg = (el, onChange) => {
  const btns = [...el.querySelectorAll("button")];
  const set = (b) => { btns.forEach((x) => x.setAttribute("aria-pressed", x === b)); el.dataset.v = b.dataset.v; onChange?.(b.dataset.v); };
  btns.forEach((b) => b.addEventListener("click", () => set(b)));
  set(btns.find((b) => b.getAttribute("aria-pressed") === "true") || btns[0]);
};

/* Mostrar u ocultar contraseña + medidor de fortaleza */
F.password = (root) => root.querySelectorAll(".pw").forEach((w) => {
  const inp = w.querySelector("input"), btn = w.querySelector(".pw-eye"), bar = w.parentElement.querySelector(".pw-meter");
  btn?.addEventListener("click", () => { const ver = inp.type === "password"; inp.type = ver ? "text" : "password"; btn.textContent = ver ? "Ocultar" : "Ver"; btn.setAttribute("aria-pressed", ver); });
  if (bar) inp.addEventListener("input", () => {
    const v = inp.value; let s = 0;
    if (v.length >= 10) s++; if (v.length >= 14) s++;
    if (/[a-z]/.test(v) && /[A-Z]/.test(v)) s++; if (/\d/.test(v)) s++; if (/[^\w\s]/.test(v)) s++;
    const n = v.length < 10 ? Math.min(s, 1) : Math.min(4, Math.max(1, s - 1));
    bar.dataset.n = v ? n : 0;
    bar.querySelector("em").textContent = !v ? "Mínimo 10 caracteres" : v.length < 10 ? `Faltan ${10 - v.length} caracteres` : ["", "Aceptable", "Buena", "Fuerte", "Muy fuerte"][n];
  });
});

/* Código de 6 cifras en casillas separadas (pegar, borrar y flechas) */
F.otp = (el, onFull) => {
  const boxes = [...el.querySelectorAll("input")];
  const val = () => boxes.map((b) => b.value).join("");
  boxes.forEach((b, i) => {
    b.addEventListener("input", () => {
      const d = b.value.replace(/\D/g, "");
      if (d.length > 1) { d.slice(0, 6 - i).split("").forEach((c, k) => (boxes[i + k].value = c)); boxes[Math.min(i + d.length, 5)].focus(); }
      else { b.value = d; if (d && i < 5) boxes[i + 1].focus(); }
      el.classList.remove("bad");
      if (val().length === 6) onFull?.(val());
    });
    b.addEventListener("keydown", (e) => {
      if (e.key === "Backspace" && !b.value && i > 0) boxes[i - 1].focus();
      if (e.key === "ArrowLeft" && i > 0) boxes[i - 1].focus();
      if (e.key === "ArrowRight" && i < 5) boxes[i + 1].focus();
    });
  });
  return { valor: val, limpiar: () => { boxes.forEach((b) => (b.value = "")); boxes[0].focus(); }, foco: () => boxes[0].focus() };
};

/* Dirección de correo montada en el navegador (los robots que recolectan correos no la ven en el HTML) */
F.correo = () => ["angel", "gongora.es"].join("@");
