#!/usr/bin/env bash
# Levanta el acceso con doble factor en un entorno aparte, con personas de prueba, y corre las pruebas de acceso.
# Uso: cms/tests/acceso.sh            (al terminar borra el entorno; CONSERVAR=1 lo deja encendido)
set -euo pipefail
cd "$(dirname "$0")/../.."

export COMPOSE_PROJECT_NAME=geotrends-acceso COMPOSE_PROFILES=acceso
export WEB_PORT=8090 CMS_PORT=1347 POSTGRES_PORT=5443 S3_PORT=8343 ACCESO_PORT=8453
export ACCESO_CMS_SECRETO ACCESO_CLAVE ACCESO_USERS_DIR ACCESO_TOTPS ACCESO_TOTP AUTHELIA
ACCESO_CMS_SECRETO=$(openssl rand -hex 32)
ACCESO_CLAVE=$(openssl rand -hex 12)
mkdir -p .build
ACCESO_USERS_DIR=$(mktemp -d "$PWD/.build/acceso.XXXXXX")
export CMS_DIRECTO=http://localhost:$CMS_PORT ACCESO_USUARIO=prueba
AUTHELIA=$COMPOSE_PROJECT_NAME-authelia-1
dc() { docker compose --env-file .env.example "$@"; }
terminar() {
    estado=$?
    [ $estado = 0 ] || dc logs --tail 40 cms authelia traefik || true
    [ -n "${CONSERVAR:-}" ] || { dc exec -T cms sh -c 'rm -f /acceso/*' 2>/dev/null || true; dc down -v >/dev/null 2>&1 || true; rm -rf "$ACCESO_USERS_DIR" 2>/dev/null || true; }
    exit $estado
}
trap terminar EXIT

# Primera instalación: la carpeta está vacía y Strapi crea la lista con quien administra
export ACCESO_PRIMER_CORREO=primera@example.com ACCESO_PRIMER_NOMBRE='Primera Persona'
chmod 777 "$ACCESO_USERS_DIR"
dc build cms
dc up -d --wait cms authelia traefik
dc exec -T cms cat /acceso/users.yml | grep -q 'email: primera@example.com'

# Personas de prueba con contraseña conocida
hash=$(dc exec -T authelia authelia crypto hash generate argon2 --password "$ACCESO_CLAVE" | sed -n 's/^Digest: //p')
persona() { printf "  %s:\n    displayname: '%s'\n    password: '%s'\n    email: %s@example.com\n    groups: %s\n" "$1" "$2" "$hash" "$1" "$3"; }
{
    echo users:
    persona prueba 'Prueba' '[redactor]'
    persona ana 'Ana Núñez Peña' '[administrador]'
    persona pablo 'Pablo Prueba' '[publicador]'
    persona rosa 'Rosa Prueba' '[redactor]'
    persona nadie 'Nadie' '[]'
} | dc exec -T cms sh -c 'umask 077 && cat >/acceso/nueva && mv /acceso/nueva /acceso/users.yml'
sleep 4

totp() {
    dc exec -T authelia authelia storage user totp generate "$1" --config /config/configuration.yml \
        --config /config/notificador.yml | sed -n 's/.*secret=\([A-Z2-7]*\).*/\1/p'
}
ACCESO_TOTP=$(totp prueba)
ACCESO_TOTPS="{\"ana\":\"$(totp ana)\",\"pablo\":\"$(totp pablo)\",\"rosa\":\"$(totp rosa)\",\"nadie\":\"$(totp nadie)\"}"
[ -z "${CONSERVAR:-}" ] || printf 'ACCESO_CLAVE=%s\nACCESO_TOTPS=%s\n' "$ACCESO_CLAVE" "$ACCESO_TOTPS" >.build/datos-prueba.env

node --test --test-timeout=240000 cms/tests/acceso.test.mjs cms/tests/sesion-unica.test.mjs
