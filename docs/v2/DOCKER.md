# Geotrends v2 · Entorno con Docker

Levanta el sitio tal como se va a desplegar, junto con Postgres y un S3 local. Es solo para desarrollo.

## Arrancar

Requisitos: Docker con Compose v2.

```bash
cp .env.example .env
docker compose up -d --build --wait
```

| Servicio | Dirección | Para qué |
|---|---|---|
| `web` | http://localhost:8080 | El sitio, servido por nginx |
| `postgres` | `localhost:5433` | Base de datos (la usará Directus) |
| `s3` | http://localhost:8333 | Almacenamiento compatible con S3 (SeaweedFS) |
| `s3-init` | — | Crea los buckets con versionado y termina; es normal verlo en `Exited (0)` |

Los puertos solo escuchan en tu equipo. Si alguno está ocupado, se cambia en `.env`.

| Quiero… | Comando |
|---|---|
| Ver los cambios del código en el contenedor | `docker compose up -d --build web` |
| Ver los registros | `docker compose logs -f web` |
| Apagar y conservar los datos | `docker compose down` |
| Apagar y **borrar** base de datos y archivos | `docker compose down -v` |

Para editar HTML, CSS o JS con recarga inmediata sigue siendo más cómodo `npm run dev`, que sirve `public/` sin build.

## Pruebas

```bash
npx playwright test                                  # contra server.js, como siempre
BASE_URL=http://localhost:8080 npx playwright test   # contra el contenedor, más las reglas de nginx
BASE_URL=http://localhost:8080 npx lhci autorun      # Lighthouse
```

El CI corre ambas en cada PR.

## Cómo está hecho

- **`Dockerfile`**: una etapa con Node genera `dist/`; la imagen final solo tiene nginx y esos archivos, y corre sin root.
- **`docker/nginx/`**: rutas limpias, 404 por idioma, caché y cabeceras de seguridad. Son reglas equivalentes a las de CloudFront en [AWS_DEPLOY.md](../AWS_DEPLOY.md).
- **`/version.json`**: commit y fecha de la versión publicada. Para que muestre el commit: `SOURCE_COMMIT=$(git rev-parse HEAD) docker compose up -d --build web`.
- **`/healthz`**: responde `ok`; lo usan las comprobaciones de estado.

### Diferencias con `server.js`

`server.js` redirige según el idioma del navegador y la cookie. nginx no: cada URL muestra siempre el mismo idioma y el visitante lo cambia con el selector. Es la decisión documentada en AWS_DEPLOY.md §7.3.

## Actualizar versiones

Las imágenes llevan versión fija en `Dockerfile` y `compose.yaml`. Al subir una, volver a correr las pruebas. Cambiar la versión **mayor** de Postgres exige migrar los datos.
