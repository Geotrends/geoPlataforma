# syntax=docker/dockerfile:1

# ---- Build: public/ → dist/ ----
FROM node:22.24.0-alpine3.24 AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY scripts ./scripts
COPY public ./public
# Va al final: cambia en cada commit y no debe invalidar npm ci
ARG SOURCE_COMMIT=desconocido
RUN SOURCE_COMMIT="$SOURCE_COMMIT" npm run build

# ---- Sitio: solo nginx (sin root) y los archivos generados ----
FROM nginxinc/nginx-unprivileged:1.30.6-alpine3.24
COPY docker/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY docker/nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s CMD wget -qO /dev/null http://127.0.0.1:8080/healthz || exit 1
