/**
 * Cloudflare Pages Function → /api/aviones
 * Pide a OpenSky Network las posiciones de todos los aviones, las compacta y las
 * guarda en la caché del borde para no agotar el cupo diario de OpenSky.
 *
 * Cupo de OpenSky para /states/all (mundo entero = 4 créditos por consulta):
 *   · sin cuenta: 400 créditos/día   → como mucho una consulta cada 15 minutos
 *   · con cuenta: 4.000 créditos/día → una consulta cada 90 segundos
 * Para tener el cupo grande: crea una cuenta gratuita en opensky-network.org, genera un
 * "API client" y añade en Cloudflare las variables OPENSKY_CLIENT_ID y OPENSKY_CLIENT_SECRET.
 *
 * Si OpenSky falla o se agota el cupo, se sirve la última lectura buena (hasta 24 h)
 * con su hora original: la web siempre indica a qué momento corresponden los datos.
 */
const TOKEN_URL = "https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token";
let tok = { v: null, exp: 0 };   // el token dura 30 min; se reutiliza mientras viva la instancia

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

const json = (body, { ttl = 60, status = 200, extra = {} } = {}) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": ttl ? `public, max-age=${ttl}` : "no-store", ...extra },
});

export async function onRequestGet({ request, env, waitUntil }) {
  const cache = caches.default, origin = new URL(request.url).origin;
  const fresh = new Request(`${origin}/api/aviones`), stale = new Request(`${origin}/api/aviones?ultima-buena`);
  const hit = await cache.match(fresh).catch(() => null);
  if (hit) return hit;

  const t = await token(env).catch(() => null);
  try {
    const r = await fetch("https://opensky-network.org/api/states/all", { headers: t ? { Authorization: `Bearer ${t}` } : {} });
    if (!r.ok) throw new Error(`OpenSky respondió ${r.status}`);
    const d = await r.json();
    const a = [];
    for (const s of d.states || []) {
      if (s[5] == null || s[6] == null) continue;
      a.push([+s[5].toFixed(3), +s[6].toFixed(3), Math.round(s[13] ?? s[7] ?? 0), +(s[9] ?? 0).toFixed(1),
        Math.round(s[10] ?? 0), (s[1] || "").trim(), s[2], s[8] ? 1 : 0]);
    }
    const body = { time: d.time, n: a.length, fuente: "OpenSky Network", a };
    waitUntil(Promise.all([
      cache.put(fresh, json(body, { ttl: t ? 90 : 900 })),   // reparte el cupo diario de OpenSky
      cache.put(stale, json(body, { ttl: 86400 })),          // copia de seguridad para caídas
    ]).catch(() => {}));
    return json(body);
  } catch (e) {
    const old = await cache.match(stale).catch(() => null);
    if (old) return json(await old.json(), { extra: { "X-Datos": "ultima-lectura-disponible" } });
    return json({ error: String(e.message || e) }, { ttl: 0, status: 502 });
  }
}
