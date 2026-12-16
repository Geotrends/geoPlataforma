# Documentación técnica — GeoPlataforma

Sitio web corporativo de **Geotrends / GeoPlataforma**: ingeniería acústica, analítica geoespacial, IoT, mapas de ruido y soluciones para ciudades e industria.

**Dominio de producción:** `https://es.geotrends.co`

---

## Tabla de contenidos

1. [Resumen del proyecto](#1-resumen-del-proyecto)
2. [Stack tecnológico](#2-stack-tecnológico)
3. [Arquitectura general](#3-arquitectura-general)
4. [Estructura de carpetas](#4-estructura-de-carpetas)
5. [Backend: `server.js`](#5-backend-serverjs)
6. [Vistas (HTML)](#6-vistas-html)
7. [Estilos (CSS)](#7-estilos-css)
8. [Lógica del cliente (JavaScript)](#8-lógica-del-cliente-javascript)
9. [Medios e imágenes](#9-medios-e-imágenes)
10. [Sistema bilingüe (ES / EN)](#10-sistema-bilingüe-es--en)
11. [Páginas y sus recursos](#11-páginas-y-sus-recursos)
12. [Proyectos: datos y galerías](#12-proyectos-datos-y-galerías)
13. [Formulario de contacto](#13-formulario-de-contacto)
14. [SEO, analytics y cookies](#14-seo-analytics-y-cookies)
15. [Scripts de mantenimiento](#15-scripts-de-mantenimiento)
16. [Despliegue](#16-despliegue)
17. [Desarrollo local](#17-desarrollo-local)
18. [Convenciones para extender el sitio](#18-convenciones-para-extender-el-sitio)

---

## 1. Resumen del proyecto

GeoPlataforma es un **sitio web multi-página (MPA)** construido con HTML, CSS y JavaScript vanilla. No usa frameworks de frontend (React, Vue, etc.) ni bundlers (Webpack, Vite).

El patrón arquitectónico es:

| Capa | Ubicación | Rol |
|------|-----------|-----|
| **Vistas** | `public/html/` | Estructura y contenido de cada página |
| **Estilos** | `public/css/` | Presentación, tema oscuro, responsive |
| **Lógica** | `public/js/` | Interactividad por página y módulos compartidos |
| **Medios** | `public/img_video/` | Imágenes, vídeos, iconos |
| **Servidor local** | `server.js` | Solo desarrollo: rutas limpias, i18n, 404, archivos estáticos |

Producción es un **sitio estático en S3 + CloudFront** (solo la carpeta `public/`, con una CloudFront Function para rutas limpias; ver `docs/AWS_DEPLOY.md`). `server.js` es únicamente un servidor local de desarrollo: rutas `/nosotros`, detección de idioma y 404; no tiene API.

---

## 2. Stack tecnológico

### Backend / runtime

| Tecnología | Versión | Uso |
|------------|---------|-----|
| **Node.js** | — | Servidor local y despliegues con Express |
| **Express** | ^4.18 | Servidor HTTP, rutas, estáticos, API |

### Frontend

| Tecnología | Uso |
|------------|-----|
| **HTML5** | Páginas semánticas, SEO, JSON-LD |
| **CSS3** | Variables CSS, `@import`, glassmorphism, animaciones |
| **JavaScript (ES5/ES6 IIFE)** | Sin transpilación; módulos en archivos separados |
| **Google Analytics 4** | `G-2N3W909JPC` (carga condicional tras consentimiento de cookies) |
| **Web3Forms** | Envío del formulario de contacto desde el navegador |

### Herramientas auxiliares

| Herramienta | Archivo | Uso |
|-------------|---------|-----|
| **Python + Pillow** | `convert_to_webp.py` | Conversión masiva de imágenes a WebP |
| **Python** | `remove_original_images.py` | Limpieza de originales tras conversión |
| **Node scripts** | `scripts/` | Generación de páginas EN, parches SEO |

### Infraestructura

| Plataforma | Configuración |
|------------|---------------|
| **AWS S3 + CloudFront** | `.github/workflows/deploy-aws-static.yml`, `docs/AWS_DEPLOY.md` |

---

## 3. Arquitectura general

```mermaid
flowchart TB
    subgraph Cliente["Navegador"]
        HTML["public/html/*.html"]
        CSS["public/css/"]
        JS["public/js/"]
        MEDIA["public/img_video/"]
    end

    subgraph Servidor["server.js (Express)"]
        ROUTES["Rutas limpias /nosotros, /en/..."]
        I18N["Detección idioma cookie + Accept-Language"]
        STATIC["express.static: /css, /js, /img_video, /cookies"]
    end

    subgraph Externo["Servicios externos"]
        GA4["Google Analytics 4"]
        W3F["Web3Forms API"]
    end

    Cliente --> Servidor
    HTML --> CSS
    HTML --> JS
    HTML --> MEDIA
    JS --> W3F
    JS --> GA4
```

### Flujo de una petición (modo Express)

1. El usuario visita `/ciudades` o `/en/contacto`.
2. `redirectUrlToMatchLangCookie` alinea la URL con la cookie `site_lang` (si existe).
3. `detectPreferredLang` puede redirigir a `/en/...` según `Accept-Language`.
4. `sendHtmlPage` resuelve el archivo en `public/html/` o `public/html/en/`.
5. El HTML carga CSS/JS con rutas absolutas (`/js/...`) o relativas (`../css/...`).
6. Los scripts compartidos inicializan navbar, tema, transiciones, cookies, etc.

### Patrón de composición de una página

Todas las páginas siguen la misma plantilla mental:

```
<head>
  meta SEO + JSON-LD
  <script src="/js/theme.js"> (fija data-theme antes de pintar)
  index.css          ← base global (navbar, footer, tema)
  [página].css       ← estilos específicos
  transitions.css    ← animaciones entre páginas
  cookie-banner.css
</head>
<body class="page-[nombre]">
  <nav> ... navbar compartido ... </nav>
  <main> ... contenido de la página ... </main>
  <footer> ... footer compartido ... </footer>
  <script> módulos compartidos + específicos de página </script>
</body>
```

---

## 4. Estructura de carpetas

```
geoPlataforma/
├── public/                      # Todo el sitio estático (se despliega a S3)
│   ├── html/                    # VISTAS — páginas HTML
│   │   ├── index.html           # Home (ES)
│   │   ├── nosotros.html
│   │   ├── contacto.html
│   │   ├── ciudades.html
│   │   ├── industria.html
│   │   ├── blog.html
│   │   ├── blog-detalle.html
│   │   ├── proyectos.html          # ciudades + industria en una sola lista
│   │   ├── proyectos-ciudades.html, proyectos-industria.html  # redirigen a proyectos.html
│   │   ├── proyecto-detalle.html   # redirige a proyectos.html (conserva la query)
│   │   ├── trabaja-con-nosotros.html
│   │   ├── representaciones-distribucion.html
│   │   ├── politicas-privacidad.html
│   │   ├── google5a5ea90ecf516a08.html   # Verificación Google Search Console
│   │   ├── en/                  # Espejo inglés de las páginas anteriores
│   │   └── proyectos/data/      # Datos JS de galerías por proyecto
│   ├── css/                     # ESTILOS
│   │   ├── index.css            # Entry point home (importa todo home/)
│   │   ├── theme.css            # Variables y modo oscuro
│   │   ├── responsive.css       # Media queries globales
│   │   ├── transitions.css      # Fade entre páginas
│   │   ├── scroll-top.css
│   │   ├── navbar/navbar.css
│   │   ├── home/                # Secciones del index (hero, wind, faq…)
│   │   ├── pages/               # Páginas internas (about, contacto, blog…)
│   │   ├── servicios/           # ciudades.css, (industria usa ciudades.css)
│   │   └── proyectos/           # Listados y detalle de proyectos
│   ├── js/                      # LÓGICA
│   │   ├── nav.js               # Navbar, dropdowns, hamburguesa
│   │   ├── theme.js             # Tema oscuro + favicon
│   │   ├── lang-nav.js          # Selector de idioma + cookie site_lang
│   │   ├── transitions.js       # Transiciones entre páginas
│   │   ├── lazy-videos.js       # Carga diferida de vídeos
│   │   ├── smooth-wheel.js      # Scroll suave en desktop
│   │   ├── scroll-top.js        # Botón volver arriba
│   │   ├── inicio/              # Lógica exclusiva del home
│   │   ├── contacto/
│   │   ├── nosotros/
│   │   ├── servicios/
│   │   ├── proyectos/
│   │   ├── blog/
│   │   └── trabaja/
│   ├── img_video/               # MEDIOS (webp, mp4, svg)
│   ├── cookies/                 # Banner de consentimiento (HTML/CSS/JS)
│   ├── sitemap.xml
│   ├── robots.txt
│   └── favicon.ico
├── server.js                    # Servidor Express
├── package.json
├── convert_to_webp.py           # Utilidad de optimización de imágenes
├── remove_original_images.py
├── scripts/                     # Scripts Node de build/mantenimiento
│   ├── generate-en-pages.js     # Genera páginas EN desde ES
│   ├── apply-seo-jsonld-hreflang.js
│   └── patch-trabaja-con-nosotros.js
├── docs/
│   ├── DOCUMENTACION.md         # Este archivo
│   └── AWS_DEPLOY.md
├── .github/workflows/
│   └── deploy-aws-static.yml    # CI/CD → S3 + CloudFront
└── img/                         # Assets de diseño / borradores (no servidos en prod)
```

---

## 5. Backend: `server.js`

Express actúa como **servidor de archivos estáticos selectivo** + **enrutador de páginas HTML** + **API mínima**.

### Archivos estáticos expuestos

| Ruta URL | Carpeta en disco |
|----------|------------------|
| `/css/*` | `public/css/` |
| `/js/*` | `public/js/` |
| `/img_video/*` | `public/img_video/` (MP4 sin caché agresiva) |
| `/cookies/*` | `public/cookies/` |
| `/proyectos/data/*` | `public/html/proyectos/data/` |
| `/favicon.ico` | `public/img_video/brand/favicon-192.png` |
| `/sitemap.xml`, `/robots.txt` | `public/` |

> Express **no** sirve `public/html/` como estático directo. Las páginas HTML se entregan mediante rutas dedicadas para soportar URLs limpias.

### Rutas HTML

| URL | Archivo servido |
|-----|-----------------|
| `/` | `public/html/index.html` (o redirección a `/en`) |
| `/nosotros` | `public/html/nosotros.html` |
| `/en/nosotros` | `public/html/en/nosotros.html` |
| `/:page` | `public/html/:page.html` |
| `/:page.html` | `public/html/:page.html` |

### Internacionalización en servidor

| Mecanismo | Descripción |
|-----------|-------------|
| Cookie `site_lang` | Valores `es` o `en`. Se escribe en `/prefer-es` y `/prefer-en`, o desde `lang-nav.js` al elegir idioma |
| `Accept-Language` | Si no hay cookie, se parsea el header HTTP (con calidad `q`) |
| Redirección automática | Usuarios con preferencia EN van a `/en/...` (excepto crawlers) |
| Alineación cookie ↔ URL | Si la cookie dice `es` y visitas `/en/foo`, redirige a `/foo` |

> El endpoint `POST /api/contacto` (Nodemailer/SMTP) se eliminó en la Fase 5: el formulario usa Web3Forms desde el navegador.

---

## 6. Vistas (HTML)

### Páginas en español (`public/html/`)

| Archivo | Ruta limpia | Descripción |
|---------|-------------|-------------|
| `index.html` | `/` | Página principal con hero, servicios, tecnologías, FAQ |
| `nosotros.html` | `/nosotros` | Equipo, propósito, valores, reconocimientos |
| `contacto.html` | `/contacto` | Formulario, mapa, datos de contacto |
| `ciudades.html` | `/ciudades` | Servicios sector ciudades (paneles por hash) |
| `industria.html` | `/industria` | Servicios sector industria |
| `proyectos.html` | `/proyectos` | Portafolio de proyectos (ciudades e industria, con badges y filtros) |
| `proyectos-ciudades.html`, `proyectos-industria.html` | — | Redirigen a `proyectos.html` |
| `proyecto-detalle.html` | — | Redirige a `proyectos.html` (el detalle vive en el panel de esa página) |
| `blog.html` | `/blog` | Listado de artículos |
| `blog-detalle.html` | `/blog-detalle` | Artículo individual |
| `trabaja-con-nosotros.html` | `/trabaja-con-nosotros` | Vacantes y carrusel |
| `representaciones-distribucion.html` | `/representaciones-distribucion` | Partners y distribución |
| `politicas-privacidad.html` | `/politicas-privacidad` | Política de privacidad y cookies |

### Páginas en inglés (`public/html/en/`)

Mismo conjunto de páginas con `lang="en"` y textos traducidos. Se generan/actualizan con `scripts/generate-en-pages.js`.

### Elementos comunes en todas las vistas

- **Navbar** con dropdowns de Servicios y Proyectos (paneles laterales con enlaces ancla).
- **Selector de idioma** (banderas ES / EN).
- **Footer** con navegación, redes sociales (LinkedIn, Instagram, WhatsApp), dirección y horario.
- **Meta tags SEO:** `title`, `description`, `canonical`, `hreflang`, Open Graph, JSON-LD (`Organization` + `WebSite`).
- **Clase en `<body>`** para estilos específicos: `page-home`, `page-contacto`, `page-about`, `page-servicios`, etc.

### Home: secciones principales (`index.html`)

| Sección CSS | Contenido |
|-------------|-----------|
| `.hero` | Vídeo de fondo, logo, título principal |
| `.geotrends-section` | Presentación startup + vídeo IoT |
| `.wind-section` | Carrusel de servicios (Ciudades / Industria) |
| `.tech-section` | Iconos de tecnologías |
| `.process-section` | Proceso de trabajo |
| `.dashboard-section` | Dashboard / plataforma |
| `.recon-section` | Reconocimientos |
| `.faq-section` | Preguntas frecuentes |
| `.join-team-section` | CTA trabaja con nosotros |

---

## 7. Estilos (CSS)

### Entry point global: `index.css`

Aunque se llama `index.css`, se importa en **casi todas las páginas** como base compartida:

```css
@import url('home/base.css');      /* Reset, tipografía, utilidades */
@import url('navbar/navbar.css');  /* Barra de navegación */
@import url('theme.css');          /* Paleta y modo oscuro */
@import url('home/hero.css');      /* Estilos hero (también reutilizados) */
/* ... más secciones home ... */
@import url('home/footer.css');
@import url('scroll-top.css');
@import url('responsive.css');
```

### `theme.css`

- Tokens de marca en `css/brand.css` (`--gt-verde-bosque`, `--gt-gris-profundo`, `--gt-blanco`, `--gt-lime`, etc.), según el Brandbook GT. Acentos finales en `css/brand-accents.css`.
- Tema oscuro por defecto y claro opcional: `data-theme="dark"|"light"` en `<html>`, botón en el navbar y preferencia en `localStorage` (`gt-theme`).
- Inter es la única tipografía de texto; Kumbh Sans es exclusiva del logotipo (ya viene dentro de las imágenes).
- Logos y ondas: `img_video/brand/` (generados con `node scripts/brand-assets.mjs <carpeta-oficial>`).
- Estilos glassmorphism para navbar, cards y componentes en dark mode.
- El tema se fuerza a oscuro vía script inline en `<head>` y `theme.js`.

### Organización por dominio

| Carpeta / archivo | Responsabilidad |
|-------------------|-----------------|
| `css/home/` | Una hoja por sección del index (hero, wind, tech, faq…) |
| `css/pages/` | `about.css`, `contacto.css`, `blog.css`, `trabaja-nosotros.css` |
| `css/servicios/ciudades.css` | Layout de paneles laterales en ciudades e industria |
| `css/proyectos/` | Grid de proyectos y página de detalle |
| `css/navbar/navbar.css` | Dropdowns, hamburguesa, paneles de servicios |
| `css/transitions.css` | Clases `.page-transitioning`, `.reveal-item`, entrada/salida |
| `css/responsive.css` | Breakpoints globales (navbar colapsa ~1100px) |

### Patrón de carga por página

```
index.css          → siempre (base + navbar + footer + tema)
[pagina].css       → solo en esa página
transitions.css    → siempre
cookie-banner.css  → siempre
```

---

## 8. Lógica del cliente (JavaScript)

Todos los scripts usan **IIFE** (`(function() { ... })();`) sin módulos ES6. Se cargan con `<script src="...">` en orden de dependencia.

### Módulos compartidos (casi todas las páginas)

| Archivo | Función |
|---------|---------|
| `transitions.js` | Fade al navegar entre páginas; scroll al top al cargar |
| `lazy-videos.js` | Carga diferida de `<video>`; expone `window.geoLazyVideosRefresh()` |
| `lang-nav.js` | Calcula URLs ES/EN; escribe cookie `site_lang` al cambiar idioma |
| `nav.js` | Dropdowns Servicios/Proyectos, menú hamburguesa móvil, overlay |
| `theme.js` | Aplica `data-theme` (oscuro por defecto, claro opcional) e inyecta el botón de tema en el navbar |
| `smooth-wheel.js` | Scroll suave con rueda en desktop (respeta `prefers-reduced-motion`) |
| `scroll-top.js` | Crea y controla botón flotante “volver arriba” |
| `cookies/cookie-banner.js` | Banner GDPR; carga GA4 solo tras aceptar |

### Módulos por página

| Archivo | Página(s) | Función |
|---------|-----------|---------|
| `inicio/inicio.js` | `index.html` | Hero vídeo fallback, navbar por sección, carruseles wind/tech/faq |
| `nosotros/nosotros.js` | `nosotros.html` | Paneles Quiénes somos / Propósito / Valores; equipo; reconocimientos |
| `contacto/contacto.js` | `contacto.html` | Envío formulario vía Web3Forms |
| `servicios/ciudades.js` | `ciudades.html`, `industria.html` | Barra de pills, paneles por `#hash`, animaciones |
| `servicios/industria.js` | `industria.html` | Lógica adicional específica industria |
| `proyectos/proyectos.js` | `proyectos.html` | Badges, filtros por tipo y servicio, búsqueda por texto, carrusel y panel de detalle |
| `blog/blog.js` | `blog.html` | Búsqueda (placeholder) |
| `trabaja/trabaja-carousel.js` | `trabaja-con-nosotros.html` | Carrusel de vacantes, modal móvil |

### Orden típico de scripts (ejemplo contacto)

```html
<script src="../js/transitions.js"></script>
<script src="../js/lazy-videos.js"></script>
<script src="../js/contacto/contacto.js"></script>  <!-- específico -->
<script src="/js/lang-nav.js"></script>
<script src="../js/nav.js"></script>
<script src="../js/theme.js"></script>
<script src="../js/smooth-wheel.js"></script>
<script src="../js/scroll-top.js"></script>
<script src="/cookies/cookie-banner.js"></script>
```

> Nota: algunos scripts usan ruta absoluta (`/js/lang-nav.js`) y otros relativa (`../js/nav.js`). Ambas funcionan con Express; en S3/CloudFront las rutas absolutas apuntan a la raíz del bucket.

### “Librerías” del proyecto

No hay `node_modules` en el frontend. Las “librerías” son **módulos propios reutilizables**:

| Módulo | API pública | Consumidores |
|--------|-------------|--------------|
| `lazy-videos.js` | `window.geoLazyVideosRefresh()` | Proyectos al filtrar cards |
| `lang-nav.js` | Cookie `site_lang`, enlaces `.nav-lang-option` | Todas las páginas |
| `cookie-banner.js` | Cookie `geo_cookie_consent` | Todas las páginas |
| `transitions.js` | Clases CSS en `body` | Navegación interna |

Para añadir un módulo compartido: crear el `.js` en `public/js/`, incluirlo en las páginas que lo necesiten, y opcionalmente exponer funciones en `window` si otros scripts deben llamarlo.

---

## 9. Medios e imágenes

### Carpeta `public/img_video/`

| Subcarpeta | Contenido |
|------------|-----------|
| `home/` | Hero, logos, favicon, vídeos IoT/portafolio, cards ciudades/industria |
| `ciudades/` | Imágenes y vídeos por servicio (iot, mapasRuido, webgis…) |
| `industria/` | Imágenes por servicio industrial |
| `servicios/` | Thumbnails para cards de servicios |
| `proyectos/` | Portadas y medios de proyectos |
| `sobreNosotros/` | Fotos equipo, vídeos fondo/propósito, iconos valores |
| `blog/` | Imágenes de artículos |
| `nav/` | Banderas SVG (ES, US) |
| `tecnologias/iconos/` | Iconos WebP de tecnologías |
| `reconocimientos/` | Logos de premios |
| `trabaja/` | Imágenes página de empleo |

### Formatos y optimización

- **Imágenes:** principalmente `.webp` (convertidas con `convert_to_webp.py`).
- **Vídeos:** `.mp4` con `preload="none"` y carga lazy (excepto hero e IoT en home).
- **En servidor Express:** los `.mp4` bajo `/img_video` se sirven con `Cache-Control: no-store` para facilitar actualizaciones.

### Carpeta `img/` (raíz del repo)

Assets de diseño y borradores. **No se sirven en producción**; el sitio usa `public/img_video/`.

---

## 10. Sistema bilingüe (ES / EN)

### Estructura de URLs

| Español | Inglés |
|---------|--------|
| `/` | `/en` |
| `/nosotros` | `/en/nosotros` |
| `/contacto` | `/en/contacto` |

### Tres capas de detección

1. **Cookie `site_lang`** — elección explícita del usuario (menú idioma o `/prefer-es`, `/prefer-en`).
2. **`Accept-Language`** del navegador — solo si no hay cookie.
3. **Default** — español.

### Archivos duplicados

- ES: `public/html/*.html`
- EN: `public/html/en/*.html`

El script `scripts/generate-en-pages.js` traduce textos comunes de ES → EN y ajusta `hreflang`, `canonical` y `og:*`.

### JavaScript bilingüe

Varios módulos detectan idioma con:

```javascript
var isEnglish =
  document.documentElement.lang === 'en' ||
  window.location.pathname.indexOf('/en/') !== -1;
```

Y cargan textos alternativos inline (p. ej. `nosotros.js`, `contacto.js`).

---

## 11. Páginas y sus recursos

| Página | CSS adicional | JS adicional |
|--------|---------------|--------------|
| Home | — (solo `index.css`) | `inicio/inicio.js` |
| Nosotros | `pages/about.css` | `nosotros/nosotros.js` |
| Contacto | `pages/contacto.css` | `contacto/contacto.js` |
| Ciudades | `servicios/ciudades.css` | `servicios/ciudades.js` |
| Industria | `servicios/ciudades.css` | `servicios/ciudades.js`, `servicios/industria.js` |
| Proyectos | `proyectos/ciudades-proyectos.css` | `proyectos/proyectos.js` |
| Blog | `pages/blog.css` | `blog/blog.js` |
| Trabaja con nosotros | `pages/trabaja-nosotros.css` | `trabaja/trabaja-carousel.js` |

Todas incluyen además los **módulos compartidos** listados en la sección 8.

---

## 12. Proyectos: datos y galerías

### Listados

- `proyectos.html`: todas las cards (ciudades e industria) en una sola lista. `proyectos-ciudades.html` y `proyectos-industria.html` solo redirigen a ella.
- Filtro por servicio vía query `?servicio=iot`, `?servicio=control-ruido`, etc.
- `proyectos.js` crea los badges (tipo + servicios) de cada card desde sus `data-*` y controla los chips de filtro (`?servicio=all|ciudades|industria|<servicio>`).

### Detalle de proyecto

El detalle es el panel lateral de `proyectos.html`. Se abre desde una card o con `?proyecto=<slug>` (opcionalmente junto a `?servicio=`), p. ej. `/proyectos?proyecto=arclad&servicio=modelacion-ruido`. Las galerías salen de `public/html/proyectos/data/`. `proyecto-detalle.html` solo redirige a `proyectos.html` conservando la query.

### Búsqueda

La barra "Buscar proyectos…" filtra las cards por texto (título, descripción, cliente, año y etiquetas), sin distinguir mayúsculas ni acentos, junto con el chip de filtro activo. Se refleja en `?q=`.

### Archivos de datos (`proyectos/data/`)

Cada proyecto puede tener un archivo JS que exporta un array de nombres de imagen:

```javascript
// refineria-cartagena-images.js
var REFINERIA_CARTAGENA_IMAGES = [
  "1.webp", "2.webp", "3.webp", "4.webp", "5.webp", "6.webp"
];
```

Proyectos con datos propios:

- `alma-magdalena-images.js`
- `amva-usb-images.js`
- `arclad-images.js`
- `campana-politica-images.js`
- `ccr-palagua-images.js`
- `cerrejon-images.js`
- `colcafe-images.js`
- `mineros-bic-images.js`
- `p-and-g-images.js`
- `pepsico-images.js`
- `refineria-cartagena-images.js`
- `segovia-images.js`
- `spia-images.js`

Las imágenes físicas viven bajo `public/img_video/proyectos/`.

---

## 13. Formulario de contacto

### Implementación activa: Web3Forms

Archivo: `public/js/contacto/contacto.js`

- Envía `POST` a `https://api.web3forms.com/submit` con `FormData`.
- Access key en constante `WEB3FORMS_ACCESS_KEY`.
- Campos: `nombre`, `email`, `mensaje` (+ honeypot `botcheck`).
- Mensajes de éxito/error en ES y EN según `<html lang>`.

### Archivo legacy

`public/js/contacto/formulario-contacto.js` — solo comentario redirect; la lógica está en `contacto.js`.

---

## 14. SEO, analytics y cookies

### SEO

- **Canonical** y **hreflang** en cada página.
- **JSON-LD** (`Organization`, `WebSite`) en el `<head>`.
- **`sitemap.xml`** con URLs ES y EN principales.
- **`robots.txt`** en `public/`.
- Verificación Google: `google5a5ea90ecf516a08.html`.

### Google Analytics 4

- ID: `G-2N3W909JPC`.
- El snippet `gtag.js` está en algunas páginas, pero **cookie-banner.js** controla la carga real según consentimiento.

### Banner de cookies

Ubicación: `public/cookies/`

| Archivo | Rol |
|---------|-----|
| `cookie-banner.js` | Lógica, textos ES/EN, cookie `geo_cookie_consent` |
| `cookie-banner.css` | Estilos del diálogo |
| `cookie-banner.html` | Markup de referencia (el JS genera HTML inline) |

Opciones: Aceptar todas / Solo necesarias. Al aceptar, se inyecta GA4.

---

## 15. Scripts de mantenimiento

| Script | Uso |
|--------|-----|
| `scripts/generate-en-pages.js` | Genera/actualiza `public/html/en/*` desde las versiones ES |
| `scripts/apply-seo-jsonld-hreflang.js` | Parche masivo de meta SEO |
| `scripts/patch-trabaja-con-nosotros.js` | Parches específicos página empleo |
| `convert_to_webp.py` | Convierte PNG/JPG → WebP en `public/img_video` |
| `remove_original_images.py` | Elimina originales tras conversión |

Ejemplo regenerar inglés:

```bash
node scripts/generate-en-pages.js
```

---

## 16. Despliegue

### Opción A: AWS estático (producción principal documentada)

- Workflow: `.github/workflows/deploy-aws-static.yml`
- Sincroniza `public/` → S3, invalida CloudFront.
- CloudFront Function reescribe `/nosotros` → `/html/nosotros.html`.
- Guía completa: `docs/AWS_DEPLOY.md`.

### Opción B: servidor local

```bash
npm install
npm run dev   # http://localhost:3000 (solo desarrollo; no se despliega)
```

Útil para probar rutas limpias, redirección de idioma y la página 404.

---

### Variables de entorno

Solo `PORT` (opcional, default 3000) para `server.js`. Ya no hay SMTP ni `.env`.

---

## Referencias rápidas

| Recurso | Ruta |
|---------|------|
| Servidor | `server.js` |
| Home ES | `public/html/index.html` |
| Estilos base | `public/css/index.css` |
| Tema oscuro | `public/css/theme.css` + `public/js/theme.js` |
| Navbar | `public/css/navbar/navbar.css` + `public/js/nav.js` |
| Contacto | `public/js/contacto/contacto.js` |
| Despliegue AWS | `docs/AWS_DEPLOY.md` |
| CI/CD | `.github/workflows/deploy-aws-static.yml` |

---

*Última actualización: julio 2026 — generada a partir del estado actual del repositorio `geoPlataforma`.*


---

## Build, pruebas y CI

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor local sobre `public/` |
| `npm run build` | `public/` → `dist/` (CSS en un archivo, JS minificado, nombres con hash) |
| `npm run preview` | Sirve `dist/` en local |
| `npm run lint` / `format:check` | ESLint / Prettier |
| `npm test` | Pruebas Playwright sobre `dist/` (requiere Chrome instalado y `npm run build` previo) |
| `npm run optimize:media` | Informe/conversión de PNG/JPG a WebP y aviso de MP4 grandes |

CI de PR: `.github/workflows/ci.yml`. Despliegue: `.github/workflows/deploy-aws-static.yml` (build + `dist/` a S3 con caché immutable para CSS/JS con hash).
