#!/usr/bin/env bash
# Levanta Strapi y Umami en un entorno aparte y prueba la pantalla «Analítica» de punta a punta.
# Uso: cms/tests/analitica.sh            (al terminar borra el entorno; CONSERVAR=1 lo deja encendido)
set -euo pipefail
cd "$(dirname "$0")/../.."

export COMPOSE_PROJECT_NAME=geotrends-analitica-cms COMPOSE_PROFILES=analitica
export CMS_PORT=1367 POSTGRES_PORT=5473 S3_PORT=8383 UMAMI_PORT=3920
export CMS_URL=http://localhost:$CMS_PORT UMAMI_URL=http://localhost:$UMAMI_PORT
export CONTENEDOR_UMAMI=$COMPOSE_PROJECT_NAME-analitica-1
dc() { docker compose --env-file .env.example "$@"; }
terminar() {
    estado=$?
    [ $estado = 0 ] || dc logs --tail 40 cms analitica || true
    [ -n "${CONSERVAR:-}" ] || dc down -v >/dev/null 2>&1 || true
    exit $estado
}
trap terminar EXIT

dc build cms
dc up -d --wait cms analitica
dc run --rm -T analitica-preparar
node --test --test-timeout=60000 cms/tests/analitica.test.mjs
