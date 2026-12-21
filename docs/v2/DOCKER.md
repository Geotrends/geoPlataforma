# Geotrends v2 · Entorno con Docker

Levanta el sitio tal como se va a desplegar, junto con Strapi (el CMS), Postgres y un S3 local. Es solo para desarrollo. La producción está en Manual de instalación (`docs/v2/entregables/`).

## Arrancar

Requisitos: Docker con Compose v2.

```bash
cp .env.example .env
docker compose up -d --build --wait
```

| Servicio | Dirección | Para qué |
|---|---|---|
| `web` | http://localhost:8080 | El sitio, servido por nginx |
| `cms` | http://localhost:1337/admin | Strapi: el panel donde se edita todo el contenido. La primera vez pide crear el administrador |
| `postgres` | `localhost:5433` | Base de datos de Strapi |
| `s3` | http://localhost:8333 | Almacenamiento compatible con S3 (SeaweedFS) |
| `s3-init` | — | Crea los buckets con versionado y termina; es normal verlo en `Exited (0)` |

Perfiles opcionales:

| Perfil | Comando | Qué agrega |
|---|---|---|
| `acceso` | `docker compose --profile acceso up -d` | Traefik y Authelia: doble factor delante del CMS en `https://cms.geotrends.localhost:8443` (con `ACCESO_CMS_SECRETO` en `.env`, un solo inicio de sesión; las personas se gestionan en «Personas», dentro de Strapi) |
| `publicar` | `docker compose --profile publicar up -d --build` | El contenedor de respaldos, que construye el sitio, y el botón «Publicar sitio» de Strapi. El sitio publicado se ve en `http://localhost:8082` y la vista previa, con borradores, en `http://localhost:8083` (nginx de solo lectura sobre el volumen). Las imágenes del CMS salen de `http://s3.localhost:8333` (el navegador y el servicio de respaldos lo resuelven; no cambies `S3_PORT`) |

Los puertos solo escuchan en tu equipo. Si alguno está ocupado, se cambia en `.env`.

| Quiero… | Comando |
|---|---|
| Ver los cambios del código en el contenedor | `docker compose up -d --build web` |
| Ver los registros | `docker compose logs -f web` |
| Apagar y conservar los datos | `docker compose down` |
| Apagar y **borrar** base de datos y archivos | `docker compose down -v` |

Para editar HTML, CSS o JS con recarga inmediata sigue siendo más cómodo `npm run dev`, que sirve `public/` sin build.

## Contenido: del CMS al sitio

El HTML de `public/` es la plantilla (marcas `data-cms` en cada texto, imagen y lista). El build puede leer el contenido de Strapi:

```bash
# Primer arranque: con el CMS en marcha, cargar el contenido actual del sitio (token de acceso completo creado en Strapi)
CMS_URL=http://localhost:1337 CMS_TOKEN=<token> node scripts/cms/migrar.mjs

# Construir el sitio con lo publicado en Strapi (token «Personalizado» con el permiso sitio → find)
CMS_URL=http://localhost:1337 CMS_TOKEN=<token> npm run build
```

Sin `CMS_URL`, el build usa la copia que está en el HTML. Con `CMS_URL` o `CMS_ARCHIVO`, si el CMS no responde o llega incompleto, el build **falla**: nunca publica contenido viejo en silencio.

## Pruebas

```bash
# CMS (con la base vacía; usa un entorno desechable: docker compose -p geotrends-prueba ...)
CMS_URL=http://localhost:1337 COMPOSE_PROJECT=geotrends-prueba node --test cms/tests/historial.test.mjs
CMS_URL=http://localhost:1337 ADMIN_EMAIL=... ADMIN_PASSWORD=... node --test cms/tests/seguridad.test.mjs
cms/tests/acceso.sh      # crea y borra su propio entorno
cms/tests/migracion.sh   # carga de contenido (--solo-nuevo); crea y borra su propio entorno
# Respaldos (necesita el S3 local en marcha)
S3_ENDPOINT=http://localhost:8333 S3_BACKUPS_BUCKET=geotrends-backups AWS_ACCESS_KEY_ID=desarrollo AWS_SECRET_ACCESS_KEY=solo-para-desarrollo node --test respaldos/tests/

# Sitio
npx playwright test                                  # contra server.js, como siempre
BASE_URL=http://localhost:8080 npx playwright test   # contra el contenedor, más las reglas de nginx
BASE_URL=http://localhost:8080 npx lhci autorun      # Lighthouse
```

El CI corre todas en cada PR.

## Cómo está hecho

- **`Dockerfile`**: una etapa con Node genera `dist/`; la imagen final solo tiene nginx y esos archivos, y corre sin root.
- **`docker/nginx/`**: rutas limpias, 404 por idioma, caché y cabeceras de seguridad. Son reglas equivalentes a las de CloudFront en [AWS_DEPLOY.md](../AWS_DEPLOY.md).
- **`/version.json`**: commit y fecha de la versión publicada. Para que muestre el commit: `SOURCE_COMMIT=$(git rev-parse HEAD) docker compose up -d --build web`.
- **`/healthz`**: responde `ok`; lo usan las comprobaciones de estado.

### Diferencias con `server.js`

`server.js` redirige según el idioma del navegador y la cookie. nginx no: cada URL muestra siempre el mismo idioma y el visitante lo cambia con el selector. Es la decisión documentada en AWS_DEPLOY.md §7.3.

## Actualizar versiones

Las imágenes llevan versión fija en `Dockerfile` y `compose.yaml`. Al subir una, volver a correr las pruebas. Cambiar la versión **mayor** de Postgres exige migrar los datos.
