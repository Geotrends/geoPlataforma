# Claridad del CMS para quien llega nuevo

Correcciones a partir de la revisión del 29 de diciembre de 2026.

## Corregido

| Problema | Qué cambia |
|---|---|
| «Publicar» parece cambiar la web | Cada entrada tiene el panel «En el sitio web», y «Publicar sitio» lista lo publicado, retirado o borrado después de construir el sitio en línea |
| Dos vistas previas | Se oculta la de cada entrada («Set up preview»); queda la de «Publicar sitio», con los pasos numerados |
| Campos con nombre interno | Nombre claro y una línea de ayuda que dice dónde sale cada campo |
| Imágenes de Proyecto | Cada una dice dónde aparece |
| Listados sin título o con claves | Proyectos muestra título y cliente; Páginas, solo el nombre |
| Bloques iguales al cerrarlos | Muestran su texto |
| Inglés, jerga y errores de escritura | Traducciones propias (`cms/src/admin/traducciones.ts`); idiomas «Español» e «Inglés» |
| Menú solo con iconos | Nombre debajo de cada icono |
| Nombres de rol distintos | «Super Admin» pasa a llamarse «Administrador», como en «Personas» |
| Dos sitios para gestionar personas | Con el acceso único se oculta «Usuarios» de Configuraciones |
| Códigos del teléfono sin explicar | Se explica en «Mi acceso» y al invitar |
| Caché con nombre técnico | «Forzar que los visitantes vean la versión nueva», con la indicación de que normalmente no hace falta |
| Una página contada con varios nombres | La medición y la pantalla «Analítica» juntan `/`, `/index` y `.html` |
| Porcentajes anunciados sin datos | La frase solo sale si hay con qué comparar |

## Sin corregir

| Punto | Motivo |
|---|---|
| Etiqueta «Publicado» con la pestaña «Borrador», «Volver», aviso al salir de un proyecto vacío, filas repetidas en Inicio, «(default)» | Comportamiento interno de Strapi |
| «Entrada» como registro completo | Solo se cambió «Agregar una entrada» por «Agregar un elemento» |
| Fechas de Vacante como texto libre | Cambiar el tipo exige migrar lo ya cargado; se añadió el formato de ejemplo |
| Nombres de archivos, carpeta «API Uploads», tokens sin descripción | Son datos, se editan en el panel |
| Remitente «Strapi» en Email | El CMS no envía correos: las invitaciones las manda Authelia |
| Página «Proyectos» que ya no existe en el sitio | Sus textos se siguen leyendo si no están en «Inicio»; no conviene borrarla sin revisarlo |
| Nombres poco claros en «Lo más pulsado» | Salen del texto del botón del sitio |
| Falta de qué contenido está en un solo idioma | Ya se avisaba en «Publicar sitio» cuando ocurre |

## Al desplegar

Se reconstruyen `cms`, `respaldos` y `web`. No hay variables nuevas ni migraciones: etiquetas, roles e idiomas se ajustan solos al arrancar. Los cambios hechos a mano en «Configurar la vista» de estos tipos se reemplazan.
