FROM node:22.24.0-alpine3.24
RUN apk add --no-cache postgresql17-client
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY servicio.mjs ./
USER node
ENV NODE_ENV=production
EXPOSE 8090
HEALTHCHECK --interval=15s --timeout=3s CMD wget -qO /dev/null http://127.0.0.1:8090/salud || exit 1
CMD ["node", "servicio.mjs"]
