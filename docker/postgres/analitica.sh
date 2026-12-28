#!/bin/sh
# Crea (o actualiza) la base y el usuario de la analítica (Umami), separados del contenido del CMS.
# Uso, con la base ya en marcha:  docker compose exec -T -e ANALITICA_CLAVE postgres sh < docker/postgres/analitica.sh
# Sin ANALITICA_CLAVE no hace nada: la analítica es opcional.
set -eu
[ -n "${ANALITICA_CLAVE:-}" ] || { echo 'Analítica: sin ANALITICA_CLAVE, no se crea la base'; exit 0; }
psql -v ON_ERROR_STOP=1 -v clave="$ANALITICA_CLAVE" -U "$POSTGRES_USER" -d "$POSTGRES_DB" <<'SQL'
SELECT format('CREATE ROLE umami LOGIN PASSWORD %L', :'clave')
 WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'umami') \gexec
SELECT format('ALTER ROLE umami PASSWORD %L', :'clave') \gexec
SELECT 'CREATE DATABASE umami OWNER umami'
 WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'umami') \gexec
-- Cada usuario entra solo a su base; el de respaldos, que solo lee, entra a las dos
REVOKE CONNECT ON DATABASE :"DBNAME" FROM PUBLIC;
REVOKE CONNECT ON DATABASE umami FROM PUBLIC;
SELECT format('GRANT CONNECT ON DATABASE %I, umami TO respaldos', current_database())
 WHERE EXISTS (SELECT FROM pg_roles WHERE rolname = 'respaldos') \gexec
SQL
