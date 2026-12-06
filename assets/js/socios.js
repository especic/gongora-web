/* Página «Hazte socio»: crear cuenta, entrar, verificar el correo y recuperar la contraseña */
document.addEventListener("DOMContentLoaded", async () => {
  const card = document.querySelector(".auth-card");
  const steps = Object.fromEntries([...card.querySelectorAll(".auth-step")].map((f) => [f.dataset.step, f]));
  const tabs = card.querySelector(".auth-tabs"), ink = tabs.querySelector(".auth-tabs-ink");
  const params = new URLSearchParams(location.search);
  const volver = /^\/(?!\/)/.test(params.get("volver") || "") ? params.get("volver") : "/cuenta";
  let email = "";

  // ¿Ya tienes sesión? Directo a tu área
  F.api("/api/yo").then((d) => { if (d.usuario) location.replace(volver); }).catch(() => {});

  /* ---------- Pasos y pestañas ---------- */
  const ir = (paso) => {
    Object.entries(steps).forEach(([k, f]) => { f.hidden = k !== paso; if (k === paso) { f.classList.remove("enter"); void f.offsetWidth; f.classList.add("enter"); } });
    const tab = ["registro", "entrar"].includes(paso) ? paso : null;
    tabs.classList.toggle("hide", !tab);
    tabs.querySelectorAll("[data-tab]").forEach((b) => b.setAttribute("aria-selected", b.dataset.tab === tab));
    const act = tabs.querySelector('[aria-selected="true"]');
    if (act) { ink.style.width = act.offsetWidth + "px"; ink.style.transform = `translateX(${act.offsetLeft - 4}px)`; }
    card.querySelectorAll(".v-email").forEach((e) => (e.textContent = email));
    F.limpiar(steps[paso]);
    setTimeout(() => steps[paso].querySelector("input:not([type=checkbox])")?.focus({ preventScroll: true }), 60);
  };
  tabs.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => ir(b.dataset.tab)));
  card.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", (e) => { e.preventDefault(); ir(b.dataset.go); }));
  F.password(card);

  /* ---------- Configuración del servidor: Google, anti-bots, cuentas activas ---------- */
  const cfg = await F.config();
  if (cfg.google) card.querySelectorAll(".google, .or").forEach((e) => (e.hidden = false));
  card.querySelectorAll("a.google").forEach((a) => (a.href = `/api/auth/google?volver=${encodeURIComponent(volver)}`));
  if (!cfg.cuentas) {
    card.querySelector(".auth-off").hidden = false;
    card.querySelectorAll('.auth-step button[type="submit"]').forEach((b) => (b.disabled = true));
  }
  F.turnstile(steps.registro);
  if (params.get("error")) F.alerta(steps.entrar, params.get("error"));
  ir(params.get("error") || params.get("entrar") != null || location.hash === "#entrar" ? "entrar" : "registro");

  const entrarEnCuenta = (nuevo) => { card.classList.add("done"); setTimeout(() => location.assign(nuevo && volver === "/cuenta" ? "/cuenta?bienvenida=1" : volver), 450); };

  /* ---------- Crear cuenta ---------- */
  steps.registro.addEventListener("submit", (e) => { e.preventDefault(); const f = steps.registro;
    F.enviar(f, async () => {
      const el = f.elements;
      if (el.password.value.length < 10) throw Object.assign(new Error("La contraseña debe tener al menos 10 caracteres."), { campo: "password" });
      const r = await F.api("/api/auth/registro", { nombre: el.nombre.value, email: el.email.value, password: el.password.value, acepto: el.acepto.checked, turnstile: F.turnstileToken(f) });
      email = r.email; ir("verificar"); arrancarEspera();
    });
  });

  /* ---------- Entrar ---------- */
  steps.entrar.addEventListener("submit", (e) => { e.preventDefault(); const f = steps.entrar;
    F.enviar(f, async () => {
      try {
        await F.api("/api/auth/entrar", { email: f.elements.email.value, password: f.elements.password.value });
        entrarEnCuenta(false);
      } catch (err) {
        if (err.data?.paso === "verificar") { email = err.data.email; ir("verificar"); arrancarEspera(); F.alerta(steps.verificar, err.message, "info"); return; }
        throw err;
      }
    });
  });

  /* ---------- Código de verificación ---------- */
  const otpV = F.otp(steps.verificar.querySelector(".otp"), () => steps.verificar.requestSubmit());
  steps.verificar.addEventListener("submit", (e) => { e.preventDefault(); const f = steps.verificar;
    F.enviar(f, async () => {
      if (otpV.valor().length < 6) throw Object.assign(new Error("Escribe las 6 cifras del código."), { campo: "codigo" });
      try { const r = await F.api("/api/auth/verificar", { email, codigo: otpV.valor() }); entrarEnCuenta(r.nuevo); }
      catch (err) { otpV.limpiar(); throw err; }
    });
  });

  /* Reenviar código con cuenta atrás de 60 s */
  let espera;
  function arrancarEspera() {
    card.querySelectorAll("[data-reenviar]").forEach((b) => {
      let s = 60; b.disabled = true; clearInterval(espera);
      const t = () => { b.textContent = s > 0 ? `Reenviar código (${s} s)` : "Reenviar código"; if (s-- <= 0) { b.disabled = false; clearInterval(espera); } };
      t(); espera = setInterval(t, 1000);
    });
  }
  card.querySelectorAll("[data-reenviar]").forEach((b) => b.addEventListener("click", async () => {
    const f = b.closest("form");
    try { await F.api("/api/auth/reenviar", { email, tipo: b.dataset.reenviar || "registro" }); F.alerta(f, "Te hemos enviado un código nuevo.", "ok"); arrancarEspera(); }
    catch (err) { F.alerta(f, err.message); }
  }));

  /* ---------- Olvido y nueva contraseña ---------- */
  steps.olvido.addEventListener("submit", (e) => { e.preventDefault(); const f = steps.olvido;
    F.enviar(f, async () => { const r = await F.api("/api/auth/olvido", { email: f.elements.email.value }); email = r.email; ir("restablecer"); arrancarEspera(); });
  });
  const otpR = F.otp(steps.restablecer.querySelector(".otp"), () => steps.restablecer.elements.password.focus());
  steps.restablecer.addEventListener("submit", (e) => { e.preventDefault(); const f = steps.restablecer;
    F.enviar(f, async () => {
      if (otpR.valor().length < 6) throw Object.assign(new Error("Escribe las 6 cifras del código."), { campo: "codigo" });
      await F.api("/api/auth/restablecer", { email, codigo: otpR.valor(), password: f.elements.password.value });
      entrarEnCuenta(false);
    });
  });

  /* ---------- Vista previa del informe con datos reales (Banco Mundial) ---------- */
  G.wb("NY.GDP.MKTP.KD.ZG", "ESP", "date=2000:2030").then((rows) => {
    const s = rows.map((d) => [new Date(Date.UTC(+d.date, 0, 1)), d.value]).sort((a, b) => a[0] - b[0]);
    if (s.length < 5) return;
    G.lineChart(document.getElementById("rp-chart"), { height: 150, zero: true, endLabels: true, series: [{ name: "España", color: "var(--ink)", data: s, area: true, areaOpacity: 0.08 }], yFmt: (v) => G.fmt(v, 0) + "%", tipFmt: (v) => G.pct(v, 1) });
    const l = s.at(-1);
    document.getElementById("rp-last").textContent = `${l[0].getUTCFullYear()}: ${G.pct(l[1], 1)}`;
  }).catch(() => document.querySelector(".report-peek").remove());

  /* ---------- Cielo animado de fondo ---------- */
  G.cielo?.(document.querySelector(".auth-sky"));
});
