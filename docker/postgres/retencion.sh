#!/bin/sh
# Borra cada día las visitas con más de ANALITICA_MESES meses. Umami no lo hace por su cuenta.
# Uso: retencion.sh            (se queda corriendo)
#      retencion.sh una-vez    (borra y termina)
set -eu
: "${ANALITICA_MESES:?Falta ANALITICA_MESES}"

borrar() {
    psql -v ON_ERROR_STOP=1 -v meses="$ANALITICA_MESES" -q <<'SQL'
BEGIN;
SELECT now() - make_interval(months => :'meses'::int) AS limite \gset
DELETE FROM event_data WHERE created_at < :'limite';
DELETE FROM revenue WHERE created_at < :'limite';
DELETE FROM heatmap_event WHERE created_at < :'limite';
DELETE FROM session_replay WHERE created_at < :'limite';
DELETE FROM session_replay_saved WHERE created_at < :'limite';
DELETE FROM error_event WHERE created_at < :'limite';
DELETE FROM session_link WHERE created_at < :'limite';
DELETE FROM session_data WHERE created_at < :'limite';
DELETE FROM website_event WHERE created_at < :'limite';
-- Una sesión se conserva mientras le quede alguna visita
DELETE FROM session s WHERE created_at < :'limite'
   AND NOT EXISTS (SELECT FROM website_event e WHERE e.session_id = s.session_id)
   AND NOT EXISTS (SELECT FROM session_data d WHERE d.session_id = s.session_id);
COMMIT;
SQL
}

case "$ANALITICA_MESES" in '' | 0 | *[!0-9]*) echo 'ANALITICA_MESES debe ser un número mayor que 0'; exit 1 ;; esac
if [ "${1:-}" = una-vez ]; then borrar; exit; fi
while :; do
    if borrar; then echo "Analítica: borradas las visitas con más de $ANALITICA_MESES meses"; else echo 'Analítica: el borrado falló; se repite mañana'; fi
    sleep 86400
done
