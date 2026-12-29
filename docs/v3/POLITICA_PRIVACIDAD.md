# Geotrends v3 · Qué revisar en la política de privacidad

Lista para quien valide la política antes de activar la analítica. Es una guía de trabajo, **no un concepto legal**: las normas citadas deben confirmarse con un abogado.

## 1. Lo más urgente

1. **Validar el texto de la casilla del formulario de contacto.** Desde `v3/autorizacion-contacto` es obligatoria, empieza sin marcar y enlaza a la política. Dice: «Autorizo a Geotrends a tratar mis datos personales para responder mi consulta, según su política de privacidad». El correo que llega a Geotrends incluye el texto aceptado. Se edita en el CMS, en Contacto. En Colombia la autorización debe ser previa, expresa e informada (Ley 1581 de 2012).
2. **La política actual es genérica.** No identifica a la empresa como responsable, no explica los derechos del titular ni cómo ejercerlos, y no tiene fecha de vigencia.
3. **La política no nombra a los terceros** que ya reciben datos (sección 2).

## 2. Qué datos trata el sitio

| Dato | Para qué | Quién lo recibe | Desde cuándo |
|---|---|---|---|
| Nombre, correo, teléfono y mensaje del formulario | Responder la consulta | Web3Forms, que lo envía al correo de Geotrends | Hoy |
| Hojas de vida enviadas por correo | Selección de personal | Correo de Geotrends | Hoy |
| Navegación, con cookies y si la persona acepta | Estadísticas | Google Analytics | Hoy |
| Visitas a páginas con videos o mapas incrustados | Mostrar el contenido | YouTube y Google Maps | Hoy |
| Páginas vistas, clics, país y ciudad aproximada, tipo de dispositivo y sitio de procedencia, si la persona acepta | Mejorar el sitio | Solo Geotrends (Umami, en su servidor de AWS) | Con la v3 |

En la analítica nueva, la IP llega al servidor y se usa para calcular la ubicación y distinguir visitantes. No usa cookies y no registra lo que se escribe en los formularios.

## 3. Qué debe decir la política

Contenido mínimo según el artículo 13 del Decreto 1377 de 2013 (hoy en el Decreto 1074 de 2015):

- [ ] Razón social, domicilio, dirección, correo y teléfono del responsable. Conviene añadir el NIT.
- [ ] Qué se hace con los datos y con qué finalidad, una por una.
- [ ] Derechos del titular: conocer, actualizar, rectificar, suprimir, revocar la autorización y quejarse ante la SIC.
- [ ] Área o persona que atiende las solicitudes.
- [ ] Procedimiento para ejercer los derechos. Plazos de la Ley 1581: 10 días hábiles para consultas y 15 para reclamos.
- [ ] Fecha de entrada en vigencia y tiempo de conservación.

Además, por la analítica:

- [ ] Qué se mide, con qué herramientas y por cuánto tiempo (propuesta: 24 meses).
- [ ] Que rechazar no impide usar el sitio, y cómo cambiar de opinión.
- [ ] Una sección de cookies al día: nombre, finalidad y duración de cada una.
- [ ] La misma información en español y en inglés.

## 4. Preguntas para el abogado

1. ¿Es suficiente el texto de la casilla del formulario? ¿Basta como prueba el correo recibido, con su fecha y el texto aceptado, y cuánto tiempo hay que guardarlo?
2. ¿El aviso actual (Aceptar / Rechazar) basta para la analítica, o hay que separar finalidades?
3. Los datos se guardan en AWS, en Estados Unidos, y pasan por Google y Web3Forms. ¿Es transferencia o transmisión internacional? ¿Qué contratos o autorizaciones hacen falta?
4. ¿Geotrends debe registrar sus bases en el Registro Nacional de Bases de Datos de la SIC? Depende de los activos de la empresa.
5. ¿24 meses es un plazo razonable para la analítica? ¿Y cuánto se guardan contactos y hojas de vida?
6. Si nos visitan o contratan desde Europa, ¿aplica también el RGPD?
7. ¿Cómo se avisa el cambio de política a quienes ya dejaron sus datos?

## 5. Preguntas para Geotrends

1. ¿Quién será el responsable de atender solicitudes, y con qué correo? Por ejemplo, uno dedicado como `datos@…`.
2. ¿Se envían correos comerciales a los contactos? Si no, hay que quitar esa frase de la política; si sí, requiere su propia autorización.
3. ¿Quién tiene acceso a la cuenta de Google Analytics y a la de Web3Forms?
4. ¿Se conserva Google Analytics después de los dos meses de comparación? Si se retira, la política se simplifica.

## 6. Orden

1. Validar y publicar la política, junto con el texto de la casilla del formulario.
2. Actualizar el texto del aviso de cookies.
3. Solo entonces, activar la analítica nueva.

## Referencias

- [Decreto 1377 de 2013](https://www.suin-juriscol.gov.co/viewDocument.asp?id=1276081) (SUIN-Juriscol) y [notas de compilación](https://www.cancilleria.gov.co/normograma/compilacion/docs/decreto_1377_2013.htm)
- [Política de tratamiento de datos de la SIC](https://sedeelectronica.sic.gov.co/politica-de-tratamiento-de-datos-personales), útil como modelo de estructura
