# Despliegue en AWS (S3 + CloudFront)

Esta guía asume dominio propio y despliegue de sitio estático desde `public/`.

## 1) Limpieza inicial de Git

```bash
git checkout -b chore/aws-readiness
git rm -r --cached node_modules
git add .gitignore
git commit -m "chore: stop tracking node_modules and improve gitignore"
```

Opcional para limpiar artefactos locales:

```bash
rm -rf node_modules
npm install
```

## 2) Crear infraestructura base

1. Crear bucket S3 para sitio (ejemplo: `www.geotrends.co`).
2. Bloquear acceso publico al bucket (recomendado).
3. Crear distribucion CloudFront con Origin Access Control (OAC).
4. Asociar certificado TLS (ACM) en `us-east-1`.
5. Configurar DNS en Route53 apuntando al dominio CloudFront.

## 3) Funcion de CloudFront para rutas limpias

El proyecto tiene HTML en `public/html`. Esta funcion resuelve:
- `/` -> `/html/index.html`
- `/nosotros` -> `/html/nosotros.html`
- `/nosotros.html` -> `/html/nosotros.html`

```js
function handler(event) {
  var request = event.request;
  var uri = request.uri || "/";

  if (uri === "/") {
    request.uri = "/html/index.html";
    return request;
  }

  if (uri.endsWith(".html")) {
    request.uri = "/html" + uri;
    return request;
  }

  if (!uri.includes(".")) {
    request.uri = "/html" + uri + ".html";
    return request;
  }

  return request;
}
```

Asociala en CloudFront a `Viewer request`.

## 4) GitHub Actions (CI/CD)

Ya existe workflow en:

- `.github/workflows/deploy-aws-static.yml`

Configura estos secrets en GitHub:

- `AWS_ACCESS_KEY_ID`
- `AWS_SECRET_ACCESS_KEY`
- `AWS_REGION` (ejemplo `us-east-1`)
- `S3_BUCKET_NAME` (ejemplo `www.geotrends.co`)
- `CLOUDFRONT_DISTRIBUTION_ID` (ejemplo `E1234567890ABC`)

Con eso, cada push a `main` sincroniza `public/` al bucket e invalida cache.

## 4b) No cachear vídeos MP4 (recomendado si cambian seguido)

En **local**, `server.js` ya envía `Cache-Control: no-store` (y afines) solo para archivos `.mp4` bajo `/img_video`.

En **S3 + CloudFront**, el HTML no controla la caché del binario: hay que alinear **origen y CDN**:

1. **S3 (metadatos del objeto)**  
   Para objetos `img_video/**/*.mp4`, en **Metadata** añade:  
   `Cache-Control` = `no-store, no-cache, must-revalidate, max-age=0`  
   (puedes hacerlo al subir con AWS CLI `--cache-control "no-store, no-cache, must-revalidate, max-age=0"` o en la consola).

2. **CloudFront**  
   - Crea una **Cache behavior** con path pattern `img_video/*` (o más específico) y una **Cache policy** con **TTL mínimo/default/máximo en 0** y sin cache largo para esas rutas, **o**  
   - Usa **Origin request policy** que respete las cabeceras del origen y asegúrate de que S3 devuelve el `Cache-Control` anterior.

Así cada visita pide el MP4 de nuevo (más ancho de banda; útil si sustituyes vídeos con el mismo nombre sin invalidar).

## 5) Verificaciones antes de publicar

```bash
npm start
```

Validar manualmente:

1. Navegacion de todas las paginas.
2. Videos e imagenes de fondo.
3. Links externos, mapas, WhatsApp y correo.
4. Que no existan rutas a archivos faltantes.

Busqueda rapida de referencia rota conocida:

```bash
rg -n "VID_20240912_071126_00_025\\.mp4" public/html
```

## 6) Endurecimiento recomendado

1. Agregar `robots.txt` y `sitemap.xml`.
2. Mover assets multimedia muy pesados a un bucket de media dedicado.
3. El formulario usa Web3Forms desde el navegador (ver §7.4). Si se necesita backend propio: API Gateway + Lambda + SES + CAPTCHA.
4. Activar monitoreo de uptime y alertas.


## 7) Seguridad y entorno (Fase 5)

`server.js` **no se despliega**: es solo un servidor local (`npm run dev`). No hay API en producción; `vercel.json` y `POST /api/contacto` se eliminaron.

### 7.1 Response Headers Policy (CloudFront)

Crear una *Response headers policy* y asociarla al behavior por defecto:

| Cabecera | Valor |
|---|---|
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` (activar *Override origin*) |
| `X-Content-Type-Options` | `nosniff` |
| `X-Frame-Options` | `SAMEORIGIN` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` |
| `Content-Security-Policy-Report-Only` | ver 7.2 |

### 7.2 CSP en modo Report-Only

La misma política vive en `server.js` (`CSP_REPORT_ONLY`) y se verificó en local sobre 14 páginas × 2 idiomas × consentimiento aceptado/rechazado: sin violaciones.

```
default-src 'self'; script-src 'self' 'sha256-j+KSE5JJYc/uTtb0z4gr+eE4uFv607aB4DmfuPDPaE8=' https://www.googletagmanager.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://images.unsplash.com https://*.google-analytics.com https://*.googletagmanager.com https://www.google.com https://www.google.com.co; font-src 'self'; media-src 'self'; connect-src 'self' https://api.web3forms.com https://*.google-analytics.com https://analytics.google.com https://*.analytics.google.com https://*.googletagmanager.com https://stats.g.doubleclick.net; frame-src https://www.youtube.com https://www.google.com; object-src 'none'; base-uri 'self'; form-action 'self' https://api.web3forms.com; frame-ancestors 'self'
```

- Los scripts inline se sacaron a archivos (`js/about-animacion.js`, `js/redirect-proyectos.js`, `js/blog/blog-detalle*.js`). Queda **un** inline por página (fija `data-theme` antes de pintar); su hash es el `sha256-…` de arriba. Si se edita ese script, recalcular el hash.
- `style-src 'unsafe-inline'` sigue hasta que se muevan los `style=""` y el `@font-face` inline (Fase 7).
- Sin endpoint `report-uri`, las violaciones solo aparecen en la consola del navegador. Tras unos días sin avisos, cambiar el nombre de la cabecera a `Content-Security-Policy`.
- Google puede usar dominios regionales (`www.google.com.co`, etc.) para su píxel de audiencias; si aparecen otros, son inocuos para el sitio.

### 7.3 Idioma

En producción **no hay** redirección automática por `Accept-Language`/cookie (eso solo existe en `server.js` local). La decisión es mantener el selector manual de idioma (`lang-nav.js`), que es cacheable y no rompe SEO. No se necesita CloudFront Function para esto.

### 7.4 Web3Forms

La `access_key` está en `contacto.js` (es pública por diseño). Acciones en el panel de Web3Forms (no se pueden hacer desde el código):
1. Restringir la key a los dominios del sitio (*Allowed domains*).
2. Si hay spam, activar hCaptcha/reCAPTCHA de Web3Forms. Ya existe un honeypot (`botcheck`).

### 7.5 Google Analytics 4

`cookie-banner.js` es el único sitio que carga `gtag.js`, y solo si la cookie `geo_cookie_consent` vale `accepted`. Verificado con Chrome: con `rejected` o sin decisión hay 0 peticiones a Google; con `accepted`, se cargan. Al pulsar "Rechazar" se borran `_ga*`.

### 7.6 Página 404

En CloudFront → *Error pages*: códigos 403 y 404 → `/html/404.html`, respuesta HTTP 404, TTL bajo. Para servir la versión EN en `/en/*` hace falta una CloudFront Function o un behavior por prefijo.
