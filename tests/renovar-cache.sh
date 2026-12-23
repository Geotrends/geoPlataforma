#!/usr/bin/env bash
# Interruptor «Renovar la caché de los visitantes» en nginx. Uso: tests/renovar-cache.sh <imagen del target «servidor»>
set -euo pipefail
imagen=${1:?falta la imagen}
carpeta=$(mktemp -d)
id=''
trap '[ -z "$id" ] || docker rm -f "$id" >/dev/null; rm -rf "$carpeta"' EXIT
mkdir -p "$carpeta/v-1/html" "$carpeta/v-1/css"
echo '<p>hola</p>' >"$carpeta/v-1/html/index.html"
echo '<p>404</p>' >"$carpeta/v-1/html/404.html"
echo 'a{}' >"$carpeta/v-1/css/a.css"
ln -s v-1 "$carpeta/actual"
chmod -R a+rX "$carpeta"
id=$(docker run -d --read-only --tmpfs /tmp -p 127.0.0.1::8080 -v "$carpeta:/srv/volumen:ro" "$imagen")
url="http://$(docker port "$id" 8080/tcp | head -1)"
for _ in $(seq 50); do curl -sf "$url/healthz" >/dev/null && break; sleep 0.2; done

cabeceras() { curl -s -D - -o /dev/null "$@" | tr -d '\r'; }
con() { cabeceras "${@:2}" | grep -qix 'clear-site-data: "cache"' || { echo "FALLA: $1"; exit 1; }; echo "ok: $1"; }
sin() { ! cabeceras "${@:2}" | grep -qiE '^(clear-site-data|set-cookie):' || { echo "FALLA: $1"; exit 1; }; echo "ok: $1"; }

sin 'apagado, la página no la envía' "$url/"
echo '{}' >"$carpeta/renovar-cache"; chmod a+r "$carpeta/renovar-cache"
con 'encendido, la página la envía sin reiniciar nginx' "$url/"
con 'también un archivo viejo que ya no existe' "$url/css/viejo.css"
cabeceras "$url/" | grep -qi '^set-cookie: geo_cache=1; .*max-age=604800' || { echo 'FALLA: cookie'; exit 1; }
sin 'una sola vez: con la cookie ya no' -H 'Cookie: geo_cache=1' "$url/"
sin 'los CSS no la envían' "$url/css/a.css"
[ "$(curl -s -o /dev/null -w '%{http_code}' "$url/renovar-cache")" = 404 ] || { echo 'FALLA: el archivo es público'; exit 1; }
rm "$carpeta/renovar-cache"
# Docker en Mac tarda un instante en reflejar los cambios de una carpeta montada
for _ in $(seq 15); do cabeceras "$url/" | grep -qi '^clear-site-data:' || break; sleep 0.2; done
sin 'apagado otra vez' "$url/"
