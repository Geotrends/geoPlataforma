#!/bin/sh
# Crea (o actualiza) el usuario de solo lectura que usa el contenedor de respaldos.
# Uso, con la base ya en marcha:  docker compose exec -T -e RESPALDOS_CLAVE postgres sh < docker/postgres/lector.sh
# Solo puede leer: no crea, cambia ni borra nada.
set -eu
: "${RESPALDOS_CLAVE:?Falta RESPALDOS_CLAVE}"
psql -v ON_ERROR_STOP=1 -v clave="$RESPALDOS_CLAVE" -U "$POSTGRES_USER" -d "$POSTGRES_DB" <<'SQL'
SELECT format('CREATE ROLE respaldos LOGIN PASSWORD %L', :'clave')
 WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'respaldos') \gexec
SELECT format('ALTER ROLE respaldos PASSWORD %L', :'clave') \gexec
GRANT pg_read_all_data TO respaldos;
GRANT CONNECT ON DATABASE :"DBNAME" TO respaldos;
ALTER ROLE respaldos SET default_transaction_read_only = on;
SQL
