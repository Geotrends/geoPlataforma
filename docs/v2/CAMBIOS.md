# Geotrends v2 · Registro de cambios por tipo

Todo lo que reemplazará a `main` vive en ramas con prefijo `v2/`. Cada tipo de cambio tiene su rama y entra por PR a `v2/main`.

```
git branch --list 'v2/*'          # ramas de la versión nueva
git tag --list 'v2.*'             # hitos
git log --oneline main..v2/main   # todo lo que difiere de producción
```

## Convención

| Rama | Tipo de cambio | Scopes de commit |
|---|---|---|
| `v2/main` | Integración; reemplazará a `main` | — |
| `v2/optimizacion` | Rendimiento, accesibilidad, seguridad, build, CI y pruebas | `perf`, `feat(a11y)`, `fix(seguridad)`, `build`, `ci`, `test` |
| `v2/brandbook` | Identidad visual, tema claro/oscuro, estructura de páginas | `feat(brand)`, `style(brand)`, `refactor(html)`, `feat(ui)` |
| `v2/docker` | Contenedores y entorno local | `build(docker)` |
| `v2/cms-strapi` | CMS con Strapi | `feat(cms)` |
| `v2/despliegue` | AWS, Dokploy, S3 y respaldos | `feat(infra)`, `ci(deploy)` |
| `v2/db` | Base de datos (solo si hace falta) | `feat(db)` |

Reglas: las ramas nuevas parten del `v2/main` actualizado; commits en formato Conventional Commits; un tag `v2.0.0-alpha.N` por hito.

## Estado

| Tipo | Rama | Estado | Tag |
|---|---|---|---|
| Optimización | `v2/optimizacion` | Hecho, integrado en `v2/main` | `v2.0.0-alpha.1` |
| Brandbook | `v2/brandbook` | Hecho, integrado en `v2/main` | `v2.0.0-alpha.2` |
| Docker | `v2/docker` | Hecho, integrado en `v2/main` | `v2.0.0-alpha.3` |
| CMS Strapi | `v2/cms-strapi` | Pendiente (2.º) | — |
| Despliegue | `v2/despliegue` | Pendiente (3.º) | — |
| Base de datos | `v2/db` | Solo si hace falta | — |

---

## Optimización · `v2/optimizacion`

- **Accesibilidad:** skip link, `<main>`, foco visible, menús/filtros/cards/diálogos accesibles, errores por campo en contacto, foco en el aviso de cookies, contraste de badges, `prefers-reduced-motion` global, botón pausar/reproducir en vídeos.
- **Rendimiento:** imágenes a WebP con `loading=lazy` y dimensiones, vídeos recodificados con póster WebP y carga diferida, Inter autoalojada (sin Google Fonts), `transition: all` sustituido, footer sin imagen externa, 15+ archivos sin uso eliminados.
- **Seguridad y servidor:** sin stack traces, cabeceras básicas, scripts inline movidos a archivos (CSP), `server.js` solo local, se retiran `vercel.json`, `/api/contacto`, nodemailer y dotenv, `npm audit fix`.
- **Contenido y UX:** proyectos unificados en una página con búsqueda funcional, páginas 404 ES/EN, footer en proyectos, navbar simplificado.
- **Build y CI:** esbuild (CSS empaquetado y minificado, JS minificado, assets con hash), `SITE_DIR` para servir `dist/`, ESLint + Prettier, pruebas de humo con Playwright, workflow de PR (lint, build, tests, Lighthouse), despliegue con caché `immutable`.
- **Docs:** `docs/AWS_DEPLOY.md` y `docs/DOCUMENTACION.md`.

## Brandbook · `v2/brandbook`

- **Marca:** paleta oficial (Verde Bosque, Gris Profundo, Blanco Natural + acentos solo como detalle), Inter en todo el sitio, logos e isotipo oficiales (`scripts/brand-assets.mjs`), favicon verde, navbar móvil con isotipo.
- **Temas:** oscuro por defecto y tema claro real (`brand.css`, `brand-accents.css`, `brand-light.css`), alternable y persistente.
- **Estructura:** Servicios solo Ciudades/Industria con todos los servicios en una vista; se quita "Reconocimientos y clientes" de Nosotros; FAQ colapsada.
- **Inicio:** carrusel de proyectos ordenado (industria, ciudades, software) con portadas uniformes, sección "Únete al equipo" rediseñada, sección StartUp más llamativa, footer compacto, navbar con la misma separación superior que el resto.
- **Nosotros:** tres bandas homogéneas, tabs sticky, equipo en detalle 3 por fila, progreso de lectura, parallax y revelado (todo respeta `prefers-reduced-motion`).
- **Blog:** artículos siguen el tema claro/oscuro.

### Pendientes conocidos del brandbook
- CSS heredado (~18.8 mil líneas) no invertido a mobile-first; solo las capas nuevas lo son.
- Contraste por revisar: descripción de tarjetas de proyecto (oscuro), subtítulo en Trabaja con nosotros (claro), chips de etiquetas en proyectos.
- No existe versión del logo sin tagline.
- Lighthouse no se ha vuelto a ejecutar tras el rediseño.

## Docker · `v2/docker`

- **Sitio en nginx:** imagen multi-etapa sin root, rutas limpias, 404 por idioma, caché y cabeceras de seguridad.
- **Entorno local:** Postgres y S3 (SeaweedFS) con `docker compose`.
- **CI:** construye la imagen y corre contra ella las pruebas y Lighthouse.
- **`/version.json`:** commit y fecha de lo publicado.
- **Corrección:** teléfono y WhatsApp del footer en 12 páginas.

Guía: [DOCKER.md](DOCKER.md).

## Caché y video en iPhone · `v2/cache-y-video-ios`

- **Renovar la caché de los visitantes:** casilla en la pantalla «Publicar sitio». Crea el archivo `renovar-cache` en la carpeta del sitio y nginx, mientras exista, envía `Clear-Site-Data: "cache"` en las páginas HTML. La cookie técnica `geo_cache` (7 días) evita repetirlo en cada página.
- **Video de la portada:** si el navegador bloquea el autoplay (iPhone en modo de bajo consumo), ya no se ocultan el video ni su imagen, y el video arranca con el primer toque.

## Siguientes ramas

Tareas en [PLAN.md](PLAN.md), diseño en [ARQUITECTURA.md](ARQUITECTURA.md). Al cerrar cada rama se añade aquí su sección.
