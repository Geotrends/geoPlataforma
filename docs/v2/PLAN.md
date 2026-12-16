# Geotrends v2 · Plan de implementación

Plan de trabajo para las tres ramas que faltan. El diseño y sus motivos están en [ARQUITECTURA.md](ARQUITECTURA.md); el registro de lo hecho, en [CAMBIOS.md](CAMBIOS.md).

| Orden | Rama | Resultado | Depende de |
|---|---|---|---|
| 1 | `v2/docker` | El sitio actual corre en nginx dentro de Docker, idéntico al de hoy, con Postgres y S3 local listos | — |
| 2 | `v2/cms-directus` | El contenido se edita en Directus y el build genera las páginas con él | Rama 1 en `v2/main` |
| 3 | `v2/despliegue` | Todo lo anterior en AWS con respaldos, y cambio de producción | Rama 2 en `v2/main` |

Reglas:
- Cada rama sale del `v2/main` actualizado y entra por PR con el CI en verde.
- Cada tarea es un commit (o pocos) y cita su número: `build(docker): nginx con rutas limpias (D2)`.
- Producción (`main`) no se toca hasta la tarea P10. Todo push a `main` despliega el sitio actual en S3 de forma automática.
- **Quién:** `C` = Claude, `G` = Geotrends (cuentas, accesos o decisiones), `C+G` = ambos.

---

## 0. Decisiones previas

Bloquean la tarea indicada. La recomendación se aplica si nadie dice lo contrario, salvo en 0.1, que debe confirmarla Geotrends.

| # | Decisión | Recomendación | Bloquea |
|---|---|---|---|
| 0.1 | **Licencia de Directus.** La versión 12 cambió de licencia: gratis para organizaciones pequeñas (límite publicado de 5 M USD de ingresos, más un tope de empleados) y con registro de una clave. | Confirmar que Geotrends cumple leyendo los términos vigentes, y registrar la clave | C1 |
| 0.2 | **S3 local.** MinIO dejó de publicar imágenes Docker en octubre de 2025 y está en mantenimiento. | SeaweedFS, comprobado en D4. Si falla con Directus o con el versionado, usar un bucket de AWS solo para desarrollo | D4 |
| 0.3 | **Imágenes del CMS.** ¿Se sirven desde S3 + CloudFront o se copian al sitio en el build? | Copiarlas en el build, ya optimizadas. Un editor puede subir una foto de 8 MB sin afectar la web, y volver a una versión anterior recupera también sus imágenes. S3 + CloudFront queda para videos y descargas | C6 |
| 0.4 | **Qué pasa a Directus.** | Proyectos, blog, equipo, vacantes y preguntas frecuentes. Servicios, textos del inicio y páginas legales siguen en código por ahora | C2 |
| 0.5 | **CloudFront delante del sitio.** Producción ya usa S3 + CloudFront; pasar a nginx directo perdería el CDN. | Mantener la distribución actual y cambiar solo su origen a la EC2. El DNS no se toca y revertir es volver a poner el origen S3 | P8 |
| 0.6 | **EC2.** ¿Existe ya? Tipo de instancia, región y versión de Dokploy. | Al menos 4 GB de RAM si el build corre en la misma máquina; confirmar con la medición de P5 | P3 |
| 0.7 | **Dominios.** | `cms.geotrends.co` para Directus y `v2.geotrends.co` para pruebas, este último sin indexar | P6 |

---

## 1. Rama `v2/docker`

**Objetivo:** mismo sitio, distinto servidor. No cambia contenido ni diseño.

- [ ] **D1 · Dockerfile multi-etapa** (C). Etapa de build con Node 22 y `npm ci`; etapa final con nginx sin privilegios de root. `.dockerignore` para excluir `node_modules`, `dist`, `.git` y `bitacora.md`.
  - *Hecho cuando:* `docker build` termina y la imagen final no contiene Node ni el código fuente.
- [ ] **D2 · Configuración de nginx** (C). Replica lo que hoy hacen CloudFront y S3, no las redirecciones de idioma de `server.js`, que solo existen en local.
  - Rutas limpias: `/`, `/nosotros`, `/nosotros.html`, `/en`, `/en/...`.
  - 404 real, en español y en inglés.
  - Caché: 1 año para CSS/JS con hash, 1 día para medios, 5 minutos para HTML.
  - Cabeceras de seguridad y CSP Report-Only de `docs/AWS_DEPLOY.md` §7; gzip; peticiones por rango para los videos.
  - *Hecho cuando:* una prueba automática comprueba cada regla.
- [ ] **D3 · Las pruebas actuales contra el contenedor** (C). Playwright y Lighthouse aceptan una URL base externa. Los casos que dependen del idioma de `server.js` se separan.
  - *Hecho cuando:* la batería pasa contra nginx y los umbrales de Lighthouse se mantienen (rendimiento ≥ 0.9, accesibilidad ≥ 0.95).
- [ ] **D4 · `compose.yaml` de desarrollo** (C). Sitio, Postgres y S3 local, con versiones fijas, volúmenes con nombre y `healthcheck`. Un script crea los dos buckets con versionado.
  - *Hecho cuando:* `docker compose up` en un clon limpio deja todo en estado *healthy*.
- [ ] **D5 · Variables de entorno** (C). `.env.example` documentado; `.env` ignorado por git. Ningún secreto en la imagen ni en el compose.
- [ ] **D6 · CI** (C). El workflow de PR construye la imagen y corre las pruebas de D2 contra ella.
- [ ] **D7 · `version.json`** (C). El build publica el hash del commit y la fecha. Lo usará el respaldo (P4) para saber qué versión estaba en línea.
- [ ] **D8 · Documentación y cierre** (C). Guía de arranque en `docs/v2/`, actualizar `CAMBIOS.md`, PR y tag `v2.0.0-alpha.3`.

---

## 2. Rama `v2/cms-directus`

**Objetivo:** que el equipo edite contenido sin tocar código, sin que el sitio pierda velocidad ni SEO.

**Cómo funciona el build:** un script descarga el contenido de Directus a archivos JSON; otro genera el HTML a partir de ellos. El repositorio guarda una copia de ese JSON para que el CI y el desarrollo funcionen sin Directus. El build de producción **falla** si Directus no responde: nunca publica la copia antigua en silencio.

### Contenido que se migra (español e inglés)

| Colección | Cantidad | Dónde está hoy |
|---|---|---|
| Proyectos | 12 | Atributos `data-proyecto-*` en `proyectos.html`, galerías en `html/proyectos/data/*.js` y carrusel del inicio |
| Artículos | 3 | Texto dentro de `blog-detalle.js` y `blog-detalle-en.js` |
| Equipo | 7 fichas | `nosotros.html`, en dos secciones con cargos que no siempre coinciden |
| Vacantes | 1 | `trabaja-con-nosotros.html` |
| Preguntas frecuentes | 7 | `index.html` |

### Tareas

- [ ] **C1 · Directus en el compose** (C). Versión fija, conectado a Postgres y al S3 local. Requiere 0.1.
- [ ] **C2 · Modelo de datos** (C+G). Colecciones de la tabla anterior, con traducciones es/en, estado borrador/publicado y orden manual.
  - Proyectos necesita una tabla *proyecto–servicio*: un mismo proyecto tiene título, descripción e imágenes distintos según el servicio filtrado.
  - *Hecho cuando:* Geotrends revisa el modelo en el panel antes de migrar nada.
- [ ] **C3 · Esquema versionado** (C). `directus schema snapshot` en el repositorio y un comando para aplicarlo en otro entorno.
- [ ] **C4 · Roles y permisos** (C+G). *Editor* crea borradores, *Publicador* publica, *Build* es un usuario de solo lectura que únicamente ve lo publicado. Registro público desactivado.
- [ ] **C5 · Migración del contenido** (C). Script repetible que lee el HTML y JS actuales y carga Directus, incluidas las imágenes.
  - *Hecho cuando:* ejecutarlo dos veces no duplica nada y las cantidades coinciden con la tabla.
- [ ] **C6 · Descarga de contenido** (C). `scripts/cms-pull.mjs` trae JSON e imágenes, valida campos obligatorios y optimiza a WebP. Requiere 0.3.
- [ ] **C7 · Generación de páginas** (C). Marcadores en el HTML actual que el build reemplaza, sin framework nuevo. El texto del CMS se escapa y el HTML enriquecido se limpia. `npm run dev` también los resuelve.
- [ ] **C8 · Prueba de paridad** (C). Compara las páginas generadas con las de hoy: texto, enlaces, atributos e imágenes, en ambos idiomas.
  - *Hecho cuando:* no hay diferencias, o cada una está aprobada. **Es la condición para borrar el contenido antiguo.**
- [ ] **C9 · Una URL por artículo** (C). De `/blog-detalle?articulo=x` a `/blog/x`, con título, descripción y datos estructurados propios; redirección desde la URL anterior. Hoy los artículos solo existen al ejecutar JavaScript.
- [ ] **C10 · Sitemap y metadatos** (C). `sitemap.xml`, canonical, hreflang y JSON-LD generados con el contenido.
- [ ] **C11 · Retirar el contenido duplicado** (C). Se borran los textos y galerías que ya vienen del CMS, y los scripts que dejan de usarse.
- [ ] **C12 · Guía para editores y cierre** (C+G). Guía corta con capturas, una persona del equipo publica un cambio de prueba en local, PR y tag `v2.0.0-beta.1`.

---

## 3. Rama `v2/despliegue`

**Objetivo:** llevarlo a AWS con respaldos probados y cambiar producción con vuelta atrás inmediata.

- [ ] **P1 · Plantilla de CloudFormation** (C). Pasar el borrador a `infra/`, añadir snapshots diarios del disco y un registro de imágenes (ECR) con sus permisos. Validar con `cfn-lint`.
- [ ] **P2 · Crear el stack** (G, con guía de C). Se revisa el *change set* antes de ejecutar. No modifica los recursos de producción actuales.
- [ ] **P3 · EC2 y Dokploy** (G, con guía de C). Rol de instancia, IMDSv2 con `HttpPutResponseHopLimit = 2`, y solo los puertos 80 y 443 abiertos; el panel de Dokploy y SSH, restringidos. Requiere 0.6.
- [ ] **P4 · Contenedor de respaldos** (C). Usuario de Postgres de solo lectura, dump a S3 con el hash de `version.json` y, si sale bien, despliegue.
  - Agrupa publicaciones seguidas: varios cambios en pocos minutos producen un solo respaldo y un solo build.
  - Lanza el despliegue con la API de Dokploy y un token guardado como secreto. Se comprueba en la versión instalada.
  - Avisa si algo falla.
  - *Hecho cuando:* con un dump fallido a propósito, el sitio no se despliega.
- [ ] **P5 · Aplicaciones en Dokploy** (C+G). Directus, Postgres y respaldos en un compose; el sitio como aplicación con Dockerfile y el token de Directus como secreto de build.
  - **Invalidar la caché de Docker al cambiar el contenido.** Si solo cambia Directus, Docker ve el mismo código, reutiliza la capa y publicaría la versión vieja.
  - Medir memoria y duración del build con Directus en marcha.
- [ ] **P6 · Dominios y TLS** (G, con guía de C). `cms.` y `v2.`, este último con `noindex`. Requiere 0.7.
- [ ] **P7 · Simulacros** (C+G). Ninguno es opcional:
  - Publicar un cambio y verlo en `v2.` con su respaldo en S3.
  - **Restaurar un respaldo** en una base vacía y comprobar el contenido.
  - Volver a la versión anterior del sitio desde Dokploy.
  - Apagar Directus y confirmar que el sitio sigue en línea.
- [ ] **P8 · CloudFront con origen en la EC2** (C+G). Distribución de prueba primero; invalidación de caché al desplegar. Requiere 0.5.
- [ ] **P9 · Revisión final** (C+G). Pruebas y Lighthouse contra `v2.`, revisión visual en ambos idiomas, formulario, analítica y todas las URL del sitemap actual respondiendo. Tag `v2.0.0-rc.1`.
- [ ] **P10 · Cambio de producción** (G, con guía de C).
  1. Desactivar `deploy-aws-static.yml`, porque el merge lo dispararía.
  2. PR de `v2/main` a `main`.
  3. Cambiar el origen de la distribución actual a la EC2.
  4. Comprobar y etiquetar `v2.0.0`.
  - *Vuelta atrás:* devolver el origen al bucket S3 actual, que se conserva intacto al menos 30 días.
- [ ] **P11 · Cierre** (C). Monitoreo de disponibilidad, alerta si pasan más días de lo normal sin respaldo, y documentación final.

---

## Riesgos principales

| Riesgo | Cómo se controla |
|---|---|
| Se publica contenido viejo por la caché de Docker | Tarea explícita en P5 y comprobación en P7 |
| La migración pierde textos o imágenes | Prueba de paridad (C8) antes de borrar nada |
| El build deja sin memoria a Postgres o Directus | Medición en P5; mover el build a GitHub Actions usa el mismo Dockerfile |
| Un respaldo que no se puede restaurar | Simulacro de restauración (P7) antes del cambio |
| Todo vive en una sola EC2 | CloudFront sigue sirviendo lo que tenga en caché; dumps en S3 y snapshots de disco |
| Cambian los límites de la licencia de Directus | Versión fija; los datos están en Postgres estándar y son exportables |

## Fuera de alcance

Buscador interno, comentarios, usuarios públicos, vista previa de borradores en el sitio y guardar los envíos del formulario (siguen en Web3Forms). Si alguno requiere tablas propias, se abre `v2/db`.
