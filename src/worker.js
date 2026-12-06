/**
 * Worker de gongora.es (Cloudflare Workers con archivos estáticos).
 *
 * Cloudflare sirve directamente todos los archivos de la web (HTML, CSS, JS y datos).
 * Este código solo se ejecuta para las rutas /api/*; hoy solo existe /api/aviones.
 *
 * /api/aviones: OpenSky Network no acepta conexiones desde los servidores de Cloudflare,
 * así que la descarga la hace GitHub Actions, normalmente cada hora (.github/workflows/aviones.yml),
 * y la publica como archivo de la versión «aviones» del repositorio (variable AVIONES_URL
 * en wrangler.jsonc). Este Worker la lee de ahí y la guarda un par de minutos para no pedirla
 * en cada visita. Cada respuesta lleva la hora real de la lectura de OpenSky («time»), y la
 * web la muestra siempre.
 */
const VIGENCIA = 120;          // segundos que se reutiliza la última descarga
const PAUSA_TRAS_FALLO = 30;   // no reintentar antes de 30 s

let mem = { body: null, t: 0 };   // última descarga buena (en memoria del Worker)
let pausaHasta = 0;

const json = (body, { ttl = 60, status = 200, extra = {} } = {}) => new Response(body, {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": ttl ? `public, max-age=${ttl}` : "no-store", ...extra },
});

async function aviones(request, env, ctx) {
  const ahora = Date.now();
  if (mem.body && ahora - mem.t < VIGENCIA * 1000) return json(mem.body);

  // Caché de Cloudflare: compartida entre visitantes (solo actúa con dominio propio)
  const cache = caches.default, clave = new Request(new URL("/api/aviones", request.url));
  const hit = await cache.match(clave).catch(() => null);
  if (hit) return hit;

  const respaldo = (motivo) => mem.body
    ? json(mem.body, { extra: { "X-Datos": "ultima-lectura-disponible" } })
    : json(JSON.stringify({ error: motivo }), { ttl: 0, status: 502 });
  if (ahora < pausaHasta) return respaldo("Datos de aviones no disponibles por ahora");

  try {
    if (!env.AVIONES_URL) throw new Error("Falta la variable AVIONES_URL");
    const r = await fetch(env.AVIONES_URL, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`La descarga de aviones respondió ${r.status}`);
    const body = await r.text(), d = JSON.parse(body);
    if (!Array.isArray(d.a) || !d.time) throw new Error("Archivo de aviones con formato inesperado");
    mem = { body, t: ahora };
    ctx.waitUntil(cache.put(clave, json(body, { ttl: VIGENCIA })).catch(() => {}));
    return json(body);
  } catch (e) {
    pausaHasta = ahora + PAUSA_TRAS_FALLO * 1000;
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
