# Geotrends v2 · Plan de implementación

Plan de trabajo para las tres ramas que faltan. El diseño y sus motivos están en [ARQUITECTURA.md](ARQUITECTURA.md); el registro de lo hecho, en [CAMBIOS.md](CAMBIOS.md).

| Orden | Rama | Resultado | Depende de |
|---|---|---|---|
| 1 | `v2/docker` | El sitio actual corre en nginx dentro de Docker, idéntico al de hoy, con Postgres y S3 local listos | — |
| 2 | `v2/cms-strapi` | Todo el contenido se edita en Strapi y el build genera las páginas con él | Rama 1 en `v2/main` |
| 3 | `v2/despliegue` | Todo lo anterior en AWS con respaldos, y cambio de producción | Rama 2 en `v2/main` |

Reglas:
- Cada rama sale del `v2/main` actualizado y entra por PR con el CI en verde.
- Cada tarea es un commit (o pocos) y cita su número: `build(docker): nginx con rutas limpias (D2)`.
- Producción (`main`) no se toca hasta la tarea P11. Todo push a `main` despliega el sitio actual en S3 de forma automática.
- **Quién:** `C` = Claude, `G` = Geotrends (cuentas, accesos o decisiones), `C+G` = ambos, `S` = responsable del servidor.

---

## 0. Decisiones

### Cerradas

| # | Decisión | Resultado |
|---|---|---|
| 0.1 | CMS | **Strapi 5**, edición Community (MIT). Directus se descartó: su versión 12 es gratuita solo bajo ciertos límites |
| 0.2 | S3 local | SeaweedFS. Probado con Strapi: subida de imágenes y versionado |
| 0.9 | Historial de cambios | Desarrollo propio (C5): en Strapi es una función de pago. No se usa ni se copia código de sus carpetas `ee/` |
| 0.10 | Acceso al CMS | Desde cualquier lugar, con doble factor obligatorio. **Authelia** (Apache 2.0) delante del panel, con Google Authenticator u otra app de códigos; un solo inicio de sesión para Authelia y Strapi (P7) |
| 0.4 | Qué pasa a Strapi | **Todo el contenido**: páginas, servicios, inicio, menús, footer, SEO y mensajes. Nadie toca código para cambiar contenido |
| 0.6 | Servidor | EC2 existente, `t2.medium` (2 vCPU, 4 GB), con Dokploy 0.25.6. Conviene actualizar Dokploy; lo decide el responsable del servidor (P1) |

### Abiertas

Se aplica la recomendación si nadie dice lo contrario.

| # | Decisión | Recomendación | Bloquea |
|---|---|---|---|
| 0.3 | **Imágenes del CMS.** ¿Se sirven desde S3 + CloudFront o se copian al sitio en el build? | Copiarlas en el build, ya optimizadas. Un editor puede subir una foto de 8 MB sin afectar la web, y volver a una versión anterior recupera también sus imágenes. S3 + CloudFront queda para videos y descargas | C7 |
| 0.5 | **CloudFront delante del sitio.** Producción ya usa S3 + CloudFront; pasar a nginx directo perdería el CDN. | Mantener la distribución actual y cambiar solo su origen a la EC2. El DNS no se toca y revertir es volver a poner el origen S3 | P9 |
| 0.7 | **Dominios.** | `cms.geotrends.co` para Strapi y `preview.geotrends.co` para la vista previa, este último con contraseña y sin indexar | P7 |
| 0.8 | **Cuándo se publica.** ¿Con cada guardado o con un botón? | Botón "Publicar sitio" en Strapi (extensión propia). Cambiar una página toca varios campos; con el botón sale un solo respaldo y un solo build cuando todo está listo | P5 |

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
- [ ] **D7 · `version.json`** (C). El build publica el hash del commit y la fecha. Lo usará el respaldo (P5) para saber qué versión estaba en línea.
- [ ] **D8 · Documentación y cierre** (C). Guía de arranque en `docs/v2/`, actualizar `CAMBIOS.md`, PR y tag `v2.0.0-alpha.3`.

---

## 2. Rama `v2/cms-strapi`

**Objetivo:** que el equipo cambie cualquier contenido sin tocar código, sin que el sitio pierda velocidad ni SEO.

**Cómo funciona el build:** un script descarga el contenido de Strapi a archivos JSON; otro genera el HTML a partir de ellos. El repositorio guarda una copia de ese JSON para que el CI y el desarrollo funcionen sin Strapi. El build de producción **falla** si Strapi no responde: nunca publica la copia antigua en silencio.

### Qué podrá hacer el equipo sin programar

| Sin código | Requiere código |
|---|---|
| Editar cualquier texto, imagen o video, en español e inglés | Crear un tipo de sección nuevo |
| Crear, ordenar, ocultar o borrar proyectos, servicios, artículos, personas, vacantes y preguntas | Cambiar el diseño, los colores o las animaciones |
| Ocultar secciones de una página, y reordenarlas donde el diseño lo permita | Agregar integraciones o formularios nuevos |
| Crear páginas nuevas con los tipos de sección existentes | |
| Cambiar menús, footer, datos de contacto, SEO y mensajes del formulario | |

El límite es deliberado: si el CMS permitiera cambiar estilos, el sitio se saldría del brandbook con el tiempo.

### Contenido que se migra (español e inglés)

| Grupo | Qué incluye | Dónde está hoy |
|---|---|---|
| **Colecciones** | 12 proyectos, 12 servicios (5 de ciudades, 7 de industria), 3 artículos, 7 fichas de equipo, 1 vacante, 7 preguntas, valores, clientes y reconocimientos | HTML, atributos `data-proyecto-*`, `html/proyectos/data/*.js`, `blog-detalle*.js`, `nosotros.js` |
| **Páginas** | Inicio, Ciudades, Industria, Proyectos, Nosotros, Trabaja con nosotros, Blog, Contacto, Políticas, Representaciones y 404 | Unas 4.000 palabras por idioma en HTML |
| **Global** | Menú, footer, contacto, redes, SEO por página, aviso de cookies y mensajes del formulario | Repetido en cada HTML, y dentro de `contacto.js` y `cookie-banner.js` |

Las tres entregas siguientes son tres PR. Cada una deja el sitio funcionando, así que se puede parar o corregir entre ellas.

### Entrega A · Base (`v2/cms-strapi`)

- [ ] **C1 · Strapi en el compose** (C). Proyecto en `cms/`, versión fija, conectado a Postgres y al S3 local. Panel en español y telemetría desactivada.
  - La imagen se construye en GitHub Actions: el build usa unos 2,4 GB y no cabe en la EC2. En marcha usa unos 150 MB.
- [ ] **C2 · Modelo de datos** (C+G). Los tres grupos de la tabla, con traducciones es/en, estado borrador/publicado y orden manual.
  - Las páginas se arman con secciones de tipos fijos: cada tipo tiene sus campos y su diseño ya definido.
  - Un proyecto necesita variantes por servicio: hoy el mismo proyecto muestra título, descripción e imágenes distintos según el filtro.
  - *Hecho cuando:* Geotrends revisa el modelo en el panel antes de migrar nada.
- [ ] **C3 · Esquema en git** (C). En Strapi los campos ya son archivos del repositorio. En producción el editor de campos queda bloqueado: cambiarlos pasa por un PR.
- [ ] **C4 · Roles y permisos** (C+G). *Editor* crea borradores, *Publicador* publica, *Build* es un usuario de solo lectura que únicamente ve lo publicado. Registro público desactivado.
- [ ] **C5 · Historial de cambios** (C). Cada guardado, publicación o borrado crea una versión con autor, fecha, idioma y contenido. Un panel en el editor las lista, muestra qué cambió y restaura.
  - Restaurar crea un borrador: nunca publica solo, y lo actual también queda guardado.
  - Los editores no pueden modificar ni borrar el historial.
  - *Hecho cuando:* las pruebas cubren textos, imágenes, secciones e idiomas, y una versión hecha con campos viejos no rompe el editor.
- [ ] **C6 · Validaciones para editores** (C). Ambos idiomas obligatorios, longitud máxima donde el diseño se rompe, texto alternativo obligatorio en imágenes y ayudas en español en cada campo.
- [ ] **C7 · Descarga de contenido** (C). `scripts/cms-pull.mjs` trae JSON e imágenes, valida y optimiza a WebP. Los errores dicen qué contenido falla y en qué campo. Requiere 0.3.
- [ ] **C8 · Generación de páginas** (C). Marcadores en el HTML actual que el build reemplaza, sin framework nuevo. El texto del CMS se escapa y el HTML enriquecido se limpia. `npm run dev` también los resuelve.
- [ ] **C9 · Prueba de paridad** (C). Compara cada página generada con la de hoy: texto, enlaces, atributos e imágenes, en ambos idiomas. **Es la condición para borrar el contenido antiguo** en las entregas B y C.

### Entrega B · Colecciones (`v2/cms-strapi-colecciones`)

- [ ] **C10 · Migrar proyectos y servicios** (C). Script repetible: ejecutarlo dos veces no duplica nada. Incluye el carrusel del inicio y los filtros.
- [ ] **C11 · Migrar blog** (C). De `/blog-detalle?articulo=x` a `/blog/x`, con título, descripción y datos estructurados propios; redirección desde la URL anterior. Hoy los artículos solo existen al ejecutar JavaScript.
- [ ] **C12 · Migrar el resto** (C+G). Equipo, vacantes, preguntas, valores, clientes y reconocimientos. Geotrends define los cargos correctos: hoy algunos no coinciden entre las dos secciones de Nosotros.
- [ ] **C13 · Retirar lo duplicado** (C). Con la paridad en verde, se borran del código los textos y galerías ya migrados.

### Entrega C · Páginas y global (`v2/cms-strapi-paginas`)

- [ ] **C14 · Global** (C). Menú, footer, contacto, redes, cookies y mensajes del formulario desde una sola fuente, en lugar de repetidos en cada página.
- [ ] **C15 · Páginas interiores** (C). Nosotros, Ciudades, Industria, Proyectos, Trabaja con nosotros, Contacto, Representaciones, Políticas y 404.
- [ ] **C16 · Inicio** (C). Va al final por ser la página más compleja.
- [ ] **C17 · Página nueva desde el CMS** (C). Crear una página con secciones existentes y que quede con su URL, su SEO y su versión en inglés.
- [ ] **C18 · Sitemap y metadatos** (C). `sitemap.xml`, canonical, hreflang y JSON-LD generados con el contenido.
- [ ] **C19 · Comprobación final** (C). Una búsqueda automática confirma que no queda contenido escrito en el HTML o el JS.
- [ ] **C20 · Guía para editores y cierre** (C+G). Guía corta con capturas. *Hecho cuando* una persona del equipo que no programa edita un texto, agrega un proyecto y crea una página sin ayuda. PR y tag `v2.0.0-beta.1`.

---

## 3. Rama `v2/despliegue`

**Objetivo:** llevarlo a AWS con respaldos probados y cambiar producción con vuelta atrás inmediata.

- [ ] **P1 · Actualizar Dokploy** (S). Fuera del alcance de este proyecto: aquí solo se avisa y se confirma que esté hecho antes de P4. **Se puede hacer ya, sin esperar a las otras ramas.** De 0.25.6 a la última estable (0.31.12 el 2026-12-16).
  - Los avisos de seguridad publicados incluyen uno que afecta a esta versión: CVE-2026-24840, contraseña de base de datos fija en el script de instalación, corregido en 0.26.6. Varios críticos se corrigieron después, hasta la 0.31.1.
  - Antes: snapshot del disco y copia de la configuración. Leer las notas de versión: desde la 0.26 volver atrás requiere un registro de imágenes.
  - Después: cambiar credenciales y tokens, y comprobar las demás aplicaciones del servidor.
- [ ] **P2 · Medir el servidor** (G, con guía de C). Memoria, CPU y disco libres con lo que ya corre. Los 4 GB se reparten entre Dokploy, Postgres, Strapi, el sitio y el build.
  - Añadir 2 GB de swap como red de seguridad.
  - Si queda menos de 1,5 GB libre antes de instalar lo nuevo: mover el build a GitHub Actions (mismo Dockerfile) o subir a una instancia de 8 GB.
- [ ] **P3 · Plantilla de CloudFormation** (C). Pasar el borrador a `infra/`, añadir snapshots diarios del disco y un registro de imágenes (ECR) con sus permisos. Validar con `cfn-lint`.
- [ ] **P4 · Crear el stack y preparar la EC2** (G, con guía de C). Se revisa el *change set* antes de ejecutar; no modifica los recursos de producción actuales.
  - Rol de instancia, IMDSv2 con `HttpPutResponseHopLimit = 2`, y solo los puertos 80 y 443 abiertos. El panel de Dokploy y SSH, restringidos.
- [ ] **P5 · Contenedor de respaldos** (C). Usuario de Postgres de solo lectura, dump a S3 con el hash de `version.json` y, si sale bien, despliegue.
  - Lo inicia el botón "Publicar sitio" (0.8). Si se pulsa dos veces, la segunda espera a la primera.
  - Lanza el despliegue con la API de Dokploy y un token guardado como secreto.
  - El editor ve en Strapi si su publicación salió bien o por qué falló. Avisa si una página se publicó en un idioma y no en el otro.
  - *Hecho cuando:* con un dump fallido a propósito, el sitio no se despliega.
- [ ] **P6 · Aplicaciones en Dokploy** (C+G). Strapi, Postgres, Authelia y respaldos en un compose; el sitio como aplicación con Dockerfile y el token de Strapi como secreto de build.
  - **Invalidar la caché de Docker al cambiar el contenido.** Si solo cambia Strapi, Docker ve el mismo código, reutiliza la capa y publicaría la versión vieja. Dokploy trae una opción para limpiar la caché.
  - Medir memoria y duración del build con Strapi en marcha.
- [ ] **P7 · Vista previa, dominios y TLS** (C+G). `cms.` y `preview.`, ambos detrás de **Authelia**: usuarios con contraseña y código de Google Authenticator, bloqueo tras varios intentos y un procedimiento para quien pierda el teléfono. La vista previa es el mismo sitio construido con los borradores: sin programador de por medio, es la forma de revisar antes de publicar. Requiere 0.7.
- [ ] **P8 · Simulacros** (C+G). Ninguno es opcional:
  - Publicar un cambio y verlo en línea con su respaldo en S3.
  - **Restaurar un respaldo** en una base vacía y comprobar el contenido.
  - Volver a la versión anterior del sitio desde Dokploy.
  - Apagar Strapi y confirmar que el sitio sigue en línea.
- [ ] **P9 · CloudFront con origen en la EC2** (C+G). Distribución de prueba primero; invalidación de caché al desplegar. Requiere 0.5.
- [ ] **P10 · Revisión final** (C+G). Pruebas y Lighthouse contra el entorno de prueba, revisión visual en ambos idiomas, formulario, analítica y todas las URL del sitemap actual respondiendo. Tag `v2.0.0-rc.1`.
- [ ] **P11 · Cambio de producción** (G, con guía de C).
  1. Desactivar `deploy-aws-static.yml`, porque el merge lo dispararía.
  2. PR de `v2/main` a `main`.
  3. Cambiar el origen de la distribución actual a la EC2.
  4. Comprobar y etiquetar `v2.0.0`.
  - *Vuelta atrás:* devolver el origen al bucket S3 actual, que se conserva intacto al menos 30 días.
- [ ] **P12 · Cierre** (C). Monitoreo de disponibilidad, alerta si falla un respaldo, limpieza periódica de imágenes Docker y documentación final.

---

## Riesgos principales

| Riesgo | Cómo se controla |
|---|---|
| Se publica contenido viejo por la caché de Docker | Tarea explícita en P6 y comprobación en P8 |
| La migración pierde textos o imágenes | Prueba de paridad (C8) antes de borrar nada |
| El build deja sin memoria a Postgres o Strapi (4 GB en total) | Medición en P2 y P6; mover el build a GitHub Actions usa el mismo Dockerfile |
| Actualizar Dokploy afecta a otras aplicaciones del servidor | Snapshot previo y comprobación de cada una (P1) |
| Pasar todo al CMS alarga la rama 2 | Tres entregas independientes; el sitio funciona al final de cada una |
| Un editor rompe el diseño con textos o imágenes | Validaciones (C6), vista previa (P7) y secciones de diseño fijo |
| Un respaldo que no se puede restaurar | Simulacro de restauración (P8) antes del cambio |
| Todo vive en una sola EC2 | CloudFront sigue sirviendo lo que tenga en caché; dumps en S3 y snapshots de disco |
| Strapi cambia su licencia | Lo publicado como MIT se puede seguir usando; los datos están en Postgres estándar |
| Strapi publica una falla de seguridad | Panel detrás de Authelia, versión fija y revisión mensual de actualizaciones |
| Una actualización de Strapi rompe el historial propio | Solo se usan extensiones documentadas, con pruebas en el CI |

## Fuera de alcance

Buscador interno, comentarios, usuarios públicos, constructor visual de diseño y guardar los envíos del formulario (siguen en Web3Forms). Si alguno requiere tablas propias, se abre `v2/db`.
