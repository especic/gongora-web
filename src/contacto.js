/**
 * POST /api/contacto — el formulario de contacto.
 * Valida el mensaje, frena abusos y lo envía al correo del titular (CORREO_DESTINO) con
 * «Responder a» apuntando a quien escribe. Si hay base de datos, guarda también una copia.
 */
import { HttpError, json, leerJSON, exigirMismoOrigen, ip, sha256, limpiar, emailValido, escHTML, db, limitar, comprobarTurnstile } from "./util.js";
import { enviarCorreo, correoActivo, plantilla } from "./correo.js";

const TIPOS = { institucion: "Institución pública", empresa: "Empresa", particular: "Particular", prensa: "Prensa", otro: "Otro" };

export async function contacto(request, env) {
  exigirMismoOrigen(request);
  if (!correoActivo(env)) throw new HttpError(503, `El formulario todavía no está activado. Escríbeme directamente a ${env.CORREO_DESTINO}.`);
  const d = await leerJSON(request);

  // Trampa para robots: campo invisible que una persona nunca rellena
  if (d.web) return json({ ok: true });

  const nombre = limpiar(d.nombre, 100), email = limpiar(d.email, 254).toLowerCase();
  const organizacion = limpiar(d.organizacion, 140), asunto = limpiar(d.asunto, 160), mensaje = limpiar(d.mensaje, 5000);
  const tipo = TIPOS[d.tipo] ? d.tipo : "otro";
  if (nombre.length < 2) throw new HttpError(400, "Escribe tu nombre.", { campo: "nombre" });
  if (!emailValido(email)) throw new HttpError(400, "Revisa tu correo electrónico.", { campo: "email" });
  if (mensaje.length < 10) throw new HttpError(400, "El mensaje es demasiado corto.", { campo: "mensaje" });
  if (!d.acepto) throw new HttpError(400, "Tienes que aceptar la política de privacidad.", { campo: "acepto" });
  if (Number(d.t) && Date.now() - Number(d.t) < 2500) return json({ ok: true });   // demasiado rápido: robot

  await comprobarTurnstile(env, d.turnstile, request);
  const quien = await sha256(ip(request) + "|contacto");
  await limitar(env, "contacto:" + quien, 5, 3600, "Has enviado varios mensajes seguidos. Espera un rato antes de enviar otro.");

  const id = crypto.randomUUID().slice(0, 8).toUpperCase();
  const base = await db(env);
  if (base) await base.prepare(`INSERT INTO contactos (id, nombre, email, organizacion, tipo, asunto, mensaje, creado) VALUES (?1,?2,?3,?4,?5,?6,?7,?8)`)
    .bind(id, nombre, email, organizacion, tipo, asunto, mensaje, new Date().toISOString()).run();

  const filas = [["Nombre", nombre], ["Correo", email], ["Perfil", TIPOS[tipo]], ["Organización", organizacion || "—"], ["Asunto", asunto || "—"]]
    .map(([k, v]) => `<tr><td style="padding:6px 0;color:#8a8e96;font-size:13px;width:120px;vertical-align:top">${k}</td><td style="padding:6px 0;font-size:14px">${escHTML(v)}</td></tr>`).join("");
  await enviarCorreo(env, {
    to: env.CORREO_DESTINO,
    replyTo: `${nombre.replace(/["<>]/g, "")} <${email}>`,
    subject: `[gongora.es] ${TIPOS[tipo]} · ${asunto || "Nuevo mensaje"} (${id})`,
    text: `Nuevo mensaje desde gongora.es (${id})\n\nNombre: ${nombre}\nCorreo: ${email}\nPerfil: ${TIPOS[tipo]}\nOrganización: ${organizacion || "—"}\nAsunto: ${asunto || "—"}\n\n${mensaje}\n\nResponde a este correo para contestar directamente.`,
    html: plantilla({
      titulo: asunto || "Nuevo mensaje desde la web",
      intro: `Mensaje recibido a través del formulario de contacto de gongora.es · referencia <b>${id}</b>.`,
      bloque: `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin:0 0 18px">${filas}</table>
        <div style="white-space:pre-wrap;font-size:15px;line-height:1.65;padding:16px 18px;background:#f7f6f2;border-radius:8px;border:1px solid #eceae4">${escHTML(mensaje)}</div>`,
      pie: "Responde a este correo para contestar directamente a quien te ha escrito.",
    }),
  });
  if (base) await base.prepare("UPDATE contactos SET enviado = 1 WHERE id = ?1").bind(id).run();
  return json({ ok: true, id });
}
