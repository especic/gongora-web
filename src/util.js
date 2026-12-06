/**
 * Utilidades comunes del Worker: respuestas JSON, errores, lectura segura de peticiones,
 * comprobación de origen, límites de uso y tablas de la base de datos (Cloudflare D1).
 */

export class HttpError extends Error {
  constructor(status, message, extra = {}) { super(message); this.status = status; this.extra = extra; }
}

export const json = (data, { status = 200, headers = {}, ttl = 0 } = {}) => new Response(
  typeof data === "string" ? data : JSON.stringify(data),
  { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": ttl ? `public, max-age=${ttl}` : "no-store", ...headers } },
);

export async function leerJSON(request, max = 20000) {
  if (!/application\/json/.test(request.headers.get("Content-Type") || "")) throw new HttpError(415, "Formato no admitido");
  const texto = await request.text();
  if (texto.length > max) throw new HttpError(413, "El mensaje es demasiado largo");
  try { return JSON.parse(texto); } catch { throw new HttpError(400, "Formato no válido"); }
}

/** Las peticiones que cambian datos solo se aceptan desde la propia web (protección CSRF). */
export function exigirMismoOrigen(request) {
  const origen = request.headers.get("Origin");
  if (origen && new URL(origen).host !== new URL(request.url).host) throw new HttpError(403, "Origen no permitido");
}

export const ip = (request) => request.headers.get("CF-Connecting-IP") || "0.0.0.0";

export async function sha256(texto) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const aleatorio = (bytes = 32) => {
  const a = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...a)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

export const limpiar = (s, max) => String(s ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim().slice(0, max);
export const emailValido = (e) => /^[^\s@<>()[\]\\,;:"]{1,64}@[^\s@<>()[\]\\,;:"]+\.[a-z]{2,24}$/i.test(e) && e.length <= 254;
export const escHTML = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/* ---------- Base de datos (D1) ---------- */
let tablasListas = false;
export async function db(env) {
  if (!env.DB) return null;
  if (!tablasListas) {
    await env.DB.batch([
      env.DB.prepare(`CREATE TABLE IF NOT EXISTS usuarios (
        id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, nombre TEXT NOT NULL, hash TEXT, sal TEXT,
        google_id TEXT UNIQUE, verificado INTEGER NOT NULL DEFAULT 0, creado TEXT NOT NULL, ultimo_acceso TEXT)`),
      env.DB.prepare(`CREATE TABLE IF NOT EXISTS sesiones (
        token_hash TEXT PRIMARY KEY, usuario_id TEXT NOT NULL, expira INTEGER NOT NULL, creada INTEGER NOT NULL)`),
      env.DB.prepare(`CREATE TABLE IF NOT EXISTS codigos (
        email TEXT NOT NULL, tipo TEXT NOT NULL, codigo_hash TEXT NOT NULL, expira INTEGER NOT NULL,
        intentos INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (email, tipo))`),
      env.DB.prepare(`CREATE TABLE IF NOT EXISTS informes (
        id TEXT PRIMARY KEY, usuario_id TEXT NOT NULL, tipo TEXT NOT NULL, ref TEXT NOT NULL,
        titulo TEXT NOT NULL, creado TEXT NOT NULL, UNIQUE (usuario_id, tipo, ref))`),
      env.DB.prepare(`CREATE TABLE IF NOT EXISTS contactos (
        id TEXT PRIMARY KEY, nombre TEXT, email TEXT, organizacion TEXT, tipo TEXT, asunto TEXT,
        mensaje TEXT, creado TEXT NOT NULL, enviado INTEGER NOT NULL DEFAULT 0)`),
      env.DB.prepare(`CREATE TABLE IF NOT EXISTS limites (clave TEXT PRIMARY KEY, n INTEGER NOT NULL, hasta INTEGER NOT NULL)`),
    ]);
    tablasListas = true;
  }
  return env.DB;
}

/* ---------- Límites de uso (contra abusos y fuerza bruta) ---------- */
const memLimites = new Map();
export async function limitar(env, clave, max, ventanaSeg, mensaje = "Demasiados intentos. Espera unos minutos y vuelve a probar.") {
  const ahora = Math.floor(Date.now() / 1000);
  const base = await db(env);
  let n;
  if (base) {
    const fila = await base.prepare(
      `INSERT INTO limites (clave, n, hasta) VALUES (?1, 1, ?2)
       ON CONFLICT(clave) DO UPDATE SET
         n = CASE WHEN limites.hasta < ?3 THEN 1 ELSE limites.n + 1 END,
         hasta = CASE WHEN limites.hasta < ?3 THEN ?2 ELSE limites.hasta END
       RETURNING n`).bind(clave, ahora + ventanaSeg, ahora).first();
    n = fila.n;
  } else {
    const e = memLimites.get(clave);
    if (!e || e.hasta < ahora) memLimites.set(clave, { n: 1, hasta: ahora + ventanaSeg });
    else e.n++;
    n = memLimites.get(clave).n;
  }
  if (n > max) throw new HttpError(429, mensaje);
}

/* ---------- Turnstile (verificación anti-bots de Cloudflare, opcional) ---------- */
export async function comprobarTurnstile(env, token, request) {
  if (!env.TURNSTILE_SECRET) return;   // sin configurar: se confía en el resto de protecciones
  if (!token) throw new HttpError(400, "Falta la verificación anti-bots");
  const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token, remoteip: ip(request) }),
  }).then((x) => x.json()).catch(() => ({ success: false }));
  if (!r.success) throw new HttpError(400, "No se pudo comprobar que no eres un robot. Recarga la página.");
}
