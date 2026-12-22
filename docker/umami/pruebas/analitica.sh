#!/usr/bin/env bash
# Levanta la analítica con el compose de producción y un Traefik real, en un entorno aparte, y la prueba.
# Uso: docker/umami/pruebas/analitica.sh      (al terminar borra el entorno; CONSERVAR=1 lo deja encendido)
set -euo pipefail
cd "$(dirname "$0")/../../.."

export COMPOSE_PROJECT_NAME=geotrends-analitica COMPOSE_PROFILES=analitica
export UMAMI_CLAVE_BD UMAMI_APP_SECRET UMAMI_CLAVE SITIO_HOST=geotrends.co
UMAMI_CLAVE_BD=$(openssl rand -hex 32)
UMAMI_APP_SECRET=$(openssl rand -hex 32)
UMAMI_CLAVE=$(openssl rand -hex 16)
dc() {
    docker compose --env-file docker/dokploy/ejemplo.env -f docker/dokploy/compose.yaml \
        -f docker/umami/pruebas/compose.yaml "$@"
}
terminar() {
    estado=$?
    [ $estado = 0 ] || dc logs --tail 40 postgres analitica analitica-preparar traefik || true
    if [ -z "${CONSERVAR:-}" ]; then
        dc down -v --remove-orphans >/dev/null 2>&1 || true
        docker network rm "$COMPOSE_PROJECT_NAME" >/dev/null 2>&1 || true
    fi
    exit $estado
}
trap terminar EXIT

# Red con direcciones públicas de Bogotá: así el visitante de prueba tiene una IP que se puede ubicar
docker network inspect "$COMPOSE_PROJECT_NAME" >/dev/null 2>&1 ||
    docker network create --subnet 181.49.176.0/28 "$COMPOSE_PROJECT_NAME" >/dev/null
dc up -d --wait postgres analitica traefik
dc run --rm -T analitica-preparar
echo 'Repetir la preparación no cambia nada:'
dc run --rm -T analitica-preparar | tee /dev/stderr | grep -qx 'Analítica lista'

echo 'Cada usuario de Postgres entra solo a lo suyo:'
base() { dc exec -T -e PGPASSWORD="$2" postgres psql -h postgres -U "$1" -d "$3" -Atc "$4"; }
base umami "$UMAMI_CLAVE_BD" umami 'select count(*) from website' | grep -qx 1
if base umami "$UMAMI_CLAVE_BD" geotrends 'select 1' 2>/dev/null; then echo 'Umami entra a la base del CMS'; exit 1; fi
base respaldos generar umami 'select count(*) from website' | grep -qx 1
base respaldos generar geotrends 'select 1' | grep -qx 1
# Volver a correr el script sobre una base ya creada (así se activa en producción)
dc exec -T -e ANALITICA_CLAVE="$UMAMI_CLAVE_BD" postgres sh <docker/postgres/analitica.sh >/dev/null

dc run --rm -T visitante
docker stats --no-stream --format 'Memoria de Umami: {{.MemUsage}}' "$COMPOSE_PROJECT_NAME-analitica-1"
