/**
 * Worker de gongora.es (Cloudflare Workers con archivos estáticos).
 *
 * Cloudflare sirve directamente todos los archivos de la web (HTML, CSS, JS y datos).
 * Este código solo se ejecuta para las rutas /api/*:
 *   GET  /api/aviones    aviones en vuelo (src/aviones.js)
 *   GET  /api/config     qué funciones están activadas (correo, Google, anti-bots)
 *   POST /api/contacto   formulario de contacto (src/contacto.js)
 *   /api/auth/*, /api/yo, /api/informes   cuentas de socio (src/cuentas.js)
 *
 * Variables (wrangler.jsonc): AVIONES_URL, CORREO_DESTINO, CORREO_REMITENTE, GOOGLE_CLIENT_ID, TURNSTILE_SITE_KEY
 * Secretos (panel de Cloudflare → Worker → Settings → Variables and Secrets):
 *   RESEND_API_KEY, GOOGLE_CLIENT_SECRET, TURNSTILE_SECRET
 * Base de datos: D1 con el nombre de enlace DB (cuentas, sesiones y copia de los mensajes).
 */
import { HttpError, json } from "./util.js";
import { aviones } from "./aviones.js";
import { contacto } from "./contacto.js";
import { correoActivo } from "./correo.js";
import { rutasCuentas } from "./cuentas.js";

const rutas = {
  "GET /api/aviones": aviones,
  "HEAD /api/aviones": aviones,
  "GET /api/config": (request, env) => json({
    db: !!env.DB,
    correo: correoActivo(env),
    cuentas: !!env.DB && correoActivo(env),
    google: !!(env.DB && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    turnstile: env.TURNSTILE_SECRET && env.TURNSTILE_SITE_KEY ? env.TURNSTILE_SITE_KEY : null,
  }, { ttl: 60 }),
  "POST /api/contacto": contacto,
  ...rutasCuentas,
};

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (!pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    const ruta = rutas[`${request.method} ${pathname}`];
    if (!ruta) {
      const existe = Object.keys(rutas).some((k) => k.endsWith(" " + pathname));
      return existe ? json({ error: "Método no permitido" }, { status: 405 }) : env.ASSETS.fetch(request);   // ruta desconocida → página 404
    }
    try {
      return await ruta(request, env, ctx);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message, ...e.extra }, { status: e.status });
      console.error(e);
      return json({ error: "Error interno. Inténtalo de nuevo en unos minutos." }, { status: 500 });
    }
  },
};
