#!/bin/sh
# Revisión de salud de Umami. Además lo «calienta»: la base de ciudades se lee en la primera visita y, si llegan varias
# a la vez, se lee repetida y la memoria pasa de 1 GB. Traefik no le envía visitas hasta que esta revisión pasa.
# Se identifica como robot: Umami hace todo el recorrido, pero no guarda la visita.
set -eu
URL=http://127.0.0.1:3000
wget -qO /dev/null -T 3 "$URL/api/heartbeat"
# Antes de registrar el sitio (primer arranque) responde con error, y no importa
wget -qO /dev/null -T 5 -U Googlebot --header 'content-type: application/json' --header 'x-real-ip: 8.8.8.8' \
    --post-data "{\"type\":\"event\",\"payload\":{\"website\":\"$UMAMI_SITIO_ID\"}}" "$URL/api/send" 2>/dev/null || true
