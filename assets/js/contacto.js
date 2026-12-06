/* Página de contacto */
document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("f-contacto"), card = form.closest(".form-card"), sent = card.querySelector(".sent");
  const t0 = Date.now(), mail = F.correo();

  const a = document.getElementById("c-mail");
  a.textContent = mail; a.href = "mailto:" + mail;
  document.querySelectorAll(".mail-slot").forEach((s) => (s.textContent = mail));

  // «Organización» solo tiene sentido para instituciones, empresas y prensa
  const org = document.getElementById("c-org");
  const tipo = document.getElementById("c-tipo");
  F.seg(tipo, (v) => { org.classList.toggle("dim", v === "particular"); });
  const pre = new URLSearchParams(location.search).get("tipo");
  if (pre) tipo.querySelector(`[data-v="${pre}"]`)?.click();

  const msg = form.elements.mensaje, cnt = document.getElementById("c-cnt");
  msg.addEventListener("input", () => { cnt.textContent = `${G.fmt(msg.value.length, 0)} / 5.000`; });

  F.turnstile(form);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    F.enviar(form, async () => {
      const f = form.elements;
      const r = await F.api("/api/contacto", {
        tipo: tipo.dataset.v, nombre: f.nombre.value, email: f.email.value, organizacion: f.organizacion.value,
        asunto: f.asunto.value, mensaje: f.mensaje.value, acepto: f.acepto.checked, web: f.web.value, t: t0,
        turnstile: F.turnstileToken(form),
      });
      document.getElementById("c-ref").textContent = r.id || "—";
      form.hidden = true; sent.hidden = false; sent.classList.add("in");
      card.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });

  document.getElementById("c-otro").addEventListener("click", () => {
    form.reset(); cnt.textContent = "0 / 5.000"; F.turnstileReset(form);
    sent.hidden = true; sent.classList.remove("in"); form.hidden = false;
  });
});
