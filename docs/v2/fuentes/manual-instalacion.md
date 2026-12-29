---
titulo: Página web Geotrends. Manual de instalación
resumen: Este manual describe cómo instalar, configurar y verificar la versión 2.0 de la página web de Geotrends: el sitio estático, el CMS (Strapi), la base de datos, el almacenamiento de archivos, el acceso con doble factor y el servicio de respaldos y publicación. Cubre el entorno local de desarrollo y el entorno de producción en una instancia EC2 de AWS con Dokploy, y se dirige a quien instala y opera el sistema.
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

Este manual deja el sistema instalado, configurado y verificado en el entorno indicado.

- Objetivo general: instalar la versión 2.0 de la página web de Geotrends en desarrollo (equipo local) y en producción (AWS con Dokploy).
- Preparar la infraestructura y las dependencias requeridas.
- Desplegar y configurar cada componente con los comandos exactos y en el orden correcto.
- Verificar el funcionamiento y definir los procedimientos de actualización, respaldo y restauración.

# Alcance y audiencia

## Alcance

Cubre la instalación de: el sitio web (nginx), el CMS Strapi, Postgres, el almacenamiento S3, el acceso con doble factor (Authelia y Traefik), el servicio de respaldos y la infraestructura de AWS (plantilla de CloudFormation). No cubre el contenido del sitio (véase el Manual de usuario) ni el diseño del sistema (véase la Documentación técnica).

## Audiencia y conocimientos previos

Personal técnico con conocimientos de: línea de comandos de Linux, Docker y Docker Compose, Git, y conceptos básicos de AWS (EC2, S3, IAM, CloudFormation) y DNS.

## Convenciones del documento

- Los comandos se escriben en bloques de código y se ejecutan en el orden en que aparecen.
- Las partes que la persona instaladora debe reemplazar van entre ángulos, por ejemplo `<id-de-instancia>`.
- No se escriben contraseñas, llaves ni tokens en este documento: se generan al instalar y se guardan en el gestor de secretos del proyecto.
- «Local» es el equipo de desarrollo; «producción» es la instancia EC2 con Dokploy.

# Descripción general del sistema

El sistema publica un sitio estático en español e inglés generado a partir del contenido que el equipo edita en un CMS. Se compone de los módulos de la Tabla 1 y se relaciona como muestra la Figura 1.

![Diagrama de componentes del sistema.](../diagramas/arquitectura.png){6.1}

Tabla: Componentes del sistema que intervienen en la instalación.

| Componente | Servicio del compose | Función |
|---|---|---|
| Sitio web | `web` | nginx sin privilegios que sirve los archivos generados (puerto 8080 interno) |
| Vista previa | `vista-previa` | El mismo sitio construido con borradores; solo en producción, detrás del doble factor |
| CMS | `cms` | Strapi 5: panel de edición, API e historial de cambios (puerto 1337 interno) |
| Base de datos | `postgres` | Postgres 17; guarda el contenido y el historial |
| Almacenamiento | `s3` (local) / S3 de AWS | Imágenes y videos; en local lo simula SeaweedFS |
| Doble factor | `authelia`, `traefik` (local) | Contraseña y código TOTP delante del CMS; en producción usa el Traefik de Dokploy |
| Respaldos | `respaldos` | Copia de Postgres a S3, exporta el contenido y ordena construir el sitio |
| Infraestructura | `infra/geotrends.yaml` | Buckets, CloudFront de medios, roles de IAM, ECR (solo para volver a versiones anteriores del sitio) y snapshots |

# Requisitos previos

## Requisitos de hardware

Tabla: Requisitos mínimos y recomendados de hardware por entorno.

| Entorno | CPU | Memoria | Disco | Notas |
|---|---|---|---|---|
| Local (desarrollo) | 4 núcleos | 8 GB (mínimo 6 GB para Docker) | 15 GB libres | Construir la imagen de Strapi usa cerca de 2,4 GB |
| Producción | 2 vCPU (EC2 t2.medium) | 4 GB + 2 GB de swap | 30 GB EBS | Dokploy construye Strapi en el servidor (necesita unos 2,4 GB): el swap es obligatorio |

## Requisitos de software y dependencias

Tabla: Software y dependencias requeridas.

| Software | Versión | Dónde |
|---|---|---|
| Docker Engine y Docker Compose v2 | 24 o superior | Local y producción |
| Git | 2.30 o superior | Local y servidor |
| Node.js | 22 (solo para cargar el contenido inicial y las pruebas) | Local o contenedor temporal |
| AWS CLI | 2.x | Equipo desde el que se crea la infraestructura |
| GitHub CLI (`gh`) | 2.x (opcional) | Equipo de la persona instaladora |
| Dokploy | 0.25.6 (se recomienda la última versión estable) | Producción |

## Requisitos de red y puertos

Tabla: Puertos y conexiones que deben estar habilitados.

| Puerto | Sentido | Uso | Entorno |
|---|---|---|---|
| 80 y 443 | Entrada pública | Sitio, CMS, acceso y vista previa (`/preview/` del CMS) mediante Traefik (TLS Let's Encrypt) | Producción |
| 22 y 3000 | Entrada restringida a la oficina | SSH y panel de Dokploy | Producción |
| 443 | Salida | AWS (S3, ECR, SES), GitHub, Let's Encrypt | Producción |
| 587 | Salida | Amazon SES (correo de Authelia) | Producción |
| 8080, 1337, 5433, 8333, 8443 | Solo `127.0.0.1` | Sitio, CMS, Postgres, S3 y acceso con doble factor | Local |
| 1337, 5432, 8090, 9091 | Solo red interna de Docker | CMS, Postgres, respaldos y Authelia | Producción (no se publican) |

## Cuentas, accesos y permisos

- Cuenta de AWS con permisos para crear pilas de CloudFormation, roles de IAM, buckets, ECR, SES y CloudFront.
- Acceso de administración al repositorio `Geotrends/geoPlataforma` en GitHub.
- Acceso al panel de Dokploy y a la EC2 por SSH.
- Control del DNS del dominio (registros `A` para el sitio, sus alias `www` y `es`, `cms` y `acceso.cms`; la vista previa no necesita registro).

# Preparación del entorno

## Sistema operativo y cuentas de servicio

Se usa un Linux con Docker (en la EC2: la imagen con la que ya corre Dokploy). No se crean cuentas de servicio nuevas: los contenedores corren sin privilegios y con las capacidades del sistema retiradas.

En la EC2, se agrega espacio de intercambio como red de seguridad para el momento en que se construye el sitio:

```
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
free -h
```

Resultado esperado: la línea `Swap:` de `free -h` muestra 2,0 GiB.

## Directorios y variables de entorno

En producción se crean las carpetas que el compose monta desde el servidor. Van dentro de `/etc/dokploy` porque Dokploy ejecuta el compose desde su propio contenedor, que solo ve esa carpeta. `contenido` y `contenido-borrador` guardan las versiones construidas del sitio público y de la vista previa; las escribe el servicio de respaldos (usuario `1000`) y nginx solo las lee.

```
sudo mkdir -p /etc/dokploy/geotrends/contenido /etc/dokploy/geotrends/contenido-borrador /etc/dokploy/geotrends/usuarios
sudo chown 1000:1000 /etc/dokploy/geotrends/contenido /etc/dokploy/geotrends/contenido-borrador /etc/dokploy/geotrends/usuarios
sudo chmod 700 /etc/dokploy/geotrends/usuarios
```

Las variables de entorno se describen en la Tabla 5 (sección 6.5).

# Procedimiento de instalación

Se instala primero en local (6.1 a 6.7) para conocer el sistema y, después, en producción (6.8).

## Obtención de los artefactos

```
git clone https://github.com/Geotrends/geoPlataforma.git
cd geoPlataforma
git checkout v2/main
```

Resultado esperado: el directorio contiene `compose.yaml`, `Dockerfile`, `cms/`, `respaldos/`, `infra/` y `docker/`. Cuando la versión 2 se integre a `main`, se usa `main`.

## Instalación de dependencias

En local solo se necesita Docker; las dependencias de cada componente se instalan al construir su imagen. Node.js es necesario únicamente para cargar el contenido inicial (6.4) y las pruebas.

```
docker --version
docker compose version
```

Resultado esperado: Docker 24 o superior y Compose v2.

## Instalación y configuración de la base de datos

Postgres se levanta con el compose y crea la base al primer arranque. El mismo arranque crea el usuario `respaldos`, de **solo lectura**, con el script `docker/postgres/lector.sh`; su contraseña viene de la variable `RESPALDOS_CLAVE_BD`. Si la base ya existía antes de la instalación del servicio de respaldos, el usuario se crea una vez con:

```
docker compose exec -T -e RESPALDOS_CLAVE=<clave-de-lectura> postgres sh < docker/postgres/lector.sh
```

## Instalación de la aplicación

```
cp .env.example .env
docker compose up -d --build --wait
docker compose ps
```

Resultado esperado: los servicios `web`, `postgres`, `s3` y `cms` en estado `healthy` o `running`, y `s3-init` en `Exited (0)` (crea los buckets y termina).

Primer ingreso al panel y carga del contenido actual:

1. Abrir `http://localhost:1337/admin` y crear el primer administrador.
2. En **Configuraciones › Tokens de API**, crear un token de tipo **Acceso completo** (solo para esta carga).
3. Cargar el contenido, usando el token en la variable `CMS_TOKEN`:

```
npm ci
CMS_URL=http://localhost:1337 CMS_TOKEN=<token-de-acceso-completo> node scripts/cms/migrar.mjs
```

Resultado esperado: líneas como `servicio: 14 es / 14 en`, `proyecto: 12 es / 12 en`, `páginas es: 13` y `archivos subidos: 101`. El comando se puede repetir sin duplicar contenido. Terminada la carga, se borra el token.

4. Crear el token que usa el build: tipo **Personalizado**, con el único permiso **Sitio › find**.

```
CMS_URL=http://localhost:1337 CMS_TOKEN=<token-personalizado> npm run build
```

Resultado esperado: el mensaje `build:` con el número de archivos con hash, y la carpeta `dist/` con el sitio generado desde el CMS.

## Configuración

Tabla: Parámetros de configuración del sistema.

| Variable | Descripción | Ejemplo o valor |
|---|---|---|
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | Base de datos y usuario del CMS | `geotrends`; la clave se genera |
| `RESPALDOS_CLAVE_BD` | Contraseña del usuario de solo lectura `respaldos` | Se genera |
| `S3_MEDIA_BUCKET`, `S3_BACKUPS_BUCKET` | Buckets de medios y de respaldos | Salidas de la pila de CloudFormation |
| `S3_PUBLIC_URL` | URL desde la que el navegador lee los medios | `https://<id>.cloudfront.net` |
| `AWS_REGION` | Región de AWS | `us-east-1` |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Solo en local (SeaweedFS). En producción no existen: se usa el rol de la instancia | Valores de `.env.example` |
| `CMS_APP_KEYS`, `CMS_API_TOKEN_SALT`, `CMS_ADMIN_JWT_SECRET`, `CMS_TRANSFER_TOKEN_SALT`, `CMS_ENCRYPTION_KEY` | Secretos de Strapi, distintos y aleatorios | `openssl rand -base64 32` (`CMS_APP_KEYS` lleva cuatro separados por coma) |
| `ACCESO_SMTP_SERVIDOR`, `ACCESO_SMTP_USUARIO`, `ACCESO_SMTP_CLAVE`, `ACCESO_SMTP_REMITENTE` | Correo de Authelia por Amazon SES | Credenciales SMTP creadas en la consola de SES (paso 4 de 6.8) |
| `CMS_TOKEN_BUILD` | Token Personalizado `Sitio › find` | Se crea en Strapi |
| `RESPALDOS_SECRETO` | Secreto compartido entre Strapi y respaldos | `openssl rand -base64 32` |
| `DATOS_DIR` | Carpeta del servidor con `contenido`, `contenido-borrador` y `usuarios` | `/etc/dokploy/geotrends` |
| `SITIO_HOST`, `CMS_HOST`, `ACCESO_HOST`, `ACCESO_DOMINIO` | Dominios del sitio, del CMS (la vista previa queda en `https://<CMS_HOST>/preview/`), de Authelia y de la cookie de sesión | `geotrends.co`, `cms.geotrends.co`, `acceso.cms.geotrends.co` y `cms.geotrends.co` |
| `SITIO_ALIAS_1`, `SITIO_ALIAS_2` | Otros nombres del sitio (opcional): redirigen a `SITIO_HOST` con su propio certificado | `www.geotrends.co` y `es.geotrends.co` |
| `ACCESO_SESSION_SECRET`, `ACCESO_STORAGE_KEY`, `ACCESO_JWT_SECRET` | Secretos de Authelia | `openssl rand -base64 32` |
| `ACCESO_CMS_SECRETO` | Secreto con el que Strapi reconoce las peticiones que aprobó Authelia (32 caracteres o más) | `openssl rand -base64 32` |
| `ACCESO_PRIMER_CORREO`, `ACCESO_PRIMER_NOMBRE` | Primera persona con rol Administrador; solo se usa si la lista de personas no existe | Correo y nombre reales |

El archivo `docker/dokploy/ejemplo.env` lista todas las variables de producción.

## Inicio de los servicios

```
docker compose up -d                    # sitio, CMS, Postgres y S3
docker compose --profile acceso up -d   # agrega Traefik y Authelia (doble factor)
docker compose --profile publicar up -d --build   # agrega respaldos y el botón Publicar sitio
docker compose logs -f cms
```

Resultado esperado: el registro de `cms` termina con `Strapi started successfully`.

Para probar en local el inicio de sesión con doble factor, se escribe en `.env` un valor de 32 caracteres o más en `ACCESO_CMS_SECRETO`, se revisa `ACCESO_PRIMER_CORREO` y se levanta el perfil `acceso`. El panel queda en `https://cms.geotrends.localhost:8443`. En local los correos no se envían, se guardan en un archivo:

```
docker compose --profile acceso exec authelia cat /data/notificaciones.txt
```

En la pantalla de acceso se pulsa **Olvidé mi contraseña** con el correo de `ACCESO_PRIMER_CORREO`, se abre el enlace que aparece en el archivo y se pone la contraseña. Sin `ACCESO_CMS_SECRETO`, el panel se abre en `http://localhost:1337/admin` con el inicio de sesión de Strapi.

## Instalación mediante contenedores

Todo el sistema corre en contenedores. Resumen del orden de arranque en local:

1. `docker compose up -d --build --wait` (sitio, CMS, Postgres, S3).
2. Primer ingreso y token (sección 6.4).
3. `docker compose --profile acceso up -d` (doble factor).
4. `docker compose --profile publicar up -d --build` (respaldos).

## Instalación en producción (AWS y Dokploy)

Los pasos se ejecutan en este orden. Los marcados «a cargo de quien administra el servidor» se confirman antes de continuar.

1. **Dokploy actualizado y respaldo previo.** A cargo de quien administra el servidor: crear un snapshot del disco de la EC2 y actualizar Dokploy a la última versión estable.
2. **Infraestructura de AWS.** Desde un equipo con la AWS CLI configurada:

```
aws cloudformation create-change-set --stack-name geotrends-v2 --change-set-name inicial --change-set-type CREATE --template-body file://infra/geotrends.yaml --parameters ParameterKey=Entorno,ParameterValue=prod --capabilities CAPABILITY_NAMED_IAM
aws cloudformation describe-change-set --stack-name geotrends-v2 --change-set-name inicial --query 'Changes[].ResourceChange.[Action,LogicalResourceId,ResourceType]' --output table
aws cloudformation execute-change-set --stack-name geotrends-v2 --change-set-name inicial
aws cloudformation wait stack-create-complete --stack-name geotrends-v2
aws cloudformation describe-stacks --stack-name geotrends-v2 --query 'Stacks[0].Outputs' --output table
```

Se revisa el listado de cambios antes de ejecutar: solo debe crear recursos nuevos (`geotrends-v2-…`). Resultado esperado: salidas con los nombres de los buckets, el dominio de CloudFront de medios y la URI del repositorio ECR del sitio.

3. **Instancia EC2.** Asociar el rol de la pila, exigir IMDSv2 con salto 2 (para que los contenedores lean las credenciales) y etiquetar para los snapshots:

```
aws ec2 associate-iam-instance-profile --instance-id <id-de-instancia> --iam-instance-profile Name=geotrends-v2-instancia-prod
aws ec2 modify-instance-metadata-options --instance-id <id-de-instancia> --http-tokens required --http-put-response-hop-limit 2
aws ec2 create-tags --resources <id-de-instancia> --tags Key=geotrends-v2-snapshot,Value=true
```

En el grupo de seguridad solo se dejan abiertos 80 y 443 al público; SSH y el panel de Dokploy, restringidos.

4. **Correo (Amazon SES).** En la consola de SES se verifica el dominio o el remitente (`ACCESO_SMTP_REMITENTE`), se pide la salida del modo de pruebas (sandbox) y se crean las credenciales SMTP (**SMTP settings › Create SMTP credentials**). Usuario y clave se guardan en Dokploy como `ACCESO_SMTP_USUARIO` y `ACCESO_SMTP_CLAVE`. Estas credenciales son un caso aparte: SES no admite el rol de la instancia para enviar por SMTP.

5. **Carpetas.** En la EC2 se crean las carpetas de la sección 5.2. La lista de personas (`users.yml`) la crea el sistema en el primer arranque con `ACCESO_PRIMER_CORREO` y `ACCESO_PRIMER_NOMBRE`; no se edita a mano.
6. **DNS.** Registros tipo A para `SITIO_HOST`, `SITIO_ALIAS_1`, `SITIO_ALIAS_2`, `CMS_HOST` y `ACCESO_HOST` hacia la IP elástica de la EC2 (la vista previa no necesita registro propio). En el dominio raíz (`@`) debe haber solo registros A hacia la EC2 y ningún reenvío de GoDaddy. `ACCESO_DOMINIO` debe ser un dominio que contenga al CMS y a Authelia: con `cms.geotrends.co` sirve para `cms.geotrends.co` y `acceso.cms.geotrends.co`. Las rutas las declara el compose con etiquetas de Traefik; no se usa la pestaña **Domains** de Dokploy, porque no permite poner Authelia delante del CMS ni de la vista previa.
7. **Compose en Dokploy.** Crear un servicio **Compose** de origen Git (repositorio `Geotrends/geoPlataforma`, rama `main`, ruta `docker/dokploy/compose.yaml`), pegar las variables de `docker/dokploy/ejemplo.env` con valores reales y pulsar **Deploy**. Los dominios y los certificados los gestionan las etiquetas Traefik del compose.
8. **Primer ingreso.** Abrir `https://<CMS_HOST>/admin`, pulsar **Olvidé mi contraseña** con el correo de `ACCESO_PRIMER_CORREO`, poner la contraseña desde el enlace que llega y registrar el teléfono (el código de confirmación también llega por correo). El panel se abre con rol Administrador. Crear el token Personalizado `Sitio › find`, guardarlo en `CMS_TOKEN_BUILD` y volver a desplegar. Las demás personas se invitan desde el menú **Personas**.
9. **Contenido inicial.** Desde la EC2, con un token temporal de acceso completo y la red interna del compose:

```
docker network ls | grep interna
docker run --rm --network <red-interna> -v "$PWD":/app -w /app -e CMS_URL=http://cms:1337 -e CMS_TOKEN=<token-de-acceso-completo> node:22.24.0-alpine3.24 sh -c "npm ci && node scripts/cms/migrar.mjs"
```

Esta carga completa **sobrescribe** el contenido del CMS con el del HTML: solo se usa una vez, con el CMS vacío. Cuando el sitio gane campos nuevos y el CMS ya tenga cambios, se usa `node scripts/cms/migrar.mjs --solo-nuevo` (sección 8.3); con `--agrupar` también reorganiza en grupos (Tarjeta 1, Tarjeta 2…) las páginas que ya estaban cargadas, conservando lo editado.

10. **Publicación.** Entrar a Strapi y pulsar **Publicar sitio**. No hace falta ningún token de Dokploy: el servicio de respaldos construye el sitio por su cuenta y tarda segundos. Al desplegar por primera vez, ese servicio construye solo el sitio inicial (con el contenido de Strapi si ya hay, o con la copia del repositorio si no).
11. **Vista previa.** Para encenderla, agregar en Environment `COMPOSE_PROFILES=vista-previa` y volver a desplegar. Comprobar con `docker ps --format '{{.Names}}' | grep vista-previa` y abrir `https://<CMS_HOST>/preview/`, que pide el doble factor. Sin esa variable el servicio no existe y la ruta `/preview/` del CMS no responde. Si el botón **Actualizar vista previa** falla con «Strapi respondió 401», el token `CMS_TOKEN_BUILD` sigue en `pendiente` o no se desplegó después de cambiarlo.
12. **CloudFront del sitio** (cuando se decida el cambio): cambiar el origen de la distribución actual al dominio de la EC2. Revertir es volver a poner el bucket S3 anterior como origen.

# Verificación de la instalación

Tabla: Pruebas de verificación posteriores a la instalación.

| Prueba | Comando o acción | Resultado esperado |
|---|---|---|
| Servicios arriba | `docker compose ps` | Todos `healthy` o `running` |
| Sitio responde | `curl -s http://localhost:8080/healthz` | `ok` |
| Versión del sitio | `curl -s http://localhost:8080/version.json` | JSON con commit y fecha |
| CMS responde | `curl -s http://localhost:1337/_health` | Código 204 |
| Acceso con doble factor | Abrir el panel sin sesión | Redirige a la pantalla de acceso |
| Pruebas del CMS | `node --test cms/tests/seguridad.test.mjs` (con `CMS_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`) | Todas pasan |
| Pruebas de respaldos | `node --test respaldos/tests/` (con S3 de prueba) | Todas pasan |
| Pruebas del sitio | `npx playwright test` | 35 pasan, 11 omitidas (solo corren contra nginx) |
| Publicación | Pulsar **Publicar sitio** en el panel | «Respaldo guardado y construcción del sitio iniciada» y un nuevo `version.json` |
| Respaldo en S3 | `aws s3api list-object-versions --bucket <bucket-respaldos> --prefix contenido/` | Una versión nueva por cada publicación |
| Sitio sin el CMS | Detener `cms` y abrir el sitio | El sitio sigue respondiendo |

# Actualización de versiones

## Respaldo previo a la actualización

Pulsar **Publicar sitio** (genera un respaldo versionado) o ejecutar el respaldo manual de la sección 9.2, y crear un snapshot del disco de la EC2.

## Procedimiento de actualización

1. Subir los cambios a `main`.
2. En Dokploy, abrir el compose y pulsar **Deploy**: Dokploy descarga el repositorio y construye de nuevo `cms`, `respaldos` y el sitio.
3. Para actualizar Postgres, Authelia o nginx se cambia la versión fija en `compose.yaml`, `docker/dokploy/compose.yaml` y `Dockerfile`, y se repite el procedimiento. Un cambio de versión **mayor** de Postgres exige migrar los datos: se restaura el respaldo en el servidor nuevo.
4. Repetir la verificación de la sección 7.

## Campos nuevos en un CMS que ya se usa

Cuando una versión nueva del sitio agrega secciones o textos editables (por ejemplo, una tarjeta nueva en Contacto), el CMS no los tiene hasta que se carguen. La carga completa no sirve porque sobrescribe lo que la gente editó. Para agregar solo lo que falta:

```
docker run --rm --network <red-interna> -v "$PWD":/app -w /app -e CMS_URL=http://cms:1337 -e CMS_TOKEN=<token-de-acceso-completo> node:22.24.0-alpine3.24 sh -c "npm ci && node scripts/cms/migrar.mjs --solo-nuevo"
```

Resultado esperado: una línea `agregado: 0 documentos nuevos y N textos o imágenes nuevos en páginas`. Qué hace y qué no:

- Agrega a cada página las secciones, textos e imágenes que no existen (se reconocen por su clave) y deja intacto todo lo demás: valores editados, textos alternativos de imágenes y orden.
- Crea servicios, proyectos y artículos que no existan y no modifica los existentes. Integrantes, preguntas y vacantes solo se cargan si no hay ninguno, porque se distinguen por su posición y esta se puede cambiar en el CMS.
- Si una página tiene cambios sin publicar, lo nuevo queda también como borrador y no se publica nada por ellos; el aviso `con cambios sin publicar` lista esas páginas. Se publican al publicar la página.
- Se puede repetir: sin novedades, el resultado es `0 documentos nuevos y 0 textos`.
- Los cambios del repositorio (HTML) que no son campos nuevos, como un enlace distinto, no se aplican: lo que está en el CMS manda y se cambia desde el CMS.

## Reversión a la versión anterior

- **Sitio publicado:** las tres últimas versiones quedan en `/etc/dokploy/geotrends/contenido` (carpetas `v-…`). Para volver a una, apuntar el enlace `actual` a ella, por ejemplo `cd /etc/dokploy/geotrends/contenido && sudo ln -sfn v-<número> actual`.
- **Código o Strapi:** en Dokploy, usar el despliegue anterior del compose (pestaña Deployments) o desplegar el commit anterior del repositorio.
- **Datos:** restaurar el respaldo anterior (sección 9.3).
- **Producción completa:** devolver el origen de CloudFront al bucket S3 anterior.

# Copias de seguridad y restauración

## Elementos que se respaldan

Tabla: Elementos respaldados.

| Qué | Dónde | Protección |
|---|---|---|
| Contenido e historial | Dump de Postgres en el bucket de respaldos | Versionado; siempre las 5 versiones más recientes; Glacier a los 30 días; borrado a los 730 días |
| Imágenes y videos | Bucket de medios | Versionado (versiones antiguas, 90 días) |
| Disco de la EC2 | Snapshots EBS | Diarios, 14 conservados |
| Sitio generado | ECR y Dokploy | Imágenes anteriores para volver atrás |

## Procedimiento de respaldo

El respaldo se hace solo cada vez que alguien pulsa **Publicar sitio**. También se puede hacer a mano:

```
docker compose exec -T respaldos pg_dump --format=custom --no-owner --no-privileges > manual.dump
ls -l manual.dump
```

## Procedimiento de restauración

1. Descargar la versión deseada del dump:

```
aws s3api list-object-versions --bucket <bucket-respaldos> --prefix contenido/geotrends.dump --query 'Versions[].[VersionId,LastModified]' --output table
aws s3api get-object --bucket <bucket-respaldos> --key contenido/geotrends.dump --version-id <version> geotrends.dump
```

2. Crear una base vacía y restaurar:

```
docker compose exec -T postgres createdb -U geotrends geotrends_restaurada
docker compose cp geotrends.dump postgres:/tmp/geotrends.dump
docker compose exec -T postgres pg_restore --no-owner -U geotrends -d geotrends_restaurada /tmp/geotrends.dump
docker compose exec -T postgres psql -U geotrends -d geotrends_restaurada -c "select count(*) from servicios"
```

3. Si el contenido es el esperado, se cambia `POSTGRES_DB` a `geotrends_restaurada` (o se renombra la base) y se vuelve a desplegar. Después se pulsa **Publicar sitio**.

El procedimiento se probó con el contenido de desarrollo: las tablas `servicios`, `proyectos`, `articulos`, `paginas` e `historial_versiones` quedaron con el mismo número de filas.

# Desinstalación

En local:

```
docker compose --profile acceso --profile publicar down      # conserva los datos
docker compose --profile acceso --profile publicar down -v   # borra base de datos y archivos
```

En producción: eliminar el compose en Dokploy, y la pila de CloudFormation con `aws cloudformation delete-stack --stack-name geotrends-v2`. Los buckets de medios y de respaldos se conservan a propósito (`DeletionPolicy: Retain`); se vacían y se borran a mano solo cuando ya no hagan falta.

# Solución de problemas

## Problemas frecuentes

Tabla: Problemas frecuentes durante la instalación y su solución.

| Problema | Causa probable | Solución |
|---|---|---|
| `cms` reinicia en bucle | Falta una variable `CMS_*` o la base no responde | `docker compose logs cms`; completar `.env` |
| La construcción de `cms` termina con «Killed» | Memoria insuficiente (necesita unos 2,4 GB) | Crear o ampliar el swap del servidor (2 GB) y repetir el despliegue |
| `Cannot find module 'pg'` o `npm ci` falla en `cms` | `package-lock.json` generado con otra versión de npm | Regenerarlo dentro de `node:22.24.0-alpine3.24`: `npm install --package-lock-only` |
| Imágenes que no cargan en el panel | `S3_PUBLIC_URL` no es accesible desde el navegador | Corregir la URL (en producción, CloudFront) |
| `429 Too many requests` al ingresar | Límite de intentos del panel | Esperar unos minutos |
| «Contraseña inválida» tras restablecerla | Authelia bloquea 10 minutos después de 3 intentos fallidos en 2 minutos, y mientras dura muestra el mismo mensaje | Comprobar en `docker logs <authelia>` la línea `banned until`; esperar a que pase la hora indicada y entrar una sola vez |
| La vista previa no abre, o «Strapi respondió 401» al actualizarla | Falta `COMPOSE_PROFILES=vista-previa`, o `CMS_TOKEN_BUILD` sigue en `pendiente` | Definir la variable o el token y volver a desplegar (paso 11 del procedimiento de instalación) |
| El CMS o la vista previa dan «404 page not found» pero el sitio público abre | El contenedor `authelia` no existe o no está sano: Traefik descarta las rutas que dependen de su middleware | `docker ps` debe mostrar `…-authelia-1` sano; si falta, volver a desplegar con el `compose.yaml` completo (los códigos TOTP se conservan en el volumen `authelia-data`) |
| «Authentication failed» en el segundo factor | Hora del teléfono o del servidor desfasada | Sincronizar la hora (NTP) |
| El build falla con «No se pudo leer … /api/sitio» | Token inválido o Strapi detenido | Revisar `CMS_TOKEN` y que el token sea Personalizado con `Sitio › find` |
| El build falla con «El contenido del CMS está incompleto» | No hay contenido publicado en ambos idiomas | Publicar el contenido y reintentar; el sitio anterior sigue en línea |
| El respaldo falla con «password authentication failed» | Usuario `respaldos` sin crear o con otra clave | Ejecutar `docker/postgres/lector.sh` (sección 6.3) con `RESPALDOS_CLAVE_BD` |
| El sitio da 404 y no se ha publicado nada | El servicio de respaldos no pudo construir al arrancar | Revisar `docker logs` del servicio `respaldos`; que `CMS_TOKEN_BUILD` sea válido y que las carpetas de `/etc/dokploy/geotrends` sean de `1000:1000` |
| El sitio muestra contenido viejo | Se reutilizó la caché de Docker | Verificar que `/etc/dokploy/geotrends/contenido/sitio.json` cambió; el compose lo toma como contexto de build |
| No llega el correo de invitación o de contraseña | SES sigue en modo de pruebas o las credenciales SMTP son incorrectas | Revisar `docker compose logs authelia` y los pasos de SES; después, **Enviar enlace** en **Personas** |
| «Al CMS se entra por la dirección pública, con doble factor» | Se abrió Strapi sin pasar por Traefik, o `ACCESO_CMS_SECRETO` difiere entre servicios | Entrar por `https://<CMS_HOST>/admin`; volver a desplegar el compose completo |
| La única persona Administradora perdió el teléfono | No hay quien la vuelva a invitar | `docker compose exec authelia authelia storage user totp delete <usuario> --config /config/configuration.yml --config /config/notificador.yml` (el usuario es la clave en `users.yml`) y registrar el teléfono de nuevo |

## Ubicación de los registros

```
docker compose logs -f cms
docker compose logs -f respaldos
docker compose logs -f authelia
```

En producción, los mismos registros están en la pestaña **Logs** de cada servicio en Dokploy. El resultado de la última publicación se ve en el panel (**Publicar sitio**) y en `GET /estado` del servicio de respaldos.

# Soporte y contactos

Tabla: Contactos de soporte para la instalación y operación.

| Tema | Contacto |
|---|---|
| Aplicación y despliegue | Equipo de desarrollo de Geotrends |
| Servidor, AWS y Dokploy | Responsable del servidor de Geotrends |
| Dominio y DNS | Responsable del dominio |

# Referencias

Tabla: Referencias bibliográficas y documentales.

| Documento | Uso |
|---|---|
| Documentación técnica. Página web Geotrends | Arquitectura, datos y seguridad |
| Manual de usuario. Página web Geotrends | Uso del panel |
| docs/v2/DOCKER.md (repositorio) | Notas de desarrollo y operación |
| Documentación de Dokploy, Strapi, Authelia, Traefik y AWS CloudFormation | Referencia de cada producto |

# Glosario

Tabla: Términos y siglas utilizados en el documento.

| Término | Significado |
|---|---|
| CMS | Sistema de gestión de contenido (Strapi) |
| Compose | Archivo que describe varios contenedores que corren juntos |
| Dokploy | Plataforma que despliega los contenedores en la EC2 |
| EC2, S3, ECR, IAM | Servidor virtual, almacenamiento de archivos, registro de imágenes y control de permisos de AWS |
| IMDSv2 | Servicio por el que la instancia obtiene credenciales temporales de su rol |
| TOTP | Código de seis dígitos que cambia cada 30 segundos (Google Authenticator) |
| SES | Servicio de correo de AWS (Simple Email Service) |
| Dump | Copia completa de la base de datos |

# Anexo A. Lista de verificación previa a la instalación

Tabla: Lista de verificación previa a la instalación.

| Elemento | Verificado |
|---|---|
| Snapshot del disco de la EC2 creado | |
| Dokploy actualizado y aplicaciones existentes comprobadas | |
| Swap de 2 GB activo | |
| Grupo de seguridad con solo 80 y 443 públicos | |
| Pila de CloudFormation creada y salidas anotadas | |
| Rol de instancia asociado e IMDSv2 con salto 2 | |
| Credenciales SMTP de SES creadas | |
| DNS de sitio, alias, `cms` y `acceso.cms` apuntando a la IP elástica de la EC2 | |
| Carpetas `/etc/dokploy/geotrends/…` creadas, con su dueño y permisos | |
| Secretos generados y guardados en el gestor de secretos | |

# Anexo B. Registro de instalación

Tabla: Registro de instalación.

| Campo | A completar |
|---|---|
| Fecha y hora | |
| Persona que instala | |
| Entorno (local o producción) | |
| Versión instalada (commit y etiquetas de imagen) | |
| Resultado de las pruebas de la sección 7 | |
| Observaciones | |
