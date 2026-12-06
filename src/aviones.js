/**
 * GET /api/aviones
 *
 * OpenSky Network no acepta conexiones desde los servidores de Cloudflare, así que la descarga
 * la hace GitHub Actions, normalmente cada hora (.github/workflows/aviones.yml), y la publica
 * como archivo de la versión «aviones» del repositorio (variable AVIONES_URL en wrangler.jsonc).
 * Aquí se lee de ahí y se guarda un par de minutos para no pedirla en cada visita. Cada respuesta
 * lleva la hora real de la lectura de OpenSky («time»), y la web la muestra siempre.
 */
import { json } from "./util.js";

const VIGENCIA = 120;          // segundos que se reutiliza la última descarga
const PAUSA_TRAS_FALLO = 30;   // no reintentar antes de 30 s

let mem = { body: null, t: 0 };   // última descarga buena (en memoria del Worker)
let pausaHasta = 0;

export async function aviones(request, env, ctx) {
  const ahora = Date.now();
  if (mem.body && ahora - mem.t < VIGENCIA * 1000) return json(mem.body, { ttl: 60 });

  // Caché de Cloudflare: compartida entre visitantes
  const cache = caches.default, clave = new Request(new URL("/api/aviones", request.url));
  const hit = await cache.match(clave).catch(() => null);
  if (hit) return hit;

  const respaldo = (motivo) => mem.body
    ? json(mem.body, { ttl: 60, headers: { "X-Datos": "ultima-lectura-disponible" } })
    : json({ error: motivo }, { status: 502 });
  if (ahora < pausaHasta) return respaldo("Datos de aviones no disponibles por ahora");

  try {
    if (!env.AVIONES_URL) throw new Error("Falta la variable AVIONES_URL");
    const r = await fetch(env.AVIONES_URL, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`La descarga de aviones respondió ${r.status}`);
    const body = await r.text(), d = JSON.parse(body);
    if (!Array.isArray(d.a) || !d.time) throw new Error("Archivo de aviones con formato inesperado");
    mem = { body, t: ahora };
    await cache.put(clave, json(body, { ttl: VIGENCIA })).catch(() => {});
    return json(body, { ttl: 60 });
  } catch (e) {
    pausaHasta = ahora + PAUSA_TRAS_FALLO * 1000;
    return respaldo(String(e.message || e));
  }
}
