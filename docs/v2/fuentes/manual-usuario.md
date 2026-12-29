---
titulo: Página web Geotrends. Manual de usuario
resumen: Este manual explica cómo el equipo de Geotrends mantiene el contenido del sitio web (textos, imágenes, proyectos, blog, equipo y vacantes, en español y en inglés) desde el panel de administración, y cómo lo publica. Cubre la versión 2.0 del sitio y los roles Redactor, Publicador y Administrador técnico.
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

Este manual permite a las personas del equipo de Geotrends cambiar el contenido del sitio web sin tocar código y publicarlo con seguridad.

- Objetivo general: orientar el uso del panel de administración del sitio según el rol asignado.
- Explicar el ingreso con doble factor y la navegación del panel.
- Describir paso a paso cómo editar, traducir, publicar y revisar el contenido, y cómo recuperar una versión anterior.
- Facilitar la resolución de dudas y de los mensajes más frecuentes.

# Alcance y audiencia

## Alcance

El manual cubre el panel de administración del sitio (llamado «el panel» en este documento): el contenido de las páginas, los servicios, los proyectos, los artículos del blog, el equipo, las preguntas frecuentes y las vacantes, las imágenes y los videos, el historial de cambios, la vista previa y el botón **Publicar sitio**. No cubre la instalación del sistema (véase el Manual de instalación) ni su diseño técnico (véase la Documentación técnica).

## Audiencia

Se dirige a tres perfiles. La Tabla 1 indica qué secciones lee cada uno.

Tabla: Guía de lectura del manual según el rol.

| Si la persona usuaria es… | Debe leer | Secciones |
|---|---|---|
| Redactor | Secciones comunes y el bloque del Redactor | 5 a 8 y 9.1 |
| Publicador | Secciones comunes y los bloques del Redactor y del Publicador | 5 a 8, 9.1 y 9.2 |
| Administrador técnico | Todo el manual | 4 a 9 |

## Convenciones del documento

- Los nombres de botones, menús y campos aparecen en **negrita**, tal como se ven en pantalla.
- Los números rojos de las capturas remiten a la lista que las acompaña.
- Los campos marcados con un asterisco rojo (*) son obligatorios.
- Los nombres de los campos se muestran en el panel tal como se guardan (por ejemplo, `titulo` o `descripcion`).

# Descripción general del sistema

El sitio de Geotrends es estático: se genera a partir del contenido que se guarda en el panel y se sirve en español y en inglés. Quien edita no necesita conocimientos técnicos. El flujo es siempre el mismo (Figura 1): se edita y se **publica** cada contenido en el panel, y después se pulsa **Publicar sitio** para que los cambios aparezcan en la web. Antes de publicar el sitio se guarda automáticamente una copia de seguridad del contenido.

![Flujo de publicación del contenido al sitio web.](../diagramas/flujo.png){6.1}

El panel se organiza en módulos que se muestran en la barra lateral (Tabla 2).

Tabla: Módulos del sistema y roles que acceden a ellos.

| Módulo | Para qué sirve | Redactor | Publicador | Administrador |
|---|---|---|---|---|
| Contenido | Editar páginas, servicios, proyectos, blog, equipo, preguntas y vacantes | Sí (sin publicar ni borrar) | Sí | Sí |
| Biblioteca de medios | Subir y reutilizar imágenes y videos | Sí | Sí | Sí |
| Publicar sitio | Publicar la web y actualizar la vista previa | No | Sí | Sí |
| Historial (panel lateral de cada contenido) | Comparar y restaurar versiones | Sí | Sí | Sí |
| Configuraciones | Usuarios, roles y tokens | No | No | Sí |

# Roles y permisos

## Descripción de los roles

Tabla: Roles definidos en el sistema.

| Rol | Descripción |
|---|---|
| Redactor | Crea y edita contenido y sube archivos. No publica, no despublica ni borra. Sus cambios quedan como borrador hasta que un Publicador los publique. |
| Publicador | Hace todo lo del Redactor, y además publica, despublica y borra contenido y pulsa **Publicar sitio**. |
| Administrador técnico (Super Admin) | Administra usuarios, roles y tokens, y tiene todos los permisos. Está pensado para la persona que da soporte técnico. |

Strapi trae también los roles Editor y Author. No se usan en Geotrends.

## Matriz de permisos por rol

Tabla: Matriz de permisos por rol y funcionalidad.

| Funcionalidad | Redactor | Publicador | Administrador |
|---|---|---|---|
| Ver y editar contenido | Sí | Sí | Sí |
| Crear contenido nuevo | Sí | Sí | Sí |
| Publicar o despublicar contenido | No | Sí | Sí |
| Borrar contenido | No | Sí | Sí |
| Subir archivos a la biblioteca | Sí | Sí | Sí |
| Ver y restaurar versiones del historial | Sí | Sí | Sí |
| Publicar sitio y actualizar la vista previa | No | Sí | Sí |
| Crear usuarios, cambiar roles, crear tokens | No | No | Sí |

## Cómo identificar el rol asignado

Cada persona ve su nombre y rol en la pantalla de inicio, en el recuadro **Perfil**. También lo muestra la lista de usuarios (sección 9.3). Si falta un menú descrito en este manual, el rol asignado no lo incluye y debe pedirse al Administrador técnico.

# Requisitos de acceso

Tabla: Requisitos para utilizar el sistema.

| Requisito | Detalle |
|---|---|
| Navegador | Versión reciente de Chrome, Edge, Firefox o Safari |
| Conexión | Internet desde cualquier lugar; no se necesita VPN |
| Invitación | Correo con el enlace para poner la contraseña, enviado por un Administrador |
| Aplicación de códigos | Google Authenticator, Microsoft Authenticator u otra aplicación TOTP instalada en el teléfono |
| Pantalla | Mínimo 1280 px de ancho para trabajar cómodamente |

# Acceso al sistema

Se entra una sola vez, con el **correo**, la **contraseña** y el **código** de seis dígitos que muestra el teléfono.

## Primer ingreso

1. Abrir el correo de invitación y pulsar el enlace. Vence en 24 horas; si ya venció, en la pantalla de acceso se pulsa **Olvidé mi contraseña** para recibir otro.
2. Escribir la contraseña propia. Nadie más la conoce, ni siquiera quien envió la invitación.
3. Abrir la dirección del panel (`https://cms.` seguida del dominio de Geotrends) y entrar con el correo y la contraseña nueva.
4. Pulsar **Registrar dispositivo**, escribir el código de confirmación que llega por correo y escanear el código QR con la aplicación de códigos.

## Inicio de sesión

1. Abrir la dirección del panel. El sistema muestra la pantalla de acceso.
2. Escribir el correo en **Usuario**, escribir la **contraseña** y pulsar **Iniciar sesión**.

![Pantalla de acceso con correo y contraseña.](../img/01-acceso-usuario.png){5.2}

3. Escribir el código de seis dígitos de la aplicación. Se abre el panel, sin pedir nada más.

![Pantalla del segundo factor: código de la aplicación.](../img/02-acceso-codigo.png){5.2}

Después de tres intentos fallidos seguidos en dos minutos, el acceso se bloquea diez minutos para ese usuario. La sesión se cierra tras una hora sin actividad y, en todo caso, a las doce horas.

## Recuperación y cambio de contraseña

- **Olvidé la contraseña:** en la pantalla de acceso se pulsa **Olvidé mi contraseña**, se escribe el correo y se sigue el enlace que llega.
- **Quiero cambiarla:** en el menú **Personas**, se pulsa **Cambiar mi contraseña**.
- **Perdí el teléfono:** se le pide a una persona con rol Administrador que quite la cuenta y la vuelva a invitar (sección 9.3). El historial se conserva.

## Cierre de sesión

Se pulsa el círculo con las iniciales, abajo a la izquierda, y se elige **Cerrar sesión**. En equipos compartidos conviene cerrar también la pestaña del navegador.

# Navegación general de la interfaz

El inicio muestra las últimas entradas editadas y publicadas, el perfil y el total de entradas. La barra lateral izquierda da acceso a los módulos.

![Inicio del panel y barra lateral.](../img/04-inicio-panel.png){5.6}

Tabla: Elementos de la interfaz y su función.

| N.º | Elemento | Función |
|---|---|---|
| 1 | Contenido (pluma) | Abre la lista de tipos de contenido |
| 2 | Biblioteca de medios | Imágenes y videos subidos |
| 3 | Publicar sitio (cohete) | Publicar la web y la vista previa; solo Publicador y Administrador |
| 4 | Configuraciones (engranaje) | Usuarios, roles y tokens; solo Administrador |
| Abajo | Iniciales | Perfil y cierre de sesión |

# Funcionalidades comunes a todos los roles

## Encontrar y abrir un contenido

1. Pulsar **Contenido** (1) y elegir el tipo en la lista de la izquierda (por ejemplo, **Servicio**).
2. En la tabla, pulsar la fila (2) del contenido que se desea editar. Para crear uno nuevo se pulsa **Crear nueva entrada** (3).

![Lista de servicios.](../img/05-lista-servicios.png){5.6}

Tabla: Tipos de contenido y dónde se ven en el sitio.

| Tipo | Qué contiene | Dónde aparece |
|---|---|---|
| Página | Los textos y las imágenes fijas de cada página, agrupados por secciones | Cada página del sitio, el menú y el pie de página |
| Servicio | Servicios de Ciudades y de Industria, con imagen y descripción | Inicio, Ciudades e Industria |
| Proyecto | Proyectos con cliente, año, imagen y variantes por servicio | Carrusel de proyectos del inicio y su ventana de detalle |
| Artículo del blog | Artículos con portada y cuerpo en bloques | Blog |
| Integrante del equipo | Nombre, cargo, foto y funciones | Nosotros |
| Pregunta frecuente | Pregunta y respuesta por grupo | Inicio |
| Vacante | Descripción de cada oferta de empleo, con su imagen de portada | Trabaja con nosotros |

## Editar un contenido y cambiar de idioma

Cada contenido existe en español y en inglés. El idioma se cambia con el selector de la parte superior derecha (1). Cada idioma se guarda y se publica por separado.

![Edición de un servicio.](../img/06-editar-servicio.png){5.6}

1. Elegir el idioma en el selector (1).
2. Modificar los campos. Los límites de caracteres aparecen bajo cada campo. Un campo obligatorio vacío impide guardar.
3. Pulsar **Guardar** (3). El contenido queda como **borrador**: todavía no se ve en la web.
4. Para pasar al otro idioma, abrir el selector y elegir **English (en)**. Si todavía no existe, el panel ofrece crearlo; se llenan los campos traducidos y se guarda.

## Cambiar una imagen o un video

1. En el campo de imagen, pulsar **Agregar recurso** o el lápiz del archivo actual.
2. Elegir un archivo ya subido o pulsar **Agregar nuevos recursos** y arrastrar el archivo desde el computador.
3. Confirmar con **Terminar**. Las imágenes se aceptan en formatos de imagen y los videos en formatos de video; también se aceptan PDF. No se aceptan SVG ni archivos HTML o de código.
4. Escribir el texto alternativo (`alternativo`) cuando el contenido lo pide: describe la imagen para personas con baja visión y para buscadores.

**Logos.** Cada logo del sitio tiene una imagen para el **modo oscuro** y otra para el **modo claro**; el sitio muestra la del modo que tenga activo cada visitante.

| Logo | Dónde se cambia | Recomendación |
|------|-----------------|---------------|
| Portada | Página **Inicio**, sección «Ingeniería Acústica y» | Cuadrado: se recorta en círculo sobre el video |
| Barra de navegación | Página **Menú y pie de página**, sección «Menú». Son cuatro: computador y celular, en cada modo | Horizontal para computador, cuadrado para celular. La barra es oscura en modo oscuro y blanca en modo claro |
| Pie de página | Página **Menú y pie de página**, sección «Pie de página» | Horizontal y claro en los dos modos: el pie siempre es oscuro |
| Página no encontrada | Página **Página no encontrada (404)**, sección «Logo» | Horizontal |

Conviene usar archivos con fondo transparente. Los cambios se hacen por separado en español y en inglés. En un CMS anterior a estos campos, los logos de la portada y de la página 404 para el modo oscuro pueden aparecer con el nombre **Imagen**.

La **Biblioteca de medios** (2) muestra todo lo subido y permite buscar y reemplazar archivos.

![Biblioteca de medios.](../img/09-biblioteca-medios.png){5.6}

El sitio optimiza las imágenes al publicar (las convierte a WebP y las reduce a un máximo de 1920 px de ancho), de modo que no hace falta preparar versiones pequeñas.

## Ver el historial de cambios y restaurar una versión

El panel guarda una versión cada vez que alguien guarda, publica o despublica un contenido. Aparecen en el recuadro **Historial** de la derecha (1), con fecha y hora.

![Historial del contenido.](../img/07-historial-panel.png){5.6}

1. Pulsar una versión del recuadro **Historial**.
2. El panel muestra, campo por campo, qué cambió respecto al contenido actual. Si no hay diferencias, indica «Esta versión es igual al contenido actual».

![Comparación de una versión con el contenido actual.](../img/07b-historial-comparar.png){5.6}

3. Para volver a esa versión se pulsa **Restaurar**. La restauración **nunca publica**: deja el contenido como borrador para revisarlo y publicarlo después.
4. Si la versión tiene campos que ya no existen o imágenes borradas, el panel restaura todo lo demás y avisa de lo omitido.

Al borrar un contenido se conserva su última versión en el historial.

# Funcionalidades por rol

## Rol: Redactor

### Identificación del rol

Recuadro **Perfil** con la etiqueta **Redactor**. Trabaja con borradores: crea y edita, pero otra persona publica.

### Menú y pantallas disponibles

**Inicio**, **Contenido** y **Biblioteca de medios**. No ve **Publicar sitio** ni **Configuraciones**. En cada contenido ve **Guardar** pero no **Publicar**.

### Procedimientos del rol

#### Corregir un texto de una página

1. Abrir **Contenido** y elegir **Página**.
2. Pulsar la página por su nombre (por ejemplo, «Nosotros»; la lista de páginas está abajo).

![Lista de páginas.](../img/13-lista-paginas.png){5.6}

3. Abrir la sección que contiene el texto (por ejemplo, «Valores corporativos»). Cada texto se identifica por lo que cambia, como «Título «Pasión por la excelencia»» o «Enlace «Únete al equipo»». Cuando la sección tiene tarjetas, sus textos e imágenes están agrupados en **Tarjeta 1**, **Tarjeta 2**, etc.; lo que se repite en todas las tarjetas (por ejemplo, el enlace «Ver más») está en **Compartido por todas las tarjetas**. Los nombres de la página, de la sección y de cada texto no se editan.

![Editar una página: secciones y textos con nombre descriptivo.](../img/14-editar-pagina.png){5.6}

4. Abrir el texto, cambiar el **valor** y pulsar **Guardar**.
5. Repetir en inglés con el selector de idioma.
6. Avisar a un Publicador para que publique los cambios.

Tabla: Páginas del sitio.

| Nombre de la página | Qué contiene |
|---|---|
| Inicio | Presentación, servicios, tecnologías, proyectos (títulos, filtros y ventana de detalle; los proyectos son un contenido aparte), contacto |
| Servicios para ciudades, Servicios para industria | Encabezados de esas páginas (los servicios son un contenido aparte) |
| Nosotros | Quiénes somos, propósito, valores y encabezado del equipo |
| Contacto | Datos de contacto y mapa |
| Blog (listado), Trabaja con nosotros | Encabezados de esas páginas |
| Políticas de privacidad, Representación y distribución | Textos legales y de representaciones |
| Página no encontrada (404) | Página de error |
| Menú y pie de página (en todas las páginas) | Menú, pie de página y plantilla de artículo |
| Mensajes y avisos del sitio | Mensajes del sitio (formulario, avisos, cookies) |

Cada página tiene una sección «Buscadores y redes sociales» con el título y la descripción que ven los buscadores y las redes sociales.

#### Crear un artículo del blog

1. En **Contenido**, elegir **Artículo del blog** y pulsar **Crear nueva entrada**.
2. Llenar `titulo`, `slug` (la dirección corta, por ejemplo `datos-abiertos-2026`; no se puede repetir), `fecha`, `resumen` (hasta 300 caracteres) y la `portada`.
3. En `cuerpo` se agregan bloques: **Texto** (título y párrafos), **Imagen** (con texto alternativo y pie) y **Destacado** (una introducción o una conclusión resaltada). Se pueden reordenar arrastrándolos.
4. Opcional: elegir `relacionados` y escribir `tituloTarjeta` (título corto para la tarjeta del listado).
5. Guardar, y crear la versión en inglés con el selector de idioma.

#### Agregar un integrante del equipo, una pregunta frecuente o una vacante

1. Elegir el tipo (**Integrante del equipo**, **Pregunta frecuente** o **Vacante**) y pulsar **Crear nueva entrada**.
2. Llenar los campos obligatorios. En el integrante, `linkedin` es opcional: si se deja vacío, el sitio no muestra el ícono. El campo `orden` define la posición (menor número, primero).
   En la vacante, `imagen` es la foto de su tarjeta en Trabaja con nosotros; si se deja vacía, el sitio usa la imagen de siempre.
3. Guardar y repetir en inglés.

### Restricciones y buenas prácticas del rol

- No intenta publicar: el botón no está disponible para este rol.
- Revisar la ortografía y los límites de caracteres antes de guardar.
- Completar siempre los dos idiomas; un contenido solo en español dejará un hueco en la versión en inglés.
- Usar texto alternativo claro en cada imagen.

## Rol: Publicador

### Identificación del rol

Recuadro **Perfil** con la etiqueta **Publicador**.

### Menú y pantallas disponibles

Todo lo del Redactor, más los botones **Publicar** y **Despublicar** de cada contenido, el borrado de contenido y el módulo **Publicar sitio**.

### Procedimientos del rol

#### Publicar un contenido

1. Abrir el contenido y revisar los cambios en la pestaña **Borrador**.
2. Pulsar **Publicar**. El estado cambia a **Publicado**.
3. Repetir en el otro idioma. Un contenido publicado en un solo idioma se verá solo en esa versión del sitio.

Para retirarlo de la web, se pulsa **Despublicar**. Los cambios aún no se ven en la web: falta publicar el sitio.

#### Publicar el sitio

1. Verificar que todos los cambios estén publicados en español y en inglés.
2. Pulsar **Publicar sitio** (cohete) (3). Se abre la pantalla de publicación.

![Pantalla Publicar sitio.](../img/08-publicar-sitio.png){5.6}

3. Leer los avisos. Si hay contenido publicado en un solo idioma, aparece una advertencia amarilla con su nombre y el idioma que falta.
4. Pulsar el botón **Publicar sitio** (1). El botón muestra el avance: «Guardando una copia del contenido…» y luego «Construyendo el sitio nuevo…». Tarda unos segundos.
5. Al terminar, el recuadro de resultado indica quién publicó, cuándo y cómo salió. Si falla, explica el motivo y **el sitio anterior sigue en línea**.

Si dos personas pulsan el botón a la vez, la segunda publicación espera a la primera y se hace una sola vez después.

#### Renovar la caché de los visitantes

Si alguien sigue viendo una versión vieja del sitio, se marca la casilla **Renovar la caché de los visitantes** en la pantalla **Publicar sitio**. Se aplica al instante, sin publicar. Mientras esté marcada, el navegador de cada visitante borra lo que tenía guardado del sitio la próxima vez que lo consulte, como máximo una vez por semana. Debajo de la casilla se indica quién la activó y cuándo.

No sirve si la red de esa persona todavía apunta al servidor anterior, ni mientras su navegador use la copia guardada sin consultar al sitio; en ese caso debe recargar la página. Cuando ya no haga falta, se desmarca.

#### Revisar con la vista previa

La vista previa muestra el sitio con los borradores, sin cambiar la web pública.

1. En **Publicar sitio**, pulsar **Actualizar vista previa** y esperar unos segundos.
2. Pulsar **Abrir la vista previa**. Se pide el mismo acceso con doble factor.
3. Revisar las páginas en español e inglés y, si todo está bien, publicar los contenidos y después el sitio.

#### Restaurar una versión anterior

Se sigue el procedimiento de la sección 8.4. Después de restaurar, se revisa y se publica el contenido, y se vuelve a publicar el sitio.

### Restricciones y buenas prácticas del rol

- Publicar el sitio solo cuando la vista previa esté revisada.
- No publicar el sitio varias veces seguidas sin necesidad: cada publicación construye el sitio completo.
- Si una publicación falla, no se repite de inmediato: se lee el motivo y, si no es claro, se avisa al Administrador técnico.

## Rol: Administrador técnico

### Identificación del rol

Recuadro **Perfil** con la etiqueta **Super Admin**.

### Menú y pantallas disponibles

Todos los menús, incluido **Configuraciones** (engranaje) con **Roles**, **Usuarios**, **Tokens de API** y **Admin Tokens**.

### Procedimientos del rol

#### Invitar a una persona

1. Abrir **Personas** en el menú.
2. En **Invitar a alguien**, escribir nombre y correo, y elegir el rol: **Redactor**, **Publicador** o **Administrador**.
3. Pulsar **Enviar invitación**. La persona recibe un correo con un enlace para poner su propia contraseña.

![Personas: invitaciones, roles y accesos.](../img/10-personas.png){5.6}

#### Cambiar el rol, reenviar el enlace o quitar a alguien

En la lista de **Personas**, cada fila tiene el rol y dos botones. Los cambios hacen efecto enseguida.

- **Rol:** se elige otro en la columna **Rol**.
- **Enviar enlace:** manda de nuevo el correo para poner la contraseña.
- **Quitar:** la persona deja de poder entrar. Lo que hizo en el panel y su historial se conservan. Si perdió el teléfono, se quita y se vuelve a invitar.

Nadie puede quitarse ni cambiarse el rol a sí mismo. Conviene que haya al menos dos personas con rol Administrador. La pantalla **Configuraciones › Usuarios** de Strapi muestra las cuentas, pero no permite crearlas ni cambiarlas.

#### Revisar los roles

En **Configuraciones › Roles** se listan los roles y su número de usuarios (1). Los roles **Redactor** y **Publicador** se crean automáticamente y no deben borrarse.

![Roles del panel.](../img/11-roles.png){5.6}

#### Crear el token de lectura del sitio

El proceso de construcción del sitio lee el contenido con un token que solo puede leer el contenido del sitio.

1. En **Configuraciones › Tokens de API**, pulsar **Crear nuevo token de API**.
2. Nombre `build`, duración **Ilimitada** y tipo **Personalizado**.
3. Marcar solamente **Sitio › find**.
4. Guardar y copiar el token una sola vez en el gestor de secretos del proyecto (variable `CMS_TOKEN_BUILD`). No se comparte por correo ni chat.

![Tokens de API.](../img/12-tokens.png){5.6}

### Restricciones y buenas prácticas del rol

- Usar este rol solo para tareas de administración; el contenido se edita con una cuenta de Publicador.
- Dar a cada persona el rol mínimo que necesita y quitar a quien deje la empresa.
- No crear tokens de acceso completo salvo para la carga inicial de contenido, y borrarlos después.
- El constructor de tipos de contenido está bloqueado en producción: los cambios de estructura se hacen por código.

# Mensajes del sistema y errores frecuentes

Tabla: Mensajes del sistema y acciones recomendadas.

| Mensaje o situación | Causa | Qué hacer |
|---|---|---|
| «Authentication failed» o el código no se acepta | Código vencido, reloj del teléfono desfasado o usuario bloqueado | Esperar el siguiente código y, si persiste 10 minutos, pedir ayuda a un Administrador |
| «Too many requests» | Demasiados intentos de ingreso | Esperar unos minutos y volver a intentarlo |
| «Contraseña inválida» aunque la contraseña es la correcta, sobre todo justo después de cambiarla | Tres intentos fallidos seguidos bloquean la cuenta 10 minutos, y durante el bloqueo el mensaje es el mismo | Esperar 10 minutos sin volver a intentar (cada intento nuevo renueva el bloqueo) y entrar una sola vez con la contraseña nueva |
| «Sin acceso al CMS» | La cuenta no tiene rol o fue desactivada | Pedir a un Administrador que revise la pantalla **Personas** |
| Campo con borde rojo al guardar | Falta un campo obligatorio o se superó el límite de caracteres | Completar o acortar el texto |
| «The slug is already used» o similar | La dirección corta ya existe | Cambiar `slug` o `clave` |
| Aviso amarillo «Contenido publicado en un solo idioma» | Falta publicar la traducción | Publicar el contenido en el otro idioma |
| «La publicación del sitio no está configurada» | El panel no encuentra el servicio de respaldos | Avisar al Administrador técnico |
| «El respaldo falló, el sitio no se publicó» | No se pudo copiar la base de datos | Avisar al Administrador técnico; el sitio sigue en línea |
| «No se pudo leer el contenido de Strapi» o «llegó incompleto» | El contenido publicado está vacío o no responde | Revisar que haya contenido publicado en ambos idiomas y reintentar |
| «El respaldo está guardado, pero no se pudo construir el sitio» | El sitio no se pudo construir con el contenido actual | Avisar al Administrador técnico |
| «Enlace no permitido» en el build | Un enlace del contenido usa un formato inseguro | Usar direcciones `https://`, `mailto:`, `tel:` o rutas del sitio |

# Preguntas frecuentes

Tabla: Preguntas frecuentes.

| Pregunta | Respuesta |
|---|---|
| Guardé y no veo el cambio en la web | Guardar crea un borrador. Hay que **Publicar** el contenido y después **Publicar sitio**. |
| ¿Cuánto tarda un cambio en verse? | Unos segundos después de pulsar **Publicar sitio**. Si no lo ves, recarga la página sin caché (Ctrl+Shift+R). |
| ¿Puedo deshacer un cambio? | Sí: en **Historial** se elige la versión y se pulsa **Restaurar**; después se publica. |
| ¿Qué pasa si publico algo mal? | Se restaura la versión anterior desde el historial y se vuelve a publicar el sitio. |
| ¿Dónde se cambia el teléfono o el correo del pie de página? | En la página `global`, sección `global-pie`. |
| ¿Cómo cambio el orden de los servicios, proyectos o integrantes? | Con el campo `orden`: el número menor aparece primero. |
| ¿Puedo subir un video? | Sí, en la biblioteca de medios (hasta 100 MB por archivo). |
| ¿Se puede ver el sitio con los borradores antes de publicar? | Sí, con **Actualizar vista previa** (Publicador). |

# Soporte técnico

Tabla: Canales de soporte.

| Canal | Cuándo usarlo |
|---|---|
| Administrador técnico de Geotrends | Accesos, roles, publicación que falla y cualquier error del panel |
| Anexo B de este manual | Formato para reportar una incidencia con la información necesaria |

# Referencias

Tabla: Referencias bibliográficas y documentales.

| Documento | Uso |
|---|---|
| Manual de instalación. Página web Geotrends | Instalación, respaldo y restauración |
| Documentación técnica. Página web Geotrends | Arquitectura, datos, seguridad y operación |
| Documentación de Strapi (docs.strapi.io) | Funciones generales del panel |
| Documentación de Authelia (www.authelia.com) | Acceso con doble factor |

# Glosario

Tabla: Términos y siglas utilizados en el documento.

| Término | Significado |
|---|---|
| Panel | Aplicación web donde se edita el contenido (Strapi) |
| Borrador | Versión guardada que todavía no se ve en la web |
| Publicado | Contenido listo para entrar en la web en el próximo **Publicar sitio** |
| Doble factor (2FA, TOTP) | Ingreso con contraseña más un código de seis dígitos que cambia cada 30 segundos |
| Slug | Dirección corta de un artículo o proyecto, sin espacios ni tildes |
| Vista previa | Copia del sitio que incluye los borradores |
| Token | Clave que usa un programa, no una persona, para leer el contenido |
| Texto alternativo | Descripción de una imagen para lectores de pantalla y buscadores |

# Anexo A. Matriz detallada de permisos por rol

Tabla: Matriz detallada de permisos.

| Acción | Redactor | Publicador | Administrador |
|---|---|---|---|
| Leer contenido | Sí | Sí | Sí |
| Crear contenido | Sí | Sí | Sí |
| Editar contenido | Sí | Sí | Sí |
| Publicar y despublicar | No | Sí | Sí |
| Borrar contenido | No | Sí | Sí |
| Subir y reemplazar archivos | Sí | Sí | Sí |
| Ver historial y comparar | Sí | Sí | Sí |
| Restaurar una versión | Sí | Sí | Sí |
| Botón Publicar sitio | No | Sí | Sí |
| Actualizar vista previa | No | Sí | Sí |
| Crear y editar usuarios y roles | No | No | Sí |
| Crear tokens de API | No | No | Sí |
| Cambiar la estructura de los contenidos | No | No | No (solo por código) |

# Anexo B. Formato de reporte de incidencias

Tabla: Formato de reporte de incidencias.

| Campo | A completar |
|---|---|
| Fecha y hora | |
| Nombre y rol de quien reporta | |
| Módulo y contenido afectado | |
| Idioma (español o inglés) | |
| Qué se intentaba hacer | |
| Mensaje que apareció (texto exacto o captura) | |
| Pasos para repetirlo | |
