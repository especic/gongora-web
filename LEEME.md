# gongora.es — Góngora Research

Web estática (HTML, CSS y JavaScript sin compilación) con una función de servidor para
los aviones. Se aloja gratis en Cloudflare Pages.

## Estructura

```
index.html                    Portada: globo, historia con scroll y módulos
terminal.html                 Terminal de mercados
mapa.html                     Mapa económico mundial (Banco Mundial)
transporte.html               Aviones en directo (OpenSky) y estrechos marítimos (FMI PortWatch)
laboratorio.html              Creador de estrategias y backtesting
datos.html                    Data center: catálogo, comparador, muro de percentiles
informes/index.html           Archivo de informes
informes/plantilla-semanal.html  Plantilla del informe semanal
sobre-mi.html                 Sobre mí
404.html                      Página para direcciones que no existen

_headers                      Cabeceras de seguridad y caché (Cloudflare Pages)
robots.txt, sitemap.xml       Para buscadores (Google, Bing)
assets/css/style.css          Sistema visual completo (colores en :root)
assets/js/core.js             Cabecera, ticker, ⌘K, cargadores de datos y motor de gráficos
assets/js/<página>.js         Lógica de cada página
datos/fred/*.json             Series de FRED descargadas (se generan con el script)
datos/catalogo.json           Catálogo ligero (lo usa el buscador ⌘K)
datos/resumen.json            Estadísticas y minigráficos (data center)
functions/api/aviones.js      Función de Cloudflare Pages: proxy de OpenSky
scripts/actualizar_datos.py   Descarga y actualiza las series de FRED
servidor_local.py             Servidor para probar la web en tu ordenador
.github/workflows/datos.yml   Actualización diaria automática de los datos
```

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

Si subes la web a GitHub, `.github/workflows/datos.yml` ejecuta el script cada día laborable
y sube los datos nuevos; Cloudflare Pages vuelve a publicar la web sola.

Las divisas (BCE vía Frankfurter), las criptomonedas (Binance), el Banco Mundial y PortWatch
se consultan en directo desde el navegador: no hace falta actualizarlos.

## Publicar un informe nuevo cada semana

1. Copia `informes/plantilla-semanal.html` como `informes/2026-semana-50.html`.
2. Cambia `data-semana="2026-12-04"` por el viernes de cierre. La tabla de mercados y los
   gráficos se calculan solos con los datos hasta ese día, así que no cambian después.
3. Sustituye las zonas resaltadas (`<span class="fill">…</span>`) por tu texto.
4. Añade el informe arriba del todo en `informes/index.html`.

## Publicar la web (GitHub + Cloudflare Pages, gratis)

Esta carpeta ya es un repositorio git con un primer commit en la rama `main`.

### 1. Subirla a GitHub

1. En github.com → **New repository**. Nombre, por ejemplo, `gongora-web`. Público o
   privado, como prefieras. **No** marques «Add a README», «.gitignore» ni licencia: el
   repositorio tiene que estar vacío.
2. Desde esta carpeta, en el Terminal (cambia `TU-USUARIO` por tu usuario de GitHub):

   ```bash
   git remote add origin https://github.com/TU-USUARIO/gongora-web.git
   git push -u origin main
   ```

   GitHub ya no acepta la contraseña de la cuenta: si te la pide, usa un *personal access
   token* (GitHub → Settings → Developer settings → Personal access tokens) o sube la carpeta
   con GitHub Desktop (File → Add local repository → Publish repository).
3. En el repositorio → **Actions**: si te pide activarlas, actívalas. Lanza a mano
   «Actualizar datos» (Run workflow) y comprueba que termina en verde. Desde entonces se
   ejecuta sola cada día laborable a las 06:30 UTC.

### 2. Publicarla en Cloudflare Pages

1. dash.cloudflare.com → **Workers & Pages** → **Create** → pestaña **Pages** →
   **Import an existing Git repository** → autoriza GitHub y elige el repositorio.
   (Si solo ves la opción de Workers, busca el enlace para crear un proyecto de Pages.)
2. Configuración de build:
   - Framework preset: **None**
   - Build command: *(vacío)*
   - Build output directory: `/`
3. **Save and Deploy**. En un minuto tendrás la web en `https://<proyecto>.pages.dev`.
4. Comprueba en esa dirección:
   - que todas las páginas cargan;
   - que `https://<proyecto>.pages.dev/api/aviones` devuelve datos (la carpeta `functions/`
     se convierte sola en esa ruta);
   - que una dirección inventada muestra la página 404.
5. Recomendado: crea una cuenta gratuita en opensky-network.org → Account → **API client**,
   y añade en Cloudflare (proyecto → Settings → Variables and secrets, tipo *Secret*)
   `OPENSKY_CLIENT_ID` y `OPENSKY_CLIENT_SECRET`. Vuelve a desplegar para que se apliquen.
   Sin cuenta, OpenSky permite unas 100 consultas al día del mundo entero, así que los
   aviones se refrescan como mucho cada 15 minutos; con cuenta, cada 90 segundos.

A partir de aquí, cada cambio que subas a GitHub (tuyo o del robot de datos) se publica solo.

Cosas que conviene saber:

- Cloudflare quita el `.html` de las direcciones: `gongora.es/datos.html` pasa a
  `gongora.es/datos`. Los enlaces antiguos siguen funcionando porque redirige solo.
- Todo lo que hay en la carpeta se publica, también `scripts/`, `servidor_local.py` y este
  archivo. No contienen ninguna clave; las claves de OpenSky solo existen en Cloudflare.
- Nunca subas claves al repositorio. Para probar la función con claves en tu ordenador,
  usa un archivo `.dev.vars` (ya está en `.gitignore`).

## Dejar Shopify y apuntar gongora.es a la nueva web

- Si compraste el dominio **en Shopify**: Shopify → Configuración → Dominios. Puedes editar
  los registros DNS ahí o transferir el dominio a otro registrador (por ejemplo, Cloudflare).
- Si lo compraste **en otro sitio**: cambia los DNS desde ese panel.
- En Cloudflare Pages → Custom domains → añade `gongora.es` y también `www.gongora.es`;
  te indica qué registros poner. El certificado HTTPS se crea solo.
- Antes de cancelar Shopify, comprueba que la web nueva ya funciona en gongora.es.

## Fuentes de datos

| Fuente | Uso en la web |
|---|---|
| FRED · Reserva Federal de St. Louis | 186 series: bolsa, tipos, crédito, materias primas, macro, transporte |
| BCE (vía Frankfurter) | 12 tipos de cambio de referencia diarios desde 1999 |
| Binance | Cierres diarios de 6 criptoactivos |
| Banco Mundial | 28 indicadores por país para el mapa |
| FMI PortWatch | Tráfico diario de buques en 28 estrechos marítimos |
| OpenSky Network | Posición de los aviones en vuelo |

Todo el contenido tiene fines educativos y no constituye asesoramiento financiero.
