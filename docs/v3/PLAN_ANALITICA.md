# Geotrends v3 · Plan de la analítica del sitio

**Objetivo:** ver en el CMS desde qué países y ciudades visitan el sitio, qué páginas se ven más y qué botones e imágenes reciben más clics.

**Estado:** aprobado el 2026-12-22. motor, eventos y pantalla terminados y probados en local. Para activarla en producción faltan medir el servidor (M1) y la política de privacidad (E5).

## 1. Decisiones

### Cerradas (2026-12-22)

| # | Decisión | Resultado |
|---|---|---|
| 1 | Motor | **Umami**, autoalojado en el mismo servidor. Los datos quedan en nuestro Postgres |
| 2 | Dónde se consulta | En una pantalla «Analítica» dentro del CMS. El panel de Umami no se publica en internet |
| 3 | Quién la ve | Todas las personas con acceso al CMS |
| 4 | A quién se mide | Solo a quien acepta el aviso de cookies. Quien rechaza, o aún no decide, no se mide |

Alternativas descartadas:
- **Consultar Google Analytics desde el CMS:** es más rápido, pero los datos siguen en Google.
- **Desarrollo propio completo:** obliga a mantener la detección de bots, las sesiones y la geolocalización.
- **Plausible, PostHog y Matomo:** necesitan otra base de datos (ClickHouse o MySQL/MariaDB) en un servidor de 4 GB.

### Abiertas

Se aplica la recomendación si nadie dice lo contrario.

| # | Decisión | Recomendación | Bloquea |
|---|---|---|---|
| 5 | ¿Cuánto tiempo se guardan los datos? | 24 meses: permite comparar un año con el anterior | M5 |
| 6 | ¿Hasta cuándo sigue Google Analytics (GA4)? | Dos meses en paralelo para comparar, y luego decidir si se retira | Cierre |
| 7 | ¿Quién valida la política de privacidad? | Quien lleve los temas legales en Geotrends (Ley 1581 de 2012) | E5 |

## 2. Cómo funciona

```mermaid
flowchart LR
  V[Visitante que aceptó cookies] -->|geotrends.co/m/| T[Traefik]
  T -->|solo el script y el envío de eventos| U[Umami]
  U --> P[(Postgres · base umami)]
  E[Persona del equipo] -->|Authelia| S[CMS · pantalla Analítica]
  S -->|red interna| U
```

- **Recepción de datos:** es la única parte pública. Usa el dominio del sitio, así que no requiere otro DNS, otro certificado ni abrir la CSP a otro dominio.
- **Consulta:** el navegador le pide los datos al CMS, y el CMS a Umami por la red interna. La credencial de Umami nunca llega al navegador.
- **Base separada:** Umami usa su propia base y su propio usuario en el Postgres actual. No puede leer el contenido del CMS, y sus datos no agrandan el respaldo que corre en cada publicación.
- **Si Umami falla,** el sitio y el CMS siguen funcionando: la pantalla muestra un aviso y se pierden las visitas de ese rato.

## 3. Qué se mide

| Dato | Detalle |
|---|---|
| Visitas y visitantes | Por periodo, comparados con el periodo anterior |
| Países y ciudades | Deducidos de la IP. El país es bastante confiable; la ciudad es aproximada, sobre todo con datos móviles |
| Páginas más vistas | En español y en inglés |
| Procedencia | Google, redes sociales, otros sitios o entrada directa |
| Clics | Botones, enlaces e imágenes, con nombres legibles |

Cada clic registra el elemento, la sección y la página, por ejemplo: «Contactar · Encabezado · Inicio». Los eventos principales son:

- Contacto: WhatsApp, llamada, correo y formulario enviado (nunca lo que la persona escribió).
- Proyectos, servicios y artículos abiertos.
- Vacantes abiertas.
- Clics en imágenes y videos.

Las cifras no incluyen a quien rechaza las cookies. Sirven para comparar y ver tendencias, no como conteo exacto de visitantes.

## 4. Tareas

Cada rama sale de `v3/main` y vuelve por PR con el CI en verde. **Quién:** `C` = Claude, `G` = Geotrends, `S` = responsable del servidor.

### Rama `v3/analitica-motor`

- [ ] **M1 · Medir el servidor** (S, con guía de C). Memoria, CPU y disco libres, en reposo y durante un despliegue y una publicación.
  - *Hecho cuando:* hay cifras y se decide si Umami cabe o hace falta una instancia mayor. **Sin esto no se despliega.**
- [x] **M2 · Umami en el entorno local** (C). Contenedor con versión fija y límite de memoria, base y usuario propios.
  - Medir su consumo real.
  - Comprobar qué datos de ciudad y de eventos entrega su API en esa versión.
  - *Hecho cuando:* registra una visita de prueba y no puede leer la base del CMS.
  - *Resultado:* Umami 3.5.1. Su API entrega país, ciudad, páginas, procedencia y clics con su sección. En las pruebas usó entre 130 y 290 MB, con picos de 365 MB; el límite quedó en 512 MB. Sin «calentarlo» al arrancar, las primeras visitas simultáneas lo llevaban a 1,1 GB: su revisión de salud lo evita. La imagen ocupa 1,3 GB de disco.
- [x] **M3 · Ruta pública `/m/`** (C). Traefik deja pasar solo el script y el envío de eventos, con límite de peticiones.
  - *Hecho cuando:* una prueba confirma que el login y el resto de la API de Umami no responden desde fuera.
- [x] **M4 · IP real del visitante** (C). Umami debe recibir la IP del visitante y no la de Traefik; si no, los países salen mal. Revisarlo de nuevo si algún día se pone un CDN delante del sitio.
- [x] **M5 · Respaldo y retención** (C). Copia diaria de la base de analítica en S3 y borrado de los datos vencidos.
  - *Hecho cuando:* se restaura una copia de prueba.
  - *Resultado:* las visitas se conservan 24 meses en la base (`ANALITICA_MESES`). Cada copia diaria las trae completas, y las copias duran 30 días en S3. Un dato borrado desaparece del todo a los 25 meses.

### Rama `v3/analitica-eventos`

- [x] **E1 · Carga con consentimiento** (C). El script se carga desde el aviso de cookies, solo al aceptar, igual que GA4 hoy.
- [x] **E2 · Clics con nombre** (C). Un único script para todo el sitio. El nombre sale del contenido, así que los elementos nuevos del CMS se miden sin tocar código.
- [x] **E3 · Solo producción** (C). La vista previa y el entorno local no cuentan.
- [x] **E4 · Cambiar de opinión** (C). Hoy el aviso no vuelve a salir después de elegir. Añadir en el pie un enlace «Preferencias de cookies».
- [ ] **E5 · Política de privacidad y texto del aviso** (C redacta, G valida). El texto del aviso y la política siguen como estaban. Guía: [POLITICA_PRIVACIDAD.md](POLITICA_PRIVACIDAD.md). La casilla de autorización del formulario de contacto ya está hecha (`v3/autorizacion-contacto`); falta que G valide su texto. Explicar qué se mide, para qué y por cuánto tiempo, en los dos idiomas.
- [x] **E6 · Pruebas** (C). Sin aceptar no sale ninguna petición; al aceptar se registran la visita y los clics. Los umbrales de Lighthouse se mantienen.

### Rama `v3/analitica-cms`

- [x] **P1 · Rutas del CMS** (C). Piden los datos a Umami, exigen sesión y guardan la respuesta unos minutos para no cargar el servidor.
- [x] **P2 · Pantalla «Analítica»** (C). Selector de periodo (7 días, 30 días, 12 meses) y los datos de la sección 3, con la marca y en modo claro y oscuro.
- [x] **P3 · Estados** (C). Mensajes claros cuando aún no hay datos o Umami no responde.
- [x] **P4 · Pruebas y manual** (C). Pruebas de acceso con cada rol y [guía de uso](ANALITICA.md).

### Despliegue

- [ ] **D1 · Variables nuevas** (G/S). Claves de Umami cargadas en Dokploy. En el repositorio solo van ejemplos sin valor real.
- [ ] **D2 · Política publicada antes de medir** (G).
- [ ] **D3 · Activación y comparación con GA4** (C+G). Revisar las cifras a la semana y a los dos meses.

## 5. Riesgos

| Riesgo | Qué se hace |
|---|---|
| El servidor se queda sin memoria | M1 antes de desplegar, límite de memoria en el contenedor y, si no alcanza, instancia mayor |
| Envío de visitas falsas a la ruta pública | Límite de peticiones y filtro de bots de Umami |
| Los bloqueadores de anuncios impiden medir | Se acepta: son datos de tendencia |
| Se filtran datos personales en los eventos | Solo se registran nombres de elementos, nunca datos de formularios |

## 6. Fuera de la primera versión

Mapas de calor, grabación de sesiones, embudos, alertas y reportes por correo.
