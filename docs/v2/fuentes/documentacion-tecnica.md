---
titulo: Página web Geotrends. Documentación técnica
resumen: Este documento describe la arquitectura, el modelo de datos, las interfaces, la seguridad, las pruebas y la operación de la versión 2.0 de la página web de Geotrends, un sitio estático bilingüe generado a partir del contenido de un CMS (Strapi) con doble factor de autenticación, historial de cambios y publicación con un botón. Se dirige al personal de desarrollo y operación que mantiene el sistema.
fecha: diciembre de 2026
usuario: Equipo de Geotrends
codigo: Por asignar
version: v.1
elaboro: Luis Ojeda
reviso: Jonathan Ochoa
cargo_elaboro: Practicante de desarrollo
cargo_reviso: Director de operaciones
---

# Objetivos

Este documento describe el sistema que sirve la página web de Geotrends en su versión 2.0 y lo mantiene el área de desarrollo de software.

- Objetivo general: describir la arquitectura, el diseño y la operación del sistema.
- Documentar los requisitos y las decisiones de diseño.
- Describir el modelo de datos, las interfaces y las integraciones.
- Registrar las pautas de seguridad, pruebas, despliegue y mantenimiento.

# Alcance y audiencia

## Alcance

Cubre el generador del sitio estático, el CMS Strapi con sus extensiones (historial, publicación, roles), el servicio de respaldos, el acceso con doble factor, el compose de producción y la plantilla de CloudFormation. No cubre el diseño visual de las páginas ni el procedimiento de instalación paso a paso (véase el Manual de instalación) ni el uso del panel por parte de quien edita contenido (véase el Manual de usuario).

## Audiencia

Personal de desarrollo (secciones 5 a 8, 11 y 12), operación e infraestructura (secciones 9, 10 y 13), auditoría y seguridad (sección 9) y soporte (secciones 13 y 14).

# Descripción general del sistema

## Contexto y problema que resuelve

La versión anterior del sitio era un conjunto de páginas HTML que se editaban en el código. Cualquier cambio de texto o imagen exigía a una persona desarrolladora. La versión 2.0 separa el contenido del código: el equipo edita los textos y las imágenes en un CMS, y el sistema genera de nuevo el sitio estático en español e inglés y lo publica. El resultado esperado es que nadie deba modificar código para actualizar el contenido, que el sitio siga en línea aunque el CMS falle y que cada cambio quede registrado y se pueda revertir.

## Partes interesadas

Tabla: Partes interesadas del sistema.

| Parte interesada | Rol frente al sistema | Necesidad principal |
|---|---|---|
| Equipo de Geotrends (4 personas) | Redactor, Publicador y administrador técnico | Editar y publicar contenido sin tocar código, desde cualquier lugar y con acceso seguro |
| Visitantes del sitio | Consumidores del contenido | Páginas rápidas, accesibles y disponibles en español e inglés |
| Desarrollo de software | Mantenimiento | Un sistema reproducible, probado y documentado |
| Infraestructura (AWS) | Anfitrión | Costo bajo, respaldos y recuperación ante fallos |

## Restricciones y supuestos

- El servidor de producción es una instancia EC2 t2.medium (4 GB de memoria) con Dokploy 0.25.6 ya instalado; el sistema no administra Dokploy.
- Las licencias deben ser gratuitas: se usa Strapi Community, Authelia, Traefik y Postgres.
- La instancia usa un rol de IAM; no se guardan llaves de AWS en el servidor.
- El sistema asume que el DNS de los dominios del sitio, del CMS, de la vista previa y del acceso apunta a la instancia.
- La publicación del sitio actual en S3 con CloudFront sigue activa hasta el cambio final; este documento describe la versión 2.0.

# Requisitos

## Requisitos funcionales

Tabla: Requisitos funcionales.

| ID | Descripción | Prioridad | Estado |
|---|---|---|---|
| RF-01 | Editar en el CMS los servicios, proyectos, integrantes, preguntas, vacantes, artículos y textos e imágenes de las páginas, en español e inglés | Alta | Implementado |
| RF-02 | Generar el sitio estático a partir del contenido publicado | Alta | Implementado |
| RF-03 | Publicar el sitio con un botón (Publicar sitio) | Alta | Implementado |
| RF-04 | Previsualizar los borradores antes de publicar (Actualizar vista previa) | Media | Implementado |
| RF-05 | Registrar cada cambio de contenido, compararlo y restaurarlo | Alta | Implementado |
| RF-06 | Exigir contraseña y código TOTP para entrar al CMS | Alta | Implementado |
| RF-07 | Separar permisos: Redactor (edita), Publicador (edita y publica), administrador técnico | Alta | Implementado |
| RF-08 | Respaldar la base de datos en S3 antes de cada publicación | Alta | Implementado |
| RF-09 | Migrar el contenido de la versión anterior al CMS | Media | Implementado |
| RF-10 | Cambiar de la publicación en S3 a Dokploy y desactivar el flujo anterior | Media | Pendiente |

## Requisitos no funcionales

Tabla: Requisitos no funcionales.

| ID | Categoría | Descripción y criterio de aceptación | Estado |
|---|---|---|---|
| RNF-01 | Disponibilidad | Si el CMS o la base de datos se detienen, el sitio estático sigue respondiendo 200 | Verificado |
| RNF-02 | Seguridad | Ninguna ruta del CMS es accesible sin superar el doble factor; los ataques simulados críticos, altos y medios están corregidos | Verificado |
| RNF-03 | Integridad | Un contenido incompleto o un fallo del CMS hace fallar la construcción; nunca se publica contenido viejo en silencio | Verificado |
| RNF-04 | Recuperación | Siempre se conserva la versión anterior del respaldo; las anteriores hasta 730 días | Implementado en la plantilla |
| RNF-05 | Rendimiento | El sitio se sirve como archivos estáticos con nombres con huella (hash) y caché larga | Implementado |
| RNF-06 | Costo | Sin licencias de pago; una sola instancia | Implementado |
| RNF-07 | Reproducibilidad | Versiones de imágenes y dependencias fijadas; compose validado | Implementado |

# Arquitectura

## Visión general

El sistema se compone de un sitio estático servido por nginx y de un CMS que lo alimenta. El sitio no consulta al CMS en cada visita: se genera en cada publicación. La Figura 1 muestra los componentes y sus relaciones.

![Diagrama de arquitectura del sistema.](../diagramas/arquitectura.png){6.2}

## Estilo arquitectónico y decisiones de diseño

El estilo es el de un sitio generado en la construcción (static site generation) con un CMS sin cabeza (headless). La Tabla 4 resume las decisiones principales.

Tabla: Registro de decisiones de arquitectura.

| ID | Decisión | Motivo | Alternativa descartada |
|---|---|---|---|
| AD-01 | Generar el sitio en la construcción de la imagen | El sitio no depende del CMS en tiempo de ejecución | Consultar el CMS desde el navegador |
| AD-02 | Strapi Community como CMS | Gratuito, con roles y tipos de contenido propios | Directus (funciones de pago) |
| AD-03 | Historial de cambios propio | Strapi Community no incluye historial por contenido con restauración | Versiones de pago |
| AD-04 | Doble factor con Authelia y Traefik | Código TOTP (Google Authenticator) sin costo, delante de todo el CMS | MFA de pago del CMS |
| AD-05 | Postgres y S3 para datos y archivos | Datos relacionales en la base; imágenes y videos fuera del disco de la instancia | Archivos en disco |
| AD-06 | Servicio de respaldos que respalda y construye el sitio | Garantiza el orden (respaldo, contenido, build) y publica en segundos, sin reconstruir contenedores | Despliegue de todo el compose en Dokploy en cada cambio (3 a 5 minutos) |
| AD-07 | Sitio publicado en versiones dentro de una carpeta, con un enlace «actual» | El cambio de versión es atómico, quedan las tres últimas para volver atrás y nginx solo lee | Imagen de nginx reconstruida en cada publicación |
| AD-08 | Plantilla de CloudFormation | La infraestructura se crea y se revisa como código | Consola de AWS |

## Componentes y módulos

Tabla: Componentes del sistema y sus responsabilidades.

| Componente | Ubicación | Responsabilidad |
|---|---|---|
| Generador del sitio | `scripts/build.mjs`, `scripts/cms/` | Descarga el contenido, lo inserta en las plantillas HTML y produce `dist/` con archivos con huella |
| Plantillas HTML | `public/html/` y `public/html/en/` | Páginas con marcadores `data-cms*` que el generador reemplaza |
| Sitio web | `Dockerfile` (etapa final) | nginx sin privilegios que sirve `dist/` en el puerto 8080 |
| CMS | `cms/` | Strapi 5.67.0: tipos de contenido, API, panel, roles y extensiones |
| Historial | `cms/src/historial/`, `cms/src/admin/historial.tsx` | Guarda cada versión, la compara y la restaura |
| Publicación | `cms/src/publicar/`, `cms/src/admin/publicar.tsx` | Página Publicar sitio; avisa al servicio de respaldos |
| Roles | `cms/src/roles.ts` | Crea Redactor y Publicador al iniciar |
| Pantallas del editor | `cms/src/pantallas.ts` | Oculta las claves técnicas y muestra la etiqueta descriptiva de cada texto, imagen y sección |
| Servicio de respaldos | `respaldos/servicio.mjs` | Copia de Postgres a S3, exportación del contenido y construcción del sitio en una carpeta que lee nginx |
| Doble factor | `docker/authelia/`, Traefik | Contraseña y TOTP antes de llegar al CMS y a la vista previa |
| Infraestructura | `infra/geotrends.yaml` | Buckets, CloudFront de medios, ECR del sitio, roles y snapshots |

La Figura 2 muestra cómo interactúan los componentes cuando una persona publica.

![Interacción entre componentes durante la publicación.](../diagramas/interaccion.png){6.2}

## Vista de despliegue e infraestructura

En producción todo corre en una instancia EC2 administrada con Dokploy. Traefik, el proxy de Dokploy, es la única entrada y termina el TLS. Solo el sitio es público; el CMS y la vista previa pasan por Authelia. Postgres y el servicio de respaldos no tienen puertos publicados.

![Diagrama de despliegue en la nube.](../diagramas/despliegue.png){6.2}

## Tecnologías utilizadas

Tabla: Tecnologías por capa.

| Capa | Tecnología | Versión |
|---|---|---|
| Sitio | HTML, CSS y JavaScript; esbuild; nginx | Node 22.24.0 (construcción) |
| CMS | Strapi con TypeScript y React (panel) | 5.67.0 |
| Base de datos | Postgres | 17 |
| Archivos | S3 de AWS con CloudFront (producción); SeaweedFS (local) | N/A |
| Acceso | Authelia y Traefik | 4.39.28 y 3.7.22 |
| Respaldos | Node.js, cliente de Postgres 17, AWS SDK | 22.24.0 y 3.1192.0 |
| Contenedores | Docker Compose; Dokploy | Dokploy 0.25.6 |
| Infraestructura | CloudFormation; GitHub Actions solo para revisión del código | N/A |
| Correo | Amazon SES (SMTP) | N/A |
| Pruebas | Playwright, node:test, cfn-lint | N/A |

# Modelo de datos

## Modelo conceptual y lógico

La Figura 4 muestra las entidades. Los tipos de contenido tienen borrador y publicación (draft and publish) y versión en español y en inglés (i18n). Los archivos se guardan en la biblioteca de medios, cuyo almacenamiento es S3.

![Diagrama entidad-relación del CMS.](../diagramas/er.png){6.2}

## Diccionario de datos

La Tabla 7 describe los tipos de contenido; la columna Req. indica si el campo es obligatorio. Todos los tipos, salvo el historial, tienen borrador y publicación y se localizan por idioma.

Tabla: Tipos de contenido y sus campos principales.

| Tipo (tabla) | Campo | Tipo de dato | Req. | Descripción |
|---|---|---|---|---|
| Servicio (`servicios`) | grupo | Enumeración: ciudades, industria | Sí | Línea de servicio |
| | clave | Texto | Sí | Identificador estable |
| | etiqueta, titulo, descripcion | Texto | Sí | Textos de la tarjeta y la página |
| | imagen, alternativo | Medio, texto | Sí | Imagen y su texto alternativo |
| | enPagina, enlace, enInicio, ordenInicio, resumen, orden | Booleano, número, texto | No | Dónde se muestra y en qué orden |
| Proyecto (`proyectos`) | slug | UID | Sí | Dirección de la página |
| | grupo, titulo, ano, cliente, resumen, descripcion | Enumeración, texto | Sí | Datos del proyecto |
| | servicios | Componente (servicio) | No | Servicios relacionados |
| | imagen, portada, poster | Medio | No | Imágenes y video |
| | variantes, inicio, orden | Componentes, número | No | Textos por servicio y aparición en Inicio |
| Integrante (`integrantes`) | nombre, cargo | Texto | Sí | Persona y cargo |
| | foto | Medio | Sí | Fotografía |
| | linkedin, funciones, orden | Texto, número | No | Perfil (solo https), funciones y orden |
| Pregunta (`preguntas`) | grupo | Enumeración: general, servicios, soporte, privacidad | Sí | Grupo |
| | pregunta, respuesta | Texto | Sí | Contenido |
| | orden | Número | No | Orden |
| Vacante (`vacantes`) | titulo, cuerpo | Texto, texto enriquecido | Sí | Oferta |
| | apertura, cierre, orden | Texto, número | No | Fechas y orden |
| Artículo (`articulos`) | titulo, slug, resumen, fecha | Texto, UID, fecha | Sí | Datos del artículo |
| | portada | Medio | Sí | Imagen principal |
| | cuerpo | Zona dinámica | No | Bloques: texto, imagen, destacado |
| | relacionados, tituloTarjeta | Relación, texto | No | Artículos relacionados |
| Página (`paginas`) | clave | Texto | Sí | Identificador técnico de la página del sitio (oculto en el panel) |
| | nombre | Texto | No | Nombre que se muestra al editar (no editable) |
| | secciones | Componente (sección) | No | Secciones con nombre, textos e imágenes; cada texto e imagen lleva una etiqueta descriptiva (`etiqueta`) y una clave técnica oculta (`clave`) |
| Versión del historial (`historial_versiones`) | tipo, documento, idioma | Texto | Sí / No | Contenido al que pertenece la versión |
| | accion | Enumeración: previo, guardado, publicado, despublicado, descartado, restaurado, borrado | Sí | Evento |
| | autor, autorId | Texto, número | No | Persona que lo hizo |
| | contenido | JSON | Sí | Copia completa del contenido |

## Datos geoespaciales y sistemas de referencia

No aplica. El sistema no almacena ni procesa datos geoespaciales.

## Fuentes de datos y procesos de carga

Tabla: Fuentes de datos y frecuencia de actualización.

| Fuente | Proceso | Frecuencia |
|---|---|---|
| Copia del contenido en el HTML de la versión anterior | `scripts/cms/migrar.mjs` carga servicios, proyectos, integrantes, preguntas, vacantes, artículos, páginas y archivos al CMS | Completa: una vez (migración inicial). `--solo-nuevo`: cada vez que el sitio agregue campos editables. `--agrupar`: además ordena en grupos (Tarjeta N) lo que estaba suelto, sin perder ediciones |
| Edición en el panel de Strapi | Las personas del equipo | Continua |
| Endpoint `/api/sitio` | El generador descarga todo el contenido en una sola respuesta | En cada publicación |

## Reglas de calidad y validación

- Los campos obligatorios del esquema se validan al guardar.
- El generador rechaza contenido incompleto: falta de páginas en español o en inglés, o de tipos obligatorios.
- Los enlaces solo admiten `https`, `mailto`, `tel` o rutas internas; cualquier otro esquema (por ejemplo `javascript:`) se descarta. Los textos se escapan al generar el HTML.
- El servicio de respaldos rechaza un volcado de menos de 1024 bytes y un contenido exportado incompleto.
- Al publicar, el panel avisa si algún contenido está publicado solo en un idioma.

# Diseño de componentes y lógica de negocio

## Flujo de publicación

El proceso completo se muestra en la Figura 5.

![Flujo de publicación del sitio.](../diagramas/flujo.png){6.2}

1. La persona con rol Publicador pulsa Publicar sitio. El CMS valida su permiso y llama al servicio de respaldos con el secreto compartido.
2. El servicio ejecuta `pg_dump` con el usuario de solo lectura a un archivo temporal y comprueba su tamaño.
3. Sube el volcado a S3 (`contenido/geotrends.dump`) con metadatos (versión, usuario y fecha) y verifica el tamaño del objeto subido.
4. Descarga el contenido publicado desde `/api/sitio` a un archivo temporal y comprueba que esté completo.
5. Construye el sitio con `scripts/build.mjs` en un proceso aparte, dentro de una carpeta nueva (`v-<fecha>`), y cambia el enlace `actual` a ella con un cambio de nombre atómico. Nginx lee ese enlace: no hay que reconstruir ni reiniciar ningún contenedor. Se conservan las tres últimas versiones.
6. Si algún paso falla, la carpeta a medias se borra, el sitio anterior sigue en línea y el estado queda en `GET /publicar/estado`.

Solo se ejecuta una publicación a la vez; si llega otra petición durante la ejecución queda en cola, y si se junta una vista previa con una publicación, la publicación tiene prioridad. La vista previa omite el respaldo, descarga los borradores y construye en su propia carpeta, que lee el servicio `vista-previa`. Al arrancar, el servicio construye el sitio si falta o si el código cambió (despliegue nuevo), de modo que un despliegue de código también deja el sitio al día.

El build corre sin ninguna clave: no recibe las de Postgres, AWS ni el token de Strapi ni el secreto del servicio, y trabaja en una carpeta temporal en memoria. Solo el servicio de respaldos puede escribir el sitio; `web` y `vista-previa` lo montan de solo lectura.

## Historial de cambios

Un conjunto de ganchos del ciclo de vida de Strapi guarda en `historial_versiones` una copia completa del contenido en cada evento: antes de modificarlo (previo), al guardar, publicar, despublicar, descartar, restaurar o borrar. El panel del historial lista las versiones, las compara con la actual y restaura una elegida; la restauración deja a su vez una versión nueva, por lo que no se pierde información.

## Roles y permisos

Al iniciar, `cms/src/roles.ts` crea dos roles a partir de los permisos del rol Editor de Strapi: Redactor (sin publicar ni borrar) y Publicador (todos los permisos de contenido y la publicación del sitio). El administrador técnico usa el rol Super Admin de Strapi. Los roles Editor y Author incluidos en Strapi no se utilizan.

# Interfaces e integraciones

## Interfaz de programación (API)

Tabla: Endpoints de la API.

| Servicio | Método y ruta | Autenticación | Descripción |
|---|---|---|---|
| CMS | GET `/api/sitio` | Token de API | Todo el contenido publicado (o los borradores con `estado`) en español e inglés, con la versión |
| CMS | GET, POST, PUT, DELETE `/api/{servicios, proyectos, integrantes, preguntas, vacantes, articulos, paginas}` | Token de API o sesión | API REST de cada tipo de contenido |
| CMS | GET `/historial/contenido/:tipo/:documento` | Sesión de administración | Lista las versiones de un contenido |
| CMS | GET `/historial/version/:id` | Sesión de administración | Compara una versión con la actual |
| CMS | POST `/historial/version/:id/restaurar` | Sesión de administración | Restaura una versión |
| CMS | GET `/publicar/estado` | Sesión con permiso de publicar | Estado de la última publicación o vista previa |
| CMS | POST `/publicar` | Sesión con permiso de publicar | Inicia la publicación |
| CMS | POST `/publicar/previa` | Sesión con permiso de publicar | Actualiza la vista previa |
| Respaldos | POST `/publicar` | Bearer `RESPALDOS_SECRETO` | Respalda, exporta y despliega |
| Respaldos | POST `/previa` | Bearer `RESPALDOS_SECRETO` | Exporta borradores y despliega la vista previa |
| Respaldos | GET `/estado` | Bearer `RESPALDOS_SECRETO` | Estado de la última ejecución |
| Respaldos | GET `/salud` | Ninguna | Comprobación de vida del servicio |

## Integraciones con sistemas externos

Tabla: Integraciones externas.

| Sistema | Uso | Mecanismo |
|---|---|---|
| Dokploy | Desplegar el código (no interviene al publicar contenido) | Despliegue por Git desde el panel |
| S3 de AWS | Archivos del CMS y respaldos | AWS SDK; en producción con el rol de la instancia |
| CloudFront | Entrega de las imágenes del CMS | Origen S3 con control de acceso de origen (OAC) |
| ECR | Imágenes anteriores del sitio, para volver atrás | Rol de la instancia |
| Amazon SES | Correos de Authelia (registro de teléfono y restablecer contraseña) | SMTP con credenciales de SES |
| Let's Encrypt | Certificados TLS | Resolvedor del Traefik de Dokploy |
| Aplicación autenticadora | Código TOTP | Estándar RFC 6238 en Authelia |

## Formatos de intercambio de datos

El contenido viaja en JSON. La respuesta de `/api/sitio` tiene la forma descrita en el Anexo B y se guarda como `sitio.json`. Los respaldos son volcados de Postgres en formato personalizado (`pg_dump --format=custom`).

# Seguridad

## Autenticación y autorización

- Capa 1: Traefik reenvía cada petición a Authelia (forwardAuth); sin sesión se redirige al inicio de sesión con contraseña y código TOTP. La regla cubre el dominio del CMS y el de la vista previa.
- Un solo inicio de sesión: cuando Authelia aprueba la petición, Traefik agrega la identidad (`Remote-Email`) y un secreto (`X-Acceso-Secreto`). El middleware `cms/src/middlewares/acceso.ts` comprueba el secreto y abre la sesión de Strapi. Traefik borra las cabeceras `Remote-*` que envíe el navegador, y una petición sin el secreto se rechaza aunque venga de la red interna.
- Cada petición comprueba que el token de Strapi sea de la misma persona que entró por Authelia. El inicio de sesión, el registro y la gestión de cuentas propios de Strapi están cerrados en producción.
- Las personas y sus roles están en un solo lugar, `users.yml`, que se edita en la pantalla **Personas** (solo Administrador). Authelia guarda ahí las contraseñas cifradas; nadie más que su dueño las conoce. Quien ya registró el teléfono lo necesita para cambiar la contraseña desde su cuenta o registrar otro dispositivo.
- `/api/*` queda fuera de este control porque usa tokens propios; la lee el servicio de respaldos.
- Roles: Redactor, Publicador y Super Admin, con permisos separados (RF-07). Las rutas `/publicar*` exigen poder publicar cualquier tipo de contenido.
- Tokens de API: el de construcción solo lee `/api/sitio`; los de solo lectura no escriben ni suben archivos.
- El servicio de respaldos compara el secreto compartido con una comparación de tiempo constante.

## Protección de datos

- TLS en todas las entradas (Traefik con Let's Encrypt).
- Postgres no publica puertos; el servicio de respaldos usa un rol de solo lectura (`respaldos`).
- Buckets de S3 versionados, con bloqueo de acceso público; las imágenes se entregan por CloudFront.
- Se rechazan la carga de archivos SVG, HTML y JavaScript.
- En producción el constructor de tipos de contenido no puede escribir.
- Cabeceras de seguridad en el CMS y en nginx.
- Datos personales: el CMS guarda nombre y correo del equipo; el sitio publica nombre, cargo y enlace de perfil de los integrantes.

## Gestión de secretos y accesos

Los secretos (contraseñas, claves de Strapi, secreto de respaldos) se cargan como variables en Dokploy y en el archivo `.env` local, que no se versiona. Este documento no contiene valores. La instancia accede a AWS con un rol, no con llaves. GitHub Actions solo ejecuta las pruebas y no tiene acceso a AWS.

Resultado de la simulación de ataques: se probaron acceso sin autenticar, escalada de privilegios entre roles, tokens con alcance excesivo, carga de archivos peligrosos, inyección de código (XSS) en el contenido, suplantación de cabeceras y rutas alternativas para saltar el doble factor, enumeración de usuarios y fuerza bruta. Los hallazgos críticos, altos y medios se corrigieron y quedaron como pruebas automáticas.

# Configuración y variables de entorno

Tabla: Parámetros de configuración del sistema.

| Variable | Servicio | Descripción |
|---|---|---|
| `DATOS_DIR` | Todos | Carpeta del servidor con los datos persistentes |
| `SITIO_HOST`, `CMS_HOST`, `ACCESO_HOST`, `ACCESO_DOMINIO` | Traefik | Dominios del sitio, el CMS y el acceso; la vista previa cuelga de `https://<CMS_HOST>/preview/` (Traefik la enruta por prefijo, con mayor prioridad que el CMS, y le quita `/preview`) |
| `SITIO_ALIAS_1`, `SITIO_ALIAS_2` | Traefik | Otros nombres del sitio (por ejemplo `www`); redirigen de forma permanente a `SITIO_HOST`. Opcionales |
| `COMPOSE_PROFILES` | Compose | Con `vista-previa` se enciende la vista previa con borradores; sin él, no se despliega |
| `POSTGRES_DB`, `POSTGRES_USER` | postgres, cms, respaldos | Nombre de la base y del usuario; opcionales (por defecto `geotrends`) |
| `ACCESO_SMTP_SERVIDOR`, `ACCESO_SMTP_USUARIO`, `ACCESO_SMTP_CLAVE`, `ACCESO_SMTP_REMITENTE` | authelia | Correo por Amazon SES |
| `AWS_REGION`, `S3_MEDIA_BUCKET`, `S3_PUBLIC_URL`, `S3_BACKUPS_BUCKET` | cms, respaldos | Región, buckets y dirección pública de los medios |
| `POSTGRES_PASSWORD`, `RESPALDOS_CLAVE_BD` | postgres, cms, respaldos | Clave de la base y del usuario de solo lectura |
| `CMS_APP_KEYS`, `CMS_API_TOKEN_SALT`, `CMS_ADMIN_JWT_SECRET`, `CMS_TRANSFER_TOKEN_SALT`, `CMS_ENCRYPTION_KEY` | cms | Secretos de Strapi |
| `CMS_TOKEN_BUILD` | respaldos | Token de API que lee `/api/sitio` |
| `RESPALDOS_SECRETO` | cms, respaldos | Secreto compartido entre el CMS y el servicio de respaldos |
| `ACCESO_SESSION_SECRET`, `ACCESO_STORAGE_KEY`, `ACCESO_JWT_SECRET` | authelia | Secretos de sesión, de cifrado y de los enlaces de contraseña |
| `ACCESO_CMS_SECRETO` | cms, Traefik | Prueba de que la petición pasó por Authelia |
| `ACCESO_PRIMER_CORREO`, `ACCESO_PRIMER_NOMBRE` | cms | Primera persona Administradora |
| `CMS_URL`, `CMS_TOKEN`, `CMS_ESTADO`, `CMS_ARCHIVO` | Generador | Origen del contenido durante la construcción |

El archivo `docker/dokploy/ejemplo.env` lista todas las variables de producción y `.env.example` las de desarrollo.

# Repositorio y convenciones de desarrollo

## Estructura del repositorio

Tabla: Carpetas principales del repositorio.

| Carpeta | Contenido |
|---|---|
| `public/` | Plantillas HTML, estilos y scripts del sitio |
| `scripts/` | Generador del sitio y migración del contenido |
| `cms/` | Strapi: esquemas, controladores, extensiones del panel y pruebas |
| `respaldos/` | Servicio de respaldos y sus pruebas |
| `docker/` | Compose de producción, configuración de Authelia y de Postgres |
| `infra/` | Plantilla de CloudFormation |
| `tests/` | Pruebas de navegador del sitio |
| `.github/workflows/` | Integración continua e imágenes |

## Convenciones de código y control de versiones

- Ramas de la versión nueva con prefijo `v2/` (`v2/main`, `v2/docker`, `v2/cms-strapi`, `v2/despliegue`); la unión final a `main` se hace con una sola solicitud de cambios.
- Mensajes de commit en formato convencional (`feat`, `fix`, `docs`, `test`, `ci`).
- ESLint y Prettier se ejecutan en la integración continua.
- Imágenes de Docker con versión fija.

# Pruebas

Tabla: Estrategia de pruebas.

| Nivel | Herramienta | Qué cubre | Resultado |
|---|---|---|---|
| Sitio completo | Playwright | Navegación, idiomas, accesibilidad y nginx sobre el sitio construido desde Strapi | 35 correctas, 11 omitidas |
| Historial | node:test (`cms/tests/historial.test.mjs`) | Versiones, comparación y restauración | Correcto |
| Seguridad | node:test (`cms/tests/seguridad.test.mjs`) | Acceso sin sesión, alcance de tokens, roles, carga de archivos, límite de intentos, cabeceras | 10 de 10 |
| Acceso | node:test (`cms/tests/acceso.sh`) | TOTP, evasión, suplantación de identidad, roles, invitación y retiro de personas | 16 de 16 |
| Respaldos | node:test (`respaldos/tests/servicio.test.mjs`) | Orden del flujo, seguridad, fallos, S3 que no contesta | 9 de 9 |
| Carga de contenido | node:test (`cms/tests/migracion.sh`) | `--solo-nuevo` agrega lo que falta sin pisar ediciones, borradores ni orden; repetirlo no cambia nada | 5 de 5 |
| Migración | Verificación de conteos | Servicios 14, proyectos 12, integrantes 6, preguntas 7, vacantes 1, artículos 3, páginas 12 por idioma | Correcto |
| Restauración | `pg_restore` en una base vacía | Los conteos de filas coinciden | Correcto |
| Infraestructura | cfn-lint y `docker compose config` | Plantilla y compose válidos | Correcto |
| Contenido | Comparación con el sitio anterior | Solo difieren las imágenes con huella, los paneles de Nosotros y los pies de página | Correcto |

La integración continua (`ci.yml`) ejecuta los trabajos del sitio, del CMS y de la infraestructura. Las pruebas del servicio de respaldos y las del CMS necesitan Postgres y S3 de prueba, que levanta el compose de desarrollo.

# Despliegue, operación y mantenimiento

## Despliegue

El procedimiento exacto está en el Manual de instalación. En resumen: crear la infraestructura con CloudFormation, crear el compose en Dokploy con el archivo `docker/dokploy/compose.yaml`, cargar las variables y desplegar. El sitio, la vista previa y el CMS usan el mismo repositorio.

## Monitoreo y registros

Cada servicio escribe en la salida estándar y los registros se consultan en Dokploy o con `docker compose logs`. `GET /publicar/estado` y `GET /estado` informan el resultado de la última publicación. Las comprobaciones de salud de los contenedores aparecen en `docker compose ps`.

## Respaldo y recuperación

Cada publicación genera un volcado de Postgres en el bucket de respaldos. La plantilla conserva siempre las 5 versiones más recientes, pasa las anteriores a Glacier Instant Retrieval a los 30 días y las elimina a los 730 días. Un ciclo diario de DLM toma snapshots del disco de la instancia. La restauración se prueba con `pg_restore` en una base vacía (véase el Manual de instalación). Como el contenido también queda en el historial, un cambio puntual se revierte desde el panel sin restaurar la base.

# Limitaciones conocidas y deuda técnica

Tabla: Limitaciones conocidas y acciones propuestas.

| Limitación | Impacto | Acción propuesta |
|---|---|---|
| Seis avisos de severidad alta en `npm audit` en dependencias internas de Strapi (zod, koa-body, koa-session, react-router) sin corrección publicada | Riesgo aceptado: el CMS queda detrás del doble factor | Actualizar Strapi cuando haya corrección |
| El build del sitio dentro del servicio de respaldos se probó en local con Docker y con pruebas automáticas; en la instancia real conviene medir el tiempo | Puede variar con el contenido | Medir tras el primer despliegue; la memoria del build es de 512 MB como máximo |
| La construcción del sitio en una instancia de 4 GB no se midió | Posible falta de memoria | Medir en la instancia; aumentar la memoria si es necesario |
| El límite de intentos de inicio de sesión está en la memoria del proceso | Se reinicia con el contenedor | Aceptado; el doble factor limita el riesgo |
| Las credenciales SMTP de SES son un usuario de IAM con claves, a diferencia del resto de AWS | Una llave que custodiar | Guardarla solo en Dokploy y rotarla periódicamente |
| Las etiquetas de algunos campos del panel muestran el nombre técnico | Menor claridad para quien edita | Añadir etiquetas en español |
| El flujo `ci.yml` no se ha ejecutado en GitHub | Sin verificación en la nube | Ejecutarlo tras el primer envío |
| Strapi se construye en el servidor de 4 GB | Posible falta de memoria durante la construcción | Mantener 2 GB de swap |

# Conclusiones y recomendaciones

El sistema cumple el objetivo de que el contenido se edite sin tocar código y se publique con un botón, con historial, doble factor y respaldos verificados en el entorno local. Antes de cambiar el sitio publicado se recomienda: probar la llamada a Dokploy en la instancia real, medir la memoria de la construcción, apuntar el origen de CloudFront al nuevo sitio y desactivar el flujo `deploy-aws-static.yml`.

# Referencias

Tabla: Referencias bibliográficas y documentales.

| Referencia | Descripción |
|---|---|
| Strapi 5, documentación | Tipos de contenido, ganchos del ciclo de vida, roles y tokens |
| Authelia, documentación | Doble factor con TOTP y reglas de control de acceso |
| Traefik, documentación | Middleware forwardAuth |
| Dokploy, documentación de la API | Ruta `compose.deploy` |
| AWS CloudFormation | Referencia de recursos de S3, CloudFront, IAM, ECR, SES y DLM |
| RFC 6238 | Contraseñas de un solo uso basadas en tiempo (TOTP) |
| Manual de usuario y Manual de instalación | Documentos complementarios de esta versión |

# Glosario

Tabla: Términos y siglas utilizados en el documento.

| Término | Definición |
|---|---|
| CMS | Sistema de gestión de contenidos; aquí, Strapi |
| TOTP | Código de un solo uso que cambia cada 30 segundos |
| MFA | Autenticación de varios factores |
| Dokploy | Plataforma que administra los contenedores de la instancia |
| Traefik | Proxy inverso que recibe el tráfico y gestiona el TLS |
| Authelia | Servicio de autenticación con doble factor |
| S3 | Servicio de almacenamiento de objetos de AWS |
| ECR | Registro de imágenes de contenedor de AWS |
| SES | Servicio de correo de AWS |
| DLM | Administrador del ciclo de vida de snapshots de AWS |
| i18n | Soporte de varios idiomas |
| Borrador y publicación | Estados de un contenido: editado o visible en el sitio |
| Contexto adicional | Carpeta que Docker incorpora a la construcción, aquí el contenido exportado |

# Anexo A. Esquemas y diagramas completos

Los diagramas se entregan editables en formato draw.io en `docs/v2/diagramas/` (arquitectura, despliegue, entidad-relación, interacción y flujo). La tabla siguiente resume los recursos de la plantilla de CloudFormation.

Tabla: Recursos de la plantilla `infra/geotrends.yaml`.

| Recurso | Función |
|---|---|
| Bucket de medios | Imágenes y videos del CMS, versionado y privado |
| CloudFront de medios | Entrega pública de los medios con control de acceso de origen |
| Bucket de respaldos | Volcados de Postgres con reglas de retención |
| Repositorio ECR | Imágenes del sitio para volver a versiones anteriores |
| Rol e instancia de perfil | Permisos de la instancia a S3 sin llaves |
| Política de DLM | Snapshot diario de los discos con la etiqueta `geotrends-v2-snapshot=true` |

# Anexo B. Especificación detallada de la API

## Respuesta de `GET /api/sitio`

```
{
  "version": "<identificador de contenido>",
  "es": { "paginas": { "<clave>": { ... } }, "listas": { "servicios": [...], "proyectos": [...],
          "integrantes": [...], "preguntas": [...], "vacantes": [...], "articulos": [...] } },
  "en": { "paginas": { ... }, "listas": { ... } }
}
```

Las páginas se indexan por su clave y cada sección contiene textos e imágenes por clave. Las imágenes incluyen la dirección, el texto alternativo y las dimensiones.

## Códigos de error de la API

Tabla: Códigos de error de la API.

| Código | Servicio | Causa |
|---|---|---|
| 400 | CMS | Datos inválidos o parámetro de población no permitido |
| 401 | CMS, respaldos | Sin sesión, token inválido o secreto incorrecto |
| 403 | CMS | El rol no tiene permiso (por ejemplo, un Redactor al llamar a `/publicar`) |
| 404 | CMS, respaldos | Contenido o ruta inexistente |
| 429 | CMS | Demasiados intentos de inicio de sesión desde la misma dirección |
| 202 | Respaldos | Petición aceptada: la publicación inicia o queda en cola si ya hay una en curso |
| 502 | CMS | El servicio de respaldos no respondió o respondió con error |
