#!/usr/bin/env bash
# Levanta la analítica con el compose de producción y un Traefik real, en un entorno aparte, y la prueba.
# Uso: docker/umami/pruebas/analitica.sh      (al terminar borra el entorno; CONSERVAR=1 lo deja encendido)
set -euo pipefail
cd "$(dirname "$0")/../../.."

export COMPOSE_PROJECT_NAME=geotrends-analitica COMPOSE_PROFILES=analitica
export UMAMI_CLAVE_BD UMAMI_APP_SECRET UMAMI_CLAVE DATOS_DIR SITIO_HOST=geotrends.co
mkdir -p .build
DATOS_DIR=$(mktemp -d "$PWD/.build/analitica.XXXXXX")
mkdir -m 777 "$DATOS_DIR/contenido" "$DATOS_DIR/contenido-borrador"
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
        rm -rf "$DATOS_DIR" 2>/dev/null || true
    fi
    exit $estado
}
trap terminar EXIT

# Red con direcciones públicas de Bogotá: así el visitante de prueba tiene una IP que se puede ubicar
docker network inspect "$COMPOSE_PROJECT_NAME" >/dev/null 2>&1 ||
    docker network create --subnet 181.49.176.0/28 "$COMPOSE_PROJECT_NAME" >/dev/null
dc build --quiet respaldos &
dc up -d --wait postgres analitica traefik s3
wait $!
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

echo 'La copia diaria llega a S3 y se puede restaurar:'
umami() { base umami "$UMAMI_CLAVE_BD" umami "$1"; }
dc run --rm -T --no-deps --entrypoint node respaldos s3.mjs crear
dc up -d --no-deps respaldos
for _ in $(seq 30); do
    if dc logs respaldos | grep -q 'Respaldo de la analítica guardado'; then break; fi
    sleep 1
done
dc exec -T postgres createdb -U geotrends restaurada
dc exec -T respaldos node s3.mjs bajar analitica/umami.dump |
    dc exec -T postgres pg_restore -U geotrends -d restaurada --no-owner --exit-on-error
contar='select (select count(*) from website_event), (select count(*) from session), (select count(*) from event_data)'
[ "$(umami "$contar")" = "$(dc exec -T postgres psql -U geotrends -d restaurada -Atc "$contar")" ]
[ "$(umami "$contar")" = '2|1|1' ]

echo 'La retención borra lo vencido y conserva lo demás:'
vencer="set created_at = now() - interval '25 months'"
retener() { dc run --rm -T --no-deps analitica-retencion una-vez; }
umami "update website_event $vencer where event_name = 'Contactar'; update event_data $vencer; update session $vencer" >/dev/null
retener
[ "$(umami "$contar")" = '1|1|0' ]
umami "update website_event $vencer" >/dev/null
retener
[ "$(umami "$contar")" = '0|0|0' ]
# Si una versión nueva de Umami agrega tablas de visitas, hay que sumarlas a retencion.sh
for tabla in $(umami "select distinct table_name from information_schema.columns
    where table_schema = 'public' and column_name in ('session_id', 'visit_id', 'website_event_id')"); do
    grep -q "DELETE FROM $tabla " docker/postgres/retencion.sh || { echo "retencion.sh no cubre $tabla"; exit 1; }
done
echo 'Copia, restauración y retención correctas'
echo 'Recién reiniciado aguanta una ráfaga de visitas sin pasarse de memoria:'
dc restart analitica >/dev/null 2>&1
dc up -d --wait analitica >/dev/null 2>&1
dc exec -T analitica node --input-type=module - <docker/umami/pruebas/rafaga.mjs
pico=$(dc exec -T analitica sed -n 's/^VmHWM:[^0-9]*\([0-9]*\) kB/\1/p' /proc/1/status)
echo "Pico de memoria: $((pico / 1024)) MB"
[ "$pico" -lt $((450 * 1024)) ]
docker stats --no-stream --format 'Memoria de Umami: {{.MemUsage}}' "$COMPOSE_PROJECT_NAME-analitica-1"
