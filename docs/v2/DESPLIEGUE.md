# Geotrends v2 · Despliegue

Cómo pasar de la rama `v2/despliegue` al servidor. Lo que está listo, lo que falta y los procedimientos del día a día. El estado de cada tarea (P1 a P12) está en [PLAN.md](PLAN.md).

## Qué se entrega

| Pieza | Dónde | Estado |
|---|---|---|
| Plantilla de CloudFormation (buckets, CloudFront de medios, rol de la EC2, ECR, OIDC de GitHub, snapshots) | `infra/geotrends.yaml` | Validada con `cfn-lint`. **No desplegada** |
| Compose de producción (sitio, vista previa, Strapi, Postgres, respaldos, Authelia) | `docker/dokploy/compose.yaml`, variables en `docker/dokploy/ejemplo.env` | Validado con `docker compose config`. **No desplegado** |
| Contenedor de respaldos | `respaldos/` | 8 pruebas con S3 y pg_dump reales; Dokploy simulado |
| Botón «Publicar sitio» y vista previa | Menú de Strapi | Probado de punta a punta en local, con Dokploy simulado |
| Subida de imágenes a ECR | `.github/workflows/imagenes.yml` | Escrito, sin ejecutar |
| CI de Strapi, respaldos e infraestructura | `.github/workflows/ci.yml` | Escrito; el job `cms` aún no ha corrido en GitHub |

## Flujo de publicación

1. Quien edita guarda y **publica** cada contenido en Strapi (en español y en inglés).
2. En el menú **Publicar sitio** pulsa el botón. Strapi avisa si algo está publicado en un solo idioma.
3. El contenedor de respaldos hace `pg_dump` con un usuario de solo lectura y lo sube a S3. Si falla o queda vacío, **no continúa**.
4. Descarga lo publicado de Strapi (`/api/sitio`) y lo deja en `${DATOS_DIR}/contenido/sitio.json`. Si llega incompleto, no continúa.
5. Pide a Dokploy desplegar el compose. Docker ve que `sitio.json` cambió, vuelve a construir el sitio y reemplaza el contenedor `web`.
6. Si algo falla, la versión anterior sigue en línea y el motivo aparece en la pantalla **Publicar sitio**.

Se comprobó que Docker **no** reutiliza el build anterior cuando cambia `sitio.json` y que **sí** lo reutiliza cuando no cambia.

La **vista previa** hace lo mismo con los borradores (`/api/sitio?estado=borrador` → `contenido-borrador/`) sin respaldo y sin tocar el sitio público. Se sirve en `preview.` detrás de Authelia.

## Orden de instalación

El paso a paso con comandos está en el Manual de Instalación. En resumen:

1. **Dokploy** actualizado (P1, a cargo de quien administra el servidor) y snapshot del disco antes de tocar nada.
2. **CloudFormation**: crear el stack con `infra/geotrends.yaml`, revisar el *change set* y ejecutarlo (P4). No modifica los recursos actuales.
3. **EC2**: rol de instancia del stack, IMDSv2 con `HttpPutResponseHopLimit = 2`, 2 GB de swap, etiqueta `geotrends-v2-snapshot=true`.
4. **GitHub**: variable de repositorio `AWS_ROLE_ARN` (salida `GithubRoleArn`) y ejecutar el flujo **Imágenes**; anotar la etiqueta que muestra.
5. **Servidor**: crear `DATOS_DIR` con `contenido/`, `contenido-borrador/` y `usuarios/` (con el `users.yml` de Authelia).
6. **Dokploy**: crear el Compose desde Git (`docker/dokploy/compose.yaml`), cargar las variables y desplegar.
7. **Strapi**: crear el administrador, los roles y el token «Personalizado» con el permiso `sitio → find` (va en `CMS_TOKEN_BUILD`).
8. **Contenido**: `node scripts/cms/migrar.mjs` contra el Strapi de producción, una sola vez.
9. **Token de Dokploy** (`DOKPLOY_TOKEN`) e identificador del compose (`DOKPLOY_COMPOSE_ID`).
10. **Simulacros** (P8) y, solo entonces, CloudFront (P9) y el cambio de producción (P11).

## Variables de producción

`docker/dokploy/ejemplo.env` las lista todas con su significado. No hay claves de AWS: Strapi y los respaldos usan el rol de la instancia. Los valores marcados «generar» deben ser aleatorios y distintos (`openssl rand -base64 32`).

## Acceso con doble factor

- Todo `cms.` y `preview.` pasa por Authelia: contraseña y código de la app (Google Authenticator u otra TOTP). Después, el usuario de Strapi.
- **Persona nueva**: agregarla en `${DATOS_DIR}/usuarios/users.yml` con contraseña cifrada (`docker compose exec authelia authelia crypto hash generate argon2`). En su primer ingreso elige registrar el dispositivo; el código de confirmación se lee en el archivo de notificaciones: `docker compose exec authelia cat /data/notificaciones.txt`.
- **Teléfono perdido**: quien administra borra el TOTP de esa persona (`authelia storage user totp delete <usuario>`) y repite el registro.
- Tres intentos fallidos en dos minutos bloquean al usuario diez minutos.

## Respaldos y restauración

- Un solo objeto, `contenido/geotrends.dump`, con el bucket versionado: cada publicación crea una versión nueva. Quedan siempre las 5 más recientes; las demás pasan a Glacier a los 30 días y se borran a los 2 años.
- Cada dump lleva como metadato el commit del sitio en línea y quién publicó.
- Los medios están en un bucket aparte, también versionado. El disco tiene snapshots diarios.
- **Restaurar** (simulacro hecho en local con las mismas tablas y filas): descargar la versión deseada del bucket, crear una base vacía y `pg_restore --no-owner -d <base> geotrends.dump`.

## Volver atrás

- **Sitio**: Dokploy conserva las imágenes anteriores; se redespliega la anterior, o se restaura el dump y se pulsa **Publicar sitio**.
- **Contenido de una página**: el historial de cada contenido en Strapi permite comparar y restaurar una versión (queda como borrador, nunca se publica sola).
- **Producción completa** (P11): devolver el origen de CloudFront al bucket S3 actual, que se conserva intacto.

## Seguridad: simulación de ataques

Pruebas automáticas en `cms/tests/seguridad.test.mjs` y `cms/tests/acceso.test.mjs`, más revisión del código.

| Intento | Resultado |
|---|---|
| Leer o escribir la API sin credenciales; leer `/historial`, `/publicar`, usuarios o archivos | Bloqueado (401/403) |
| Token del build usado para algo distinto a `/api/sitio` | Bloqueado: solo tiene `sitio → find` |
| Token de solo lectura que escribe o sube archivos | Bloqueado |
| Crear otro administrador o registrarse por la puerta pública | Bloqueado |
| Cambiar el esquema de contenido desde el constructor de tipos | Bloqueado en producción |
| Fuerza bruta al login de Strapi; revelar si un correo existe | Limitado a pocos intentos (429); mismo mensaje para correo y contraseña |
| Subir SVG, HTML o JS disfrazado | Rechazado |
| Rol sin permisos viendo contenido, restaurando versiones o publicando | 403 |
| Saltarse Authelia con cabeceras falsas (`Remote-User`, `X-Forwarded-*`, `X-Original-URL`), rutas con `..`, `//`, `%2e`, otro `Host` o métodos raros | Siempre redirige al login o responde 404 |
| Texto con `<script>` o comillas escrito en el CMS | Se escapa en el HTML generado |
| Enlace `javascript:` en un campo del CMS | El build **falla** en lugar de publicarlo |
| Contenido de Strapi vacío o incompleto | El build y la publicación se detienen; el sitio anterior sigue en línea |
| Respaldo que falla o queda vacío | No se despliega |
| Secretos en el repositorio | No hay: `.env`, `users.yml` y llaves están fuera de git |

**Riesgo aceptado**: `npm audit` reporta 6 avisos «altos» en dependencias internas de Strapi 5.67.0 (`zod`, `koa-body`, `koa-session`, `react-router`); ya es la última versión y no hay corrección publicada. Son de denegación de servicio o de rutas del panel, que solo se ve tras Authelia. Revisar en cada actualización de Strapi.

## Pendiente de confirmar

Lo que no se pudo comprobar sin el servidor real:

1. **Dokploy**: que `compose.deploy` con el token en la cabecera `x-api-key` acepte esa llamada en la versión instalada, y que el compose se construya en el servidor con los 4 GB (medir la memoria durante el build).
2. **Dominios**: DNS de `cms.`, `preview.` y `acceso.` y el resolvedor de certificados `letsencrypt` con ese nombre en el Traefik de Dokploy.
3. **CloudFront**: pasar el origen del sitio a la EC2 (P9 y P11) y decidir cuándo.
4. **Authelia**: el código de registro se lee en un archivo del servidor. Si prefieren recibirlo por correo hace falta un SMTP.
5. **Roles de Strapi**: al arrancar se crean **Redactor** (crea y edita, no publica ni borra) y **Publicador** (publica, borra y pulsa «Publicar sitio»); el técnico usa Super Admin. Falta confirmar con Geotrends quién tendrá cada uno.
