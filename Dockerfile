# syntax=docker/dockerfile:1

# Contenido del CMS. Sin él se usa la copia que está en el HTML. En producción compose lo reemplaza por la carpeta
# que deja el contenedor de respaldos (additional_contexts): al cambiar el contenido, Docker no reutiliza la capa vieja.
FROM scratch AS contenido

# ---- Build: public/ → dist/ ----
FROM node:22.24.0-alpine3.24 AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY scripts ./scripts
COPY public ./public
COPY --from=contenido / /contenido/
# Va al final: cambia en cada commit y no debe invalidar npm ci
ARG SOURCE_COMMIT=desconocido
RUN if [ -f /contenido/sitio.json ]; then export CMS_ARCHIVO=/contenido/sitio.json; fi; SOURCE_COMMIT="$SOURCE_COMMIT" npm run build

# ---- Sitio: solo nginx (sin root) y los archivos generados ----
FROM nginxinc/nginx-unprivileged:1.30.6-alpine3.24
COPY docker/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY docker/nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /app/dist /srv/www
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s CMD wget -qO /dev/null http://127.0.0.1:8080/healthz || exit 1
