#!/usr/bin/env bash
# Prueba la carga de contenido: que --solo-nuevo agregue lo que falta sin tocar lo que alguien editó en el CMS.
# Levanta Strapi, Postgres y S3 en un entorno aparte (necesita `npm ci` en la raíz). Uso: cms/tests/migracion.sh   (CONSERVAR=1 deja el entorno encendido)
set -euo pipefail
cd "$(dirname "$0")/../.."

export COMPOSE_PROJECT_NAME=geotrends-migracion
export WEB_PORT=8100 CMS_PORT=1367 POSTGRES_PORT=5467 S3_PORT=8367
export CMS_URL=http://localhost:$CMS_PORT COMPOSE_PROJECT=$COMPOSE_PROJECT_NAME
dc() { docker compose --env-file .env.example "$@"; }
terminar() {
    estado=$?
    [ $estado = 0 ] || dc logs --tail 40 cms || true
    [ -n "${CONSERVAR:-}" ] || dc down -v >/dev/null 2>&1 || true
    exit $estado
}
trap terminar EXIT

dc up -d --build --wait cms
node --test --test-timeout=600000 cms/tests/migracion.test.mjs
