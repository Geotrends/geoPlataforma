# syntax=docker/dockerfile:1
# Servicio de publicación: respalda Postgres y construye el sitio. Se construye desde la raíz del repositorio
# (docker build -f respaldos/Dockerfile .) porque el build del sitio usa scripts/ y public/.
FROM node:22.24.0-alpine3.24
RUN apk add --no-cache postgresql17-client

# Dependencias del build del sitio (esbuild, sharp...): las mismas del repositorio, con el lock fijo
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

# Dependencias del servicio (AWS SDK)
WORKDIR /servicio
COPY respaldos/package.json respaldos/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY respaldos/servicio.mjs ./

# Código del sitio. Va al final: es lo que más cambia
WORKDIR /app
COPY scripts ./scripts
COPY public ./public
# Huella del código: al arrancar, el servicio reconstruye el sitio si es distinta de la del sitio que ya está publicado
RUN find scripts public package-lock.json -type f -exec sha256sum {} + | sort -k2 | sha256sum | cut -c1-16 > codigo.txt \
    && mkdir /sitio /sitio-previa && chown node:node /sitio /sitio-previa

USER node
WORKDIR /servicio
ENV NODE_ENV=production
EXPOSE 8090
HEALTHCHECK --interval=15s --timeout=3s CMD wget -qO /dev/null http://127.0.0.1:8090/salud || exit 1
CMD ["node", "servicio.mjs"]
