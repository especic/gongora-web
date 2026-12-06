/**
 * Worker de gongora.es (Cloudflare Workers con archivos estáticos).
 *
 * Cloudflare sirve directamente todos los archivos de la web (HTML, CSS, JS y datos).
 * Este código solo se ejecuta para las rutas /api/*; hoy solo existe /api/aviones.
 *
 * /api/aviones pide a OpenSky Network la posición de todos los aviones, la compacta y la
 * guarda para no agotar el cupo diario de OpenSky (consulta del mundo entero = 4 créditos):
 *   · sin cuenta: 400 créditos/día   → como mucho una consulta cada 15 minutos
 *   · con cuenta: 4.000 créditos/día → una consulta cada 90 segundos
 * Para el cupo grande: crea una cuenta gratuita en opensky-network.org, genera un
 * "API client" y añade en Cloudflare los secretos OPENSKY_CLIENT_ID y OPENSKY_CLIENT_SECRET.
 *
 * Dos copias de la última lectura:
 *   · en memoria: funciona en cualquier dirección, también en *.workers.dev;
 *   · en la caché de Cloudflare: compartida entre visitantes (solo actúa con dominio propio).
 * Si OpenSky falla o se agota el cupo, se sirve la última lectura buena (hasta 24 h) con su
 * hora original: la web siempre indica a qué momento corresponden los datos.
 */
const OPENSKY = "https://opensky-network.org/api/states/all";
const TOKEN_URL = "https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token";
const VIGENCIA = { anonimo: 900, cuenta: 90 };   // segundos que se reutiliza una lectura
const RESPALDO = 86400;                          // la última lectura buena sirve hasta 24 h
const PAUSA_TRAS_FALLO = 60;                     // no reintentar OpenSky antes de 60 s

let tok = { v: null, exp: 0 };                   // el token de OpenSky dura 30 min
let mem = { body: null, t: 0, vig: 0 };          // última lectura buena
let pausaHasta = 0;                              // tras un fallo o cupo agotado

async function token(env) {
  if (!env.OPENSKY_CLIENT_ID || !env.OPENSKY_CLIENT_SECRET) return null;
  if (tok.v && Date.now() < tok.exp) return tok.v;
  const r = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: env.OPENSKY_CLIENT_ID, client_secret: env.OPENSKY_CLIENT_SECRET }),
  });
  if (!r.ok) return null;
  const j = await r.json();
  tok = { v: j.access_token, exp: Date.now() + Math.max(60, (j.expires_in || 1800) - 120) * 1000 };
  return tok.v;
}

const json = (body, { ttl = 60, status = 200, extra = {} } = {}) => new Response(body, {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": ttl ? `public, max-age=${ttl}` : "no-store", ...extra },
});
const RESPALDO_HDR = { "X-Datos": "ultima-lectura-disponible" };

async function aviones(request, env, ctx) {
  const ahora = Date.now();
  if (mem.body && ahora - mem.t < mem.vig * 1000) return json(mem.body);

  const cache = caches.default, origin = new URL(request.url).origin;
  const kNueva = new Request(`${origin}/api/aviones`), kRespaldo = new Request(`${origin}/api/aviones?ultima-buena`);
  const hit = await cache.match(kNueva).catch(() => null);
  if (hit) return hit;

  const respaldo = async (motivo) => {
    if (mem.body && ahora - mem.t < RESPALDO * 1000) return json(mem.body, { extra: RESPALDO_HDR });
    const old = await cache.match(kRespaldo).catch(() => null);
    if (old) return json(await old.text(), { extra: RESPALDO_HDR });
    return json(JSON.stringify({ error: motivo }), { ttl: 0, status: 502 });
  };
  if (ahora < pausaHasta) return respaldo("OpenSky no disponible por ahora; se reintentará en breve");

  try {
    const t = await token(env).catch(() => null);
    const r = await fetch(OPENSKY, { headers: t ? { Authorization: `Bearer ${t}` } : {}, signal: AbortSignal.timeout(25000) });
    if (!r.ok) {
      const espera = +r.headers.get("X-Rate-Limit-Retry-After-Seconds") || PAUSA_TRAS_FALLO;
      pausaHasta = ahora + Math.min(espera, 3600) * 1000;
      throw new Error(r.status === 429 ? "Cupo diario de OpenSky agotado" : `OpenSky respondió ${r.status}`);
    }
    const d = await r.json();
    const a = [];
    for (const s of d.states || []) {
      if (s[5] == null || s[6] == null) continue;
      a.push([+s[5].toFixed(3), +s[6].toFixed(3), Math.round(s[13] ?? s[7] ?? 0), +(s[9] ?? 0).toFixed(1),
        Math.round(s[10] ?? 0), (s[1] || "").trim(), s[2], s[8] ? 1 : 0]);
    }
    const body = JSON.stringify({ time: d.time, n: a.length, fuente: "OpenSky Network", a });
    const vig = t ? VIGENCIA.cuenta : VIGENCIA.anonimo;
    mem = { body, t: ahora, vig };
    ctx.waitUntil(Promise.all([
      cache.put(kNueva, json(body, { ttl: vig })),
      cache.put(kRespaldo, json(body, { ttl: RESPALDO })),
    ]).catch(() => {}));
    return json(body);
  } catch (e) {
    if (ahora >= pausaHasta) pausaHasta = ahora + PAUSA_TRAS_FALLO * 1000;
    return respaldo(String(e.message || e));
  }
}

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (pathname === "/api/aviones") {
      if (request.method !== "GET" && request.method !== "HEAD") return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
      return aviones(request, env, ctx);
    }
    return env.ASSETS.fetch(request);   // cualquier otra ruta /api/* → página 404
  },
};
