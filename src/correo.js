/**
 * Envío de correos con Resend (https://resend.com, gratis hasta 3.000 correos al mes).
 * Necesita el secreto RESEND_API_KEY en Cloudflare y el dominio gongora.es verificado en Resend.
 * Lo usan el formulario de contacto y las cuentas de socio (códigos de verificación).
 */
import { HttpError, escHTML } from "./util.js";

// CORREO_MODO=consola (solo en .dev.vars, para pruebas locales): los correos se escriben en el registro en vez de enviarse.
const enConsola = (env) => env.CORREO_MODO === "consola";
export const correoActivo = (env) => !!env.RESEND_API_KEY || enConsola(env);

export async function enviarCorreo(env, { to, subject, text, html, replyTo }) {
  if (!correoActivo(env)) throw new HttpError(503, "El envío de correos todavía no está activado.");
  if (enConsola(env)) { console.log(`[correo de prueba] para ${to} · ${subject}\n${text}`); return; }
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: env.CORREO_REMITENTE, to: [to], subject, text, html, ...(replyTo ? { reply_to: replyTo } : {}) }),
  });
  if (!r.ok) {
    console.error("Resend respondió", r.status, await r.text().catch(() => ""));
    throw new HttpError(502, "No se pudo enviar el correo. Inténtalo de nuevo en unos minutos.");
  }
}

/** Plantilla sobria y compatible con cualquier gestor de correo (tablas y estilos en línea). */
export function plantilla({ titulo, intro, bloque = "", pie = "" }) {
  return `<!doctype html><html lang="es"><body style="margin:0;background:#f4f3ef;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#15171a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f3ef;padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e4e2dc;border-radius:10px">
<tr><td style="padding:22px 28px;border-bottom:1px solid #eceae4;font-size:12px;letter-spacing:.22em;font-weight:600">GÓNGORA <span style="font-weight:400;color:#6c717a;letter-spacing:.02em;font-style:italic">Research</span></td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 12px;font-size:22px;line-height:1.25;font-weight:600;letter-spacing:-.01em">${escHTML(titulo)}</h1>
<p style="margin:0 0 18px;font-size:15px;line-height:1.6;color:#3b3f46">${intro}</p>
${bloque}
</td></tr>
<tr><td style="padding:18px 28px;border-top:1px solid #eceae4;font-size:12px;line-height:1.6;color:#8a8e96">${pie || "Góngora Research · gongora.es"}</td></tr>
</table></td></tr></table></body></html>`;
}
