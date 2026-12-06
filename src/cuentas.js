/**
 * Cuentas de socio de gongora.es (gratuitas).
 *
 * · Email y contraseña: la contraseña nunca se guarda; solo su derivación PBKDF2-SHA256
 *   (100.000 iteraciones, sal aleatoria). El correo se confirma con un código de 6 cifras.
 * · Google: inicio de sesión OAuth 2.0 (Google comprueba el correo; no hay contraseña).
 * · Sesión: cookie HttpOnly + Secure + SameSite=Lax con un token aleatorio; en la base de
 *   datos solo se guarda su hash SHA-256. Caduca a los 30 días.
 * · Límites de intentos contra fuerza bruta y comprobación de origen contra CSRF.
 * · Cada socio puede borrar su cuenta y todos sus datos desde su área (RGPD).
 */
import { HttpError, json, leerJSON, exigirMismoOrigen, ip, sha256, aleatorio, limpiar, emailValido, escHTML, db, limitar, comprobarTurnstile } from "./util.js";
import { enviarCorreo, correoActivo, plantilla } from "./correo.js";

const COOKIE = "gs";
const SESION_SEG = 30 * 86400;
const ITERACIONES = 100000;
const CODIGO_SEG = 15 * 60;
const ahora = () => Math.floor(Date.now() / 1000);

/* ---------- Contraseñas ---------- */
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const deB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function derivar(password, sal) {
  const clave = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return b64(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: deB64(sal), iterations: ITERACIONES }, clave, 256));
}
const nuevaSal = () => b64(crypto.getRandomValues(new Uint8Array(16)));
function comprobarPassword(p) {
  if (typeof p !== "string" || p.length < 10) throw new HttpError(400, "La contraseña debe tener al menos 10 caracteres.", { campo: "password" });
  if (p.length > 200) throw new HttpError(400, "La contraseña es demasiado larga.", { campo: "password" });
}

/* ---------- Sesiones ---------- */
const cookieSesion = (token, maxAge = SESION_SEG) => `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
const leerCookie = (request, nombre) => (request.headers.get("Cookie") || "").split(/;\s*/).find((c) => c.startsWith(nombre + "="))?.slice(nombre.length + 1) || null;

async function crearSesion(base, usuarioId) {
  const token = aleatorio(32);
  await base.batch([
    base.prepare("INSERT INTO sesiones (token_hash, usuario_id, expira, creada) VALUES (?1, ?2, ?3, ?4)").bind(await sha256(token), usuarioId, ahora() + SESION_SEG, ahora()),
    base.prepare("UPDATE usuarios SET ultimo_acceso = ?1 WHERE id = ?2").bind(new Date().toISOString(), usuarioId),
  ]);
  if (Math.random() < 0.05) await base.prepare("DELETE FROM sesiones WHERE expira < ?1").bind(ahora()).run();
  return token;
}

export async function usuarioActual(request, env) {
  const token = leerCookie(request, COOKIE), base = await db(env);
  if (!token || !base) return null;
  return base.prepare(`SELECT u.* FROM sesiones s JOIN usuarios u ON u.id = s.usuario_id WHERE s.token_hash = ?1 AND s.expira > ?2`)
    .bind(await sha256(token), ahora()).first();
}

const publico = (u) => u && { id: u.id, nombre: u.nombre, email: u.email, creado: u.creado, google: !!u.google_id, password: !!u.hash };
const conSesion = (data, token, status = 200) => json(data, { status, headers: { "Set-Cookie": cookieSesion(token) } });

/* ---------- Códigos por correo ---------- */
async function enviarCodigo(env, base, email, nombre, tipo) {
  const codigo = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, "0");
  await base.prepare(`INSERT INTO codigos (email, tipo, codigo_hash, expira, intentos) VALUES (?1, ?2, ?3, ?4, 0)
    ON CONFLICT(email, tipo) DO UPDATE SET codigo_hash = ?3, expira = ?4, intentos = 0`)
    .bind(email, tipo, await sha256(codigo + "|" + email), ahora() + CODIGO_SEG).run();
  const registro = tipo === "registro";
  const asunto = registro ? `${codigo} es tu código para activar tu cuenta` : `${codigo} es tu código para cambiar la contraseña`;
  await enviarCorreo(env, {
    to: email,
    subject: asunto,
    text: `Hola, ${nombre}:\n\nTu código es ${codigo}. Caduca en 15 minutos.\n\nSi no has pedido este código, ignora este correo.\n\nGóngora Research · gongora.es`,
    html: plantilla({
      titulo: registro ? "Confirma tu correo" : "Cambia tu contraseña",
      intro: `Hola, ${escHTML(nombre)}. ${registro ? "Escribe este código en gongora.es para activar tu cuenta de socio." : "Escribe este código en gongora.es para elegir una contraseña nueva."}`,
      bloque: `<div style="font-family:SFMono-Regular,Menlo,Consolas,monospace;font-size:34px;letter-spacing:.32em;font-weight:600;padding:18px 0;text-align:center;background:#f7f6f2;border:1px solid #eceae4;border-radius:8px">${codigo}</div>
        <p style="margin:16px 0 0;font-size:13px;color:#8a8e96">Caduca en 15 minutos. Si no lo has pedido tú, ignora este correo: nadie podrá entrar sin el código.</p>`,
    }),
  });
}

async function validarCodigo(base, email, tipo, codigo) {
  const fila = await base.prepare("SELECT * FROM codigos WHERE email = ?1 AND tipo = ?2").bind(email, tipo).first();
  if (!fila || fila.expira < ahora()) throw new HttpError(400, "El código ha caducado. Pide uno nuevo.", { campo: "codigo" });
  if (fila.intentos >= 5) throw new HttpError(429, "Demasiados intentos con este código. Pide uno nuevo.", { campo: "codigo" });
  if (fila.codigo_hash !== await sha256(String(codigo).replace(/\D/g, "") + "|" + email)) {
    await base.prepare("UPDATE codigos SET intentos = intentos + 1 WHERE email = ?1 AND tipo = ?2").bind(email, tipo).run();
    throw new HttpError(400, "El código no es correcto.", { campo: "codigo" });
  }
  await base.prepare("DELETE FROM codigos WHERE email = ?1 AND tipo = ?2").bind(email, tipo).run();
}

/* ---------- Comprobaciones comunes ---------- */
async function preparar(request, env) {
  exigirMismoOrigen(request);
  const base = await db(env);
  if (!base || !correoActivo(env)) throw new HttpError(503, "Las cuentas de socio se están activando. Vuelve a intentarlo en unos días.");
  return { base, d: await leerJSON(request) };
}
const leerEmail = (d) => {
  const email = limpiar(d.email, 254).toLowerCase();
  if (!emailValido(email)) throw new HttpError(400, "Revisa tu correo electrónico.", { campo: "email" });
  return email;
};

/* ---------- Rutas ---------- */
async function registro(request, env) {
  const { base, d } = await preparar(request, env);
  const nombre = limpiar(d.nombre, 80), email = leerEmail(d);
  if (nombre.length < 2) throw new HttpError(400, "Escribe tu nombre.", { campo: "nombre" });
  comprobarPassword(d.password);
  if (!d.acepto) throw new HttpError(400, "Tienes que aceptar la política de privacidad.", { campo: "acepto" });
  await comprobarTurnstile(env, d.turnstile, request);
  await limitar(env, "registro:" + await sha256(ip(request)), 10, 3600);

  const existe = await base.prepare("SELECT * FROM usuarios WHERE email = ?1").bind(email).first();
  if (existe?.verificado) throw new HttpError(409, existe.hash ? "Ya hay una cuenta con este correo. Entra o recupera tu contraseña." : "Ya hay una cuenta con este correo que entra con Google.", { campo: "email" });
  const sal = nuevaSal(), hash = await derivar(d.password, sal);
  if (existe) await base.prepare("UPDATE usuarios SET nombre = ?1, hash = ?2, sal = ?3 WHERE id = ?4").bind(nombre, hash, sal, existe.id).run();
  else await base.prepare("INSERT INTO usuarios (id, email, nombre, hash, sal, verificado, creado) VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6)")
    .bind(crypto.randomUUID(), email, nombre, hash, sal, new Date().toISOString()).run();
  await enviarCodigo(env, base, email, nombre, "registro");
  return json({ ok: true, paso: "verificar", email });
}

async function verificar(request, env) {
  const { base, d } = await preparar(request, env);
  const email = leerEmail(d);
  await limitar(env, "verificar:" + await sha256(ip(request)), 30, 900);
  await validarCodigo(base, email, "registro", d.codigo);
  const u = await base.prepare("UPDATE usuarios SET verificado = 1 WHERE email = ?1 RETURNING *").bind(email).first();
  if (!u) throw new HttpError(404, "No encontramos la cuenta. Vuelve a registrarte.");
  return conSesion({ ok: true, usuario: publico(u), nuevo: true }, await crearSesion(base, u.id));
}

async function reenviar(request, env) {
  const { base, d } = await preparar(request, env);
  const email = leerEmail(d), tipo = d.tipo === "restablecer" ? "restablecer" : "registro";
  await limitar(env, "reenviar:" + email, 4, 3600, "Ya te hemos enviado varios códigos. Revisa también la carpeta de spam.");
  const u = await base.prepare("SELECT * FROM usuarios WHERE email = ?1").bind(email).first();
  if (u && (tipo === "restablecer" ? u.verificado : !u.verificado)) await enviarCodigo(env, base, email, u.nombre, tipo);
  return json({ ok: true });
}

async function entrar(request, env) {
  const { base, d } = await preparar(request, env);
  const email = leerEmail(d);
  await limitar(env, "entrar-ip:" + await sha256(ip(request)), 20, 900);
  await limitar(env, "entrar:" + email, 10, 900, "Demasiados intentos con esta cuenta. Espera 15 minutos o recupera tu contraseña.");
  const u = await base.prepare("SELECT * FROM usuarios WHERE email = ?1").bind(email).first();
  if (u && !u.hash && u.google_id) throw new HttpError(400, "Esta cuenta entra con Google. Usa el botón «Continuar con Google».", { campo: "email" });
  if (!u || !u.hash || (await derivar(String(d.password || ""), u.sal)) !== u.hash) throw new HttpError(401, "Correo o contraseña incorrectos.", { campo: "password" });
  if (!u.verificado) {
    await enviarCodigo(env, base, email, u.nombre, "registro");
    return json({ ok: false, paso: "verificar", email, error: "Confirma tu correo: te hemos enviado un código." }, { status: 403 });
  }
  return conSesion({ ok: true, usuario: publico(u) }, await crearSesion(base, u.id));
}

async function salir(request, env) {
  exigirMismoOrigen(request);
  const token = leerCookie(request, COOKIE), base = await db(env);
  if (token && base) await base.prepare("DELETE FROM sesiones WHERE token_hash = ?1").bind(await sha256(token)).run();
  return json({ ok: true }, { headers: { "Set-Cookie": cookieSesion("", 0) } });
}

async function olvido(request, env) {
  const { base, d } = await preparar(request, env);
  const email = leerEmail(d);
  await limitar(env, "olvido:" + await sha256(ip(request)), 6, 3600);
  const u = await base.prepare("SELECT * FROM usuarios WHERE email = ?1 AND verificado = 1").bind(email).first();
  if (u) await enviarCodigo(env, base, email, u.nombre, "restablecer");
  return json({ ok: true, paso: "restablecer", email });   // misma respuesta exista o no la cuenta
}

async function restablecer(request, env) {
  const { base, d } = await preparar(request, env);
  const email = leerEmail(d);
  comprobarPassword(d.password);
  await limitar(env, "restablecer:" + await sha256(ip(request)), 20, 900);
  await validarCodigo(base, email, "restablecer", d.codigo);
  const sal = nuevaSal();
  const u = await base.prepare("UPDATE usuarios SET hash = ?1, sal = ?2 WHERE email = ?3 RETURNING *").bind(await derivar(d.password, sal), sal, email).first();
  if (!u) throw new HttpError(404, "No encontramos la cuenta.");
  await base.prepare("DELETE FROM sesiones WHERE usuario_id = ?1").bind(u.id).run();   // cierra las demás sesiones
  return conSesion({ ok: true, usuario: publico(u) }, await crearSesion(base, u.id));
}

/* ---------- Google (OAuth 2.0) ---------- */
const destinoSeguro = (v) => (typeof v === "string" && /^\/(?!\/)[\w\-./?=&#%]*$/.test(v) ? v : "/cuenta");
const redireccion = (url, cookies = []) => {
  const h = new Headers({ Location: url, "Cache-Control": "no-store" });
  cookies.forEach((c) => h.append("Set-Cookie", c));
  return new Response(null, { status: 302, headers: h });
};

async function googleInicio(request, env) {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.DB) throw new HttpError(404, "Entrar con Google todavía no está activado.");
  const url = new URL(request.url), estado = aleatorio(18);
  const volver = destinoSeguro(url.searchParams.get("volver"));
  const g = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  g.search = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: `${url.origin}/api/auth/google/vuelta`, response_type: "code", scope: "openid email profile", state: estado, prompt: "select_account" });
  return redireccion(g.href, [`gstate=${estado}.${encodeURIComponent(volver)}; Path=/api/auth/google; HttpOnly; Secure; SameSite=Lax; Max-Age=600`]);
}

async function googleVuelta(request, env) {
  const url = new URL(request.url), base = await db(env);
  const fallo = (motivo) => redireccion(`/socios?error=${encodeURIComponent(motivo)}`, ["gstate=; Path=/api/auth/google; Max-Age=0"]);
  if (!base || !env.GOOGLE_CLIENT_ID) return fallo("Entrar con Google todavía no está activado.");
  const guardado = leerCookie(request, "gstate") || "", corte = guardado.indexOf(".");
  const estado = corte > 0 ? guardado.slice(0, corte) : "", volverCod = guardado.slice(corte + 1);
  if (!estado || estado !== url.searchParams.get("state")) return fallo("La sesión con Google ha caducado. Inténtalo otra vez.");
  if (url.searchParams.get("error") || !url.searchParams.get("code")) return fallo("Has cancelado el acceso con Google.");

  const tok = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ code: url.searchParams.get("code"), client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: `${url.origin}/api/auth/google/vuelta`, grant_type: "authorization_code" }),
  }).then((r) => r.json()).catch(() => ({}));
  if (!tok.id_token) return fallo("Google no ha confirmado el acceso. Inténtalo otra vez.");
  // El id_token llega directamente de Google por HTTPS: basta con comprobar sus campos
  const p = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(tok.id_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))));
  if (!["accounts.google.com", "https://accounts.google.com"].includes(p.iss) || p.aud !== env.GOOGLE_CLIENT_ID || p.exp < ahora() || !p.email_verified || !p.email)
    return fallo("No se ha podido comprobar tu cuenta de Google.");

  const email = String(p.email).toLowerCase(), nombre = limpiar(p.name || p.given_name || email.split("@")[0], 80);
  let u = await base.prepare("SELECT * FROM usuarios WHERE google_id = ?1").bind(p.sub).first();
  let nuevo = false;
  if (!u) {
    u = await base.prepare("SELECT * FROM usuarios WHERE email = ?1").bind(email).first();
    if (u) u = await base.prepare("UPDATE usuarios SET google_id = ?1, verificado = 1 WHERE id = ?2 RETURNING *").bind(p.sub, u.id).first();
    else {
      nuevo = true;
      u = await base.prepare("INSERT INTO usuarios (id, email, nombre, google_id, verificado, creado) VALUES (?1, ?2, ?3, ?4, 1, ?5) RETURNING *")
        .bind(crypto.randomUUID(), email, nombre, p.sub, new Date().toISOString()).first();
    }
  }
  const token = await crearSesion(base, u.id);
  const volver = destinoSeguro(decodeURIComponent(volverCod || ""));
  return redireccion(nuevo ? "/cuenta?bienvenida=1" : volver, [cookieSesion(token), "gstate=; Path=/api/auth/google; Max-Age=0"]);
}

/* ---------- Área de socio ---------- */
async function yo(request, env) {
  return json({ usuario: publico(await usuarioActual(request, env)) });
}

async function exigirUsuario(request, env) {
  const u = await usuarioActual(request, env);
  if (!u) throw new HttpError(401, "Tienes que entrar en tu cuenta.");
  return u;
}

async function listarInformes(request, env) {
  const u = await exigirUsuario(request, env);
  const { results } = await env.DB.prepare("SELECT id, tipo, ref, titulo, creado FROM informes WHERE usuario_id = ?1 ORDER BY creado DESC LIMIT 200").bind(u.id).all();
  return json({ informes: results });
}

async function guardarInforme(request, env) {
  exigirMismoOrigen(request);
  const u = await exigirUsuario(request, env), d = await leerJSON(request, 2000);
  const tipo = limpiar(d.tipo, 20), ref = limpiar(d.ref, 80), titulo = limpiar(d.titulo, 140);
  if (!/^(pais|region|activo)$/.test(tipo) || !ref || !titulo) throw new HttpError(400, "Informe no válido.");
  const { n } = await env.DB.prepare("SELECT COUNT(*) AS n FROM informes WHERE usuario_id = ?1").bind(u.id).first();
  if (n >= 200) throw new HttpError(400, "Has llegado al máximo de 200 informes guardados. Borra alguno.");
  await env.DB.prepare(`INSERT INTO informes (id, usuario_id, tipo, ref, titulo, creado) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
    ON CONFLICT(usuario_id, tipo, ref) DO UPDATE SET titulo = ?5, creado = ?6`).bind(crypto.randomUUID(), u.id, tipo, ref, titulo, new Date().toISOString()).run();
  return json({ ok: true });
}

async function borrarInforme(request, env) {
  exigirMismoOrigen(request);
  const u = await exigirUsuario(request, env);
  await env.DB.prepare("DELETE FROM informes WHERE id = ?1 AND usuario_id = ?2").bind(new URL(request.url).searchParams.get("id"), u.id).run();
  return json({ ok: true });
}

async function borrarCuenta(request, env) {
  exigirMismoOrigen(request);
  const u = await exigirUsuario(request, env), d = await leerJSON(request, 500);
  if (d.confirmar !== "BORRAR") throw new HttpError(400, "Escribe BORRAR para confirmar.", { campo: "confirmar" });
  await env.DB.batch([
    env.DB.prepare("DELETE FROM informes WHERE usuario_id = ?1").bind(u.id),
    env.DB.prepare("DELETE FROM sesiones WHERE usuario_id = ?1").bind(u.id),
    env.DB.prepare("DELETE FROM codigos WHERE email = ?1").bind(u.email),
    env.DB.prepare("DELETE FROM usuarios WHERE id = ?1").bind(u.id),
  ]);
  return json({ ok: true }, { headers: { "Set-Cookie": cookieSesion("", 0) } });
}

export const rutasCuentas = {
  "POST /api/auth/registro": registro,
  "POST /api/auth/verificar": verificar,
  "POST /api/auth/reenviar": reenviar,
  "POST /api/auth/entrar": entrar,
  "POST /api/auth/salir": salir,
  "POST /api/auth/olvido": olvido,
  "POST /api/auth/restablecer": restablecer,
  "GET /api/auth/google": googleInicio,
  "GET /api/auth/google/vuelta": googleVuelta,
  "GET /api/yo": yo,
  "GET /api/informes": listarInformes,
  "POST /api/informes": guardarInforme,
  "DELETE /api/informes": borrarInforme,
  "POST /api/cuenta/borrar": borrarCuenta,
};
