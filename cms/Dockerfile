# syntax=docker/dockerfile:1
# El build pide unos 2,4 GB de memoria: en producción se construye en GitHub Actions, no en la EC2.

FROM node:22.24.0-alpine3.24 AS build
WORKDIR /app
ENV STRAPI_TELEMETRY_DISABLED=true
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN NODE_ENV=production npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:22.24.0-alpine3.24
WORKDIR /app
ENV NODE_ENV=production STRAPI_TELEMETRY_DISABLED=true
COPY --from=build --chown=node:node /app ./
USER node
EXPOSE 1337
HEALTHCHECK --interval=15s --timeout=3s --start-period=60s CMD wget -qO /dev/null http://127.0.0.1:1337/_health || exit 1
CMD ["node_modules/.bin/strapi", "start"]
