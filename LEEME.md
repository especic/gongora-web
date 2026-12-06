# gongora.es — Góngora Research

Web estática (HTML, CSS y JavaScript sin compilación) con un pequeño Worker para los
aviones, el formulario de contacto y las cuentas de socio. Se aloja gratis en Cloudflare Workers.

## Estructura

```
index.html                    Portada: globo, mapa de la web, España en cifras, socios y módulos
explorar.html                 Mapa de la web: sistema orbital con todas las secciones
terminal.html                 Terminal de mercados
espana.html                   España por comunidades y provincias (INE, Eurostat, Wikidata)
mapa.html                     Mapa económico mundial (Banco Mundial)
transporte.html               Aviones en directo (OpenSky) y estrechos marítimos (FMI PortWatch)
laboratorio.html              Creador de estrategias y backtesting
datos.html                    Data center: catálogo, comparador, muro de percentiles
informes/index.html           Archivo de informes
informes/plantilla-semanal.html  Plantilla del informe semanal
contacto.html                 Formulario de contacto (llega a angel@gongora.es)
socios.html                   Alta y acceso de socios (correo y contraseña, o Google)
cuenta.html                   Área del socio: crear informes, biblioteca y datos de la cuenta
dossier.html                  Informe detallado de un país, una comunidad o provincia, o un activo
privacidad.html               Privacidad, cookies y aviso legal
404.html                      Página para direcciones que no existen

_headers                      Cabeceras de seguridad y caché
_redirects                    Redirecciones permanentes (la antigua /sobre-mi lleva a /contacto)
robots.txt, sitemap.xml       Para buscadores (Google, Bing)
assets/css/style.css          Sistema visual completo (colores en :root)
assets/img/og.png, logo.png   Imagen para compartir en redes y logotipo (para Google)
assets/js/core.js             Cabecera, ticker, ⌘K, cargadores de datos y motor de gráficos
assets/js/sistema.js          El sistema orbital del mapa de la web
assets/js/<página>.js         Lógica de cada página
datos/fred/*.json             Series de FRED descargadas (se generan con el script)
datos/espana/espana.json      España: indicadores por comunidad y provincia, y cargos actuales
datos/mundo/lideres.json      Jefe de Estado y de Gobierno de cada país
datos/catalogo.json           Catálogo ligero (lo usa el buscador ⌘K)
datos/resumen.json            Estadísticas y minigráficos (data center)
src/worker.js                 Worker de Cloudflare: reparte /api/* entre los archivos de abajo
src/aviones.js, contacto.js, cuentas.js, correo.js, util.js
wrangler.jsonc                Configuración de Cloudflare Workers
.assetsignore                 Archivos del proyecto que no se publican en la web
scripts/actualizar_datos.py   Descarga y actualiza las series de FRED
scripts/espana.py             Descarga los datos de España y los cargos actuales
scripts/aviones.py            Descarga de OpenSky la posición de todos los aviones
servidor_local.py             Servidor para probar la web en tu ordenador
.github/workflows/datos.yml   Actualización diaria automática de los datos
.github/workflows/aviones.yml Descarga de los aviones (normalmente cada hora)
```

Al cambiar `style.css` o cualquier `.js`, sube el número `?v=` de los enlaces en los HTML
(por ejemplo `?v=20261207`): así los visitantes no se quedan con la versión anterior en caché.

## Probar la web en tu ordenador

```bash
python3 servidor_local.py
```

Abre http://localhost:8765. El servidor también hace de proxy de OpenSky para los aviones
(OpenSky no permite llamadas directas desde el navegador).

## Actualizar los datos

```bash
python3 scripts/actualizar_datos.py
```

Descarga 186 series de FRED (unos 13 MB) y rehace `catalogo.json` y `resumen.json`. Solo usa
Python estándar. Para añadir una serie, añade una línea a la lista `SERIES` del script con su
código de FRED, nombre, categoría, unidad (compruébala en la ficha de FRED), si es un precio
apto para backtesting y el organismo de origen.

Los datos de España y los cargos actuales:

```bash
python3 scripts/espana.py
```

Tarda menos de un minuto. Descarga del INE y de Eurostat el PIB, el paro, la inflación, la
población y la deuda por comunidad y provincia, y de Wikidata quién gobierna cada sitio
(presidentes autonómicos y de diputación, alcaldes de las capitales, y jefes de Estado y de
Gobierno de cada país). Si una fuente falla, conserva lo que había y lo avisa.

`.github/workflows/datos.yml` ejecuta los dos scripts cada día y sube los datos nuevos;
Cloudflare vuelve a publicar la web sola.

Las divisas (BCE vía Frankfurter), las criptomonedas (Binance), el Banco Mundial y PortWatch
se consultan en directo desde el navegador: no hace falta actualizarlos.

## Los aviones

OpenSky no acepta conexiones desde los servidores de Cloudflare ni desde el navegador del
visitante, así que el recorrido es este:

1. `.github/workflows/aviones.yml` ejecuta `scripts/aviones.py` en GitHub. Está programado
   cada 15 minutos, pero GitHub no garantiza el horario de las tareas programadas y en la
   práctica suele lanzarlo una vez por hora; por eso la web dice «normalmente cada hora».
2. El archivo se publica en la versión **aviones** del repositorio (pestaña *Releases*). No
   crea commits, así que el historial no crece.
3. El Worker (`src/worker.js`) lo lee de ahí y lo sirve en `/api/aviones`.
4. La web muestra siempre la hora de la lectura. Solo pone «En directo» si tiene menos de
   5 minutos.

Si los aviones dejan de actualizarse, mira en GitHub → **Actions → Aviones** si la última
ejecución ha fallado. GitHub desactiva las tareas programadas de un repositorio público tras
60 días sin actividad; si pasa, se reactivan desde esa misma pestaña.

Recomendado: crea una cuenta gratuita en opensky-network.org → Account → **API client** y
añade en GitHub (repositorio → Settings → Secrets and variables → Actions → New repository
secret) `OPENSKY_CLIENT_ID` y `OPENSKY_CLIENT_SECRET`. Con la cuenta, el cupo diario de
OpenSky pasa de 400 a 4.000 créditos (cada lectura del mundo entero gasta 4).

## Publicar un informe nuevo cada semana

1. Copia `informes/plantilla-semanal.html` como `informes/2026-semana-50.html`.
2. Cambia `data-semana="2026-12-04"` por el viernes de cierre. La tabla de mercados y los
   gráficos se calculan solos con los datos hasta ese día, así que no cambian después.
3. Sustituye las zonas resaltadas (`<span class="fill">…</span>`) por tu texto.
4. Añade el informe arriba del todo en `informes/index.html`.

## Publicar la web (GitHub + Cloudflare Workers, gratis)

Repositorio: https://github.com/especic/gongora-web (rama `main`).

### 1. GitHub

- Para subir cambios: `git add -A`, `git commit -m "mensaje"` y `git push`. Si el robot de
  datos ha subido algo antes, haz primero `git pull`.
- GitHub ya no acepta la contraseña de la cuenta: usa un *personal access token* con los
  permisos **repo** y **workflow** (GitHub → Settings → Developer settings → Personal access
  tokens → Tokens (classic)). El Mac lo guarda tras el primer uso.
- **Actions → Actualizar datos** se ejecuta sola cada día a las 06:30 UTC y sube los datos
  nuevos. También se puede lanzar a mano con **Run workflow**.

### 2. Cloudflare Workers

1. dash.cloudflare.com → **Workers & Pages** → **Create** → **Import a repository** →
   autoriza GitHub y elige `gongora-web`.
2. Configuración:
   - Project name: **gongora-web** (tiene que coincidir con `name` en `wrangler.jsonc`)
   - Build command: *(vacío)*
   - Deploy command: `npx wrangler deploy` (el que viene puesto)
3. **Deploy**. En uno o dos minutos tendrás la web en `https://gongora-web.<tu-cuenta>.workers.dev`.
4. Comprueba en esa dirección:
   - que todas las páginas cargan;
   - que `/api/aviones` devuelve datos;
   - que una dirección inventada muestra la página 404.

A partir de aquí, cada cambio que llegue a GitHub (tuyo o del robot de datos) se publica solo.

Cosas que conviene saber:

- La web se sirve sin `.html` en las direcciones: `gongora.es/datos.html` redirige a
  `gongora.es/datos`. Los enlaces antiguos siguen funcionando.
- Solo se publican los archivos de la web. Lo que aparece en `.assetsignore` (scripts,
  configuración, este archivo…) no se puede abrir desde el navegador.
- Nunca subas claves al repositorio: las de OpenSky van en los secretos de GitHub.
- Para probar en tu ordenador con el mismo motor que Cloudflare (necesita Node.js):
  `npx wrangler dev` y abre http://localhost:8787. Sin Node, `python3 servidor_local.py`
  sirve la misma web.

## Contacto y cuentas de socio

Funcionan en el Worker (`src/`). Las cuentas se guardan en una base de datos D1 llamada
`gongora-socios`, que Cloudflare crea sola en el primer despliegue (las tablas las crea el
propio Worker). Las contraseñas se guardan cifradas (PBKDF2) y las sesiones duran 30 días.

Hasta que añadas la clave de correo, el formulario de contacto pide escribir directamente a
angel@gongora.es, el alta de socios avisa de que aún no está abierta y los informes detallados
se ven sin cuenta. Todas se añaden en Cloudflare
→ Workers & Pages → gongora-web → **Settings → Variables and Secrets → Add** (tipo *Secret*),
nunca en el repositorio:

1. **Correo (obligatorio para contacto y altas).** Crea una cuenta gratis en resend.com →
   Domains → Add domain → `gongora.es`. Resend te da unos registros DNS: añádelos en
   Cloudflare → gongora.es → DNS. Usan nombres propios (`send` y `resend._domainkey`) y no
   tocan el MX de Google, así que tu correo sigue igual. Cuando Resend marque el dominio como *Verified*,
   crea una API key (permiso *Sending access*) y guárdala como secreto `RESEND_API_KEY`.
   Los mensajes llegan a `CORREO_DESTINO` y salen de `CORREO_REMITENTE` (en `wrangler.jsonc`).
2. **Entrar con Google (opcional).** console.cloud.google.com → crea un proyecto → APIs y
   servicios → **Pantalla de consentimiento de OAuth** (externa; nombre «Góngora Research»,
   dominio `gongora.es`) → **Credenciales → Crear credenciales → ID de cliente de OAuth** →
   Aplicación web → URI de redirección autorizado:
   `https://gongora.es/api/auth/google/vuelta`. Guarda el ID como `GOOGLE_CLIENT_ID` y el
   secreto como `GOOGLE_CLIENT_SECRET`. Publica la app en la pantalla de consentimiento para
   que pueda entrar cualquiera.
3. **Antibots (opcional).** Cloudflare → Turnstile → Add widget → dominio `gongora.es`, modo
   *Managed*. Guarda la clave del sitio como `TURNSTILE_SITE_KEY` y la secreta como
   `TURNSTILE_SECRET`. Sin ellas, los formularios ya tienen un campo trampa y límite de envíos.

Comprueba el estado en `https://gongora.es/api/config`: dice qué está activo.

Para probarlo en tu ordenador con `npx wrangler dev`, crea un archivo `.dev.vars` (no se sube
ni se publica) con la línea `CORREO_MODO=consola`: los correos se escriben en la terminal en
lugar de enviarse.

## Que gongora.es salga en Google

Cada página ya tiene título, descripción, dirección canónica e imagen para redes, y la
portada lleva los datos estructurados con el nombre y el logotipo. `sitemap.xml` lista las
páginas públicas; las de cuenta e informes personales están marcadas para no indexarse.

1. search.google.com/search-console → **Añadir propiedad → Dominio** → `gongora.es`.
2. Google te da un registro `TXT`. Añádelo en Cloudflare → gongora.es → DNS → Add record
   (tipo TXT, nombre `@`). Vuelve a Search Console y pulsa **Verificar**.
3. **Sitemaps** → escribe `sitemap.xml` → Enviar.
4. **Inspección de URLs** → `https://gongora.es/` → **Solicitar indexación**. Repite con
   `/espana`, `/terminal` y `/mapa`.

Google tarda de unos días a unas semanas en mostrarla. Buscar «gongora.es» o «Góngora
Research» funcionará antes que búsquedas genéricas; lo que más ayuda después es que otras
webs enlacen a la tuya (LinkedIn, GitHub, tu perfil de estudiante…).

## Dejar Shopify y apuntar gongora.es a la nueva web

`gongora.es` está registrado en Shopify. Sus DNS actuales (servidores `ns-cloud-c*.googledomains.com`)
tienen la tienda de Shopify y el correo de Google Workspace (registro MX `smtp.google.com`).

1. Cloudflare → **Add a domain** → `gongora.es` (plan Free). Cloudflare copia los registros
   actuales. En **DNS → Records** comprueba que están, como mínimo:
   - `MX  gongora.es → smtp.google.com` (prioridad 1). Sin él deja de llegar el correo.
   - `TXT gongora.es → google-site-verification=…`
   - Los de Shopify (`A`, `AAAA` y `CNAME www → shops.myshopify.com`), en modo **DNS only**
     (nube gris) mientras la tienda siga activa.
2. Shopify → Configuración → Dominios → `gongora.es` → servidores de nombres personalizados:
   pon los dos que indica Cloudflare. Cloudflare Registrar no admite dominios `.es`, así que no
   intentes transferirlo a Cloudflare; si algún día quieres sacarlo de Shopify, tendrá que ser
   a otro registrador que admita `.es`.
3. Espera a que Cloudflare marque el dominio como **Active** (en `.es` puede tardar horas).
4. Para cambiar a la web nueva: borra en Cloudflare los registros `A`, `AAAA` y `CNAME www` de
   Shopify y en el Worker → Settings → **Domains & Routes** → Add → Custom domain añade
   `gongora.es` y `www.gongora.es`. El certificado HTTPS se crea solo. No toques el MX.
5. Antes de cancelar Shopify, comprueba que la web nueva funciona en gongora.es y que el
   dominio no depende de la suscripción de Shopify (los dominios comprados en Shopify se
   renuevan desde Shopify).

## Fuentes de datos

| Fuente | Uso en la web |
|---|---|
| FRED · Reserva Federal de St. Louis | 186 series: bolsa, tipos, crédito, materias primas, macro, transporte |
| BCE (vía Frankfurter) | 12 tipos de cambio de referencia diarios desde 1999 |
| Binance | Cierres diarios de 6 criptoactivos |
| Banco Mundial | 28 indicadores por país para el mapa y los informes de país |
| INE | PIB, paro, inflación y población por comunidad y provincia; PIB trimestral |
| Eurostat | Población por regiones y deuda pública trimestral |
| Wikidata | Cargos en vigor: presidentes, alcaldes de las capitales, jefes de Estado y de Gobierno |
| FMI PortWatch | Tráfico diario de buques en 28 estrechos marítimos |
| OpenSky Network | Posición de los aviones en vuelo |

Todo el contenido tiene fines educativos y no constituye asesoramiento financiero.
