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
| `v2/docker` | Docker, Dokploy y S3 (adjuntos e imágenes) | `build(docker)`, `ci(deploy)` |
| `v2/cms-directus` | CMS con Directus | `feat(cms)` |
| `v2/db` | Base de datos (solo si hace falta) | `feat(db)` |

Reglas: las ramas nuevas parten del `v2/main` actualizado; commits en formato Conventional Commits; un tag `v2.0.0-alpha.N` por hito.

## Estado

| Tipo | Rama | Estado | Tag |
|---|---|---|---|
| Optimización | `v2/optimizacion` | Hecho, integrado en `v2/main` | `v2.0.0-alpha.1` |
| Brandbook | `v2/brandbook` | Hecho, pendiente de integrar en `v2/main` | `v2.0.0-alpha.2` |
| Docker + Dokploy + S3 | `v2/docker` | Pendiente (1.º) | — |
| CMS Directus | `v2/cms-directus` | Pendiente (2.º) | — |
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

## Siguientes ramas (ver [ARQUITECTURA.md](ARQUITECTURA.md))

Orden acordado: primero `v2/docker` (local), luego `v2/cms-directus` y al final el despliegue con Dokploy, S3 y CloudFront. `v2/db` no se abre salvo que aparezcan tablas propias fuera de Directus.

## Docker + Dokploy + S3 · `v2/docker`
Pendiente. Compose local con Postgres, MinIO y el sitio en nginx; después, despliegue en Dokploy sobre EC2.

## CMS Directus · `v2/cms-directus`
Pendiente. Colecciones, migración de contenido y build que lee la API de Directus. Incluye el contenedor de respaldos.

## Base de datos · `v2/db`
Pendiente, solo si hace falta.
