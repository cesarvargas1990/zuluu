# Funciones compartidas. Se carga con `.`; no se ejecuta.
set -euo pipefail
umask 077

RAIZ=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
CONF=${ZULU_RESPALDO_CONF:-$HOME/.config/zulu-respaldo.env}
# shellcheck disable=SC1090
[ -f "$CONF" ] && . "$CONF"

BACKUP_DIR=${ZULU_BACKUP_DIR:-$HOME/backups/zulu/cifrados}
DB_EXEC=${ZULU_DB_EXEC:-docker compose -f $RAIZ/docker-compose.production.yml exec -T db}
DOCS_EXEC=${ZULU_DOCS_EXEC:-docker compose -f $RAIZ/docker-compose.production.yml exec -T api}
DB_USER=${ZULU_DB_USER:-zulu_owner}
DB_NAME=${ZULU_DB_NAME:-zulu_admin}
DOCS_DIR=${ZULU_DOCS_DIR:-/var/lib/zulu/documentos}
PATRON_SELLO='^[0-9]{8}T[0-9]{6}Z$'
# Proceso de la API: reutiliza su Node y el correo SMTP ya configurado.
API_EXEC=${ZULU_API_EXEC:-docker compose -f $RAIZ/docker-compose.production.yml exec -T -w /app/apps/api api}
# Llavero del servidor donde vive la clave privada protegida con frase de paso (crear-clave.sh).
LLAVERO=${ZULU_GNUPGHOME:-$HOME/.zulu-gnupg}

fallar() { echo "ERROR: $*" >&2; exit 1; }

# SQL por la entrada estándar; variables con -v nombre=valor y se usan como :'nombre' (sin inyección).
sql() { $DB_EXEC psql -X -q -t -A -v ON_ERROR_STOP=1 -U "$DB_USER" -d "$DB_NAME" "$@"; }

sumar() { if command -v sha256sum >/dev/null; then sha256sum "$@"; else shasum -a 256 "$@"; fi; }

# registrar TIPO ORIGEN INICIO RESULTADO SELLO BYTES DESTINO OPERADOR MOTIVO DETALLE
registrar() {
  local libre
  libre=$(df -Pk "$BACKUP_DIR" 2>/dev/null | awk 'NR==2{print int($4/1024)}')
  sql -v tipo="$1" -v origen="$2" -v inicio="$3" -v resultado="$4" -v nombre="$5" -v bytes="$6" \
    -v destino="$7" -v operador="$8" -v motivo="$9" -v detalle="${10}" -v libre="${libre:-}" <<'SQL'
INSERT INTO respaldo_ejecucion
  (tipo, origen, inicio, fin, resultado, nombre, tamano_bytes, destino, disco_libre_mb, operador, motivo, detalle)
VALUES (:'tipo', :'origen', :'inicio', now(), :'resultado', NULLIF(:'nombre',''), NULLIF(:'bytes','')::bigint,
  NULLIF(:'destino',''), NULLIF(:'libre','')::int, left(:'operador',120), NULLIF(left(:'motivo',300),''), NULLIF(left(:'detalle',1000),''));
-- La numeración y la huella encadenada las pone el trigger de la bitácora (REQ-023).
INSERT INTO auditoria (accion, objeto_tipo, objeto_id, modulo, tipo_operacion, criticidad, despues)
VALUES ('respaldo.ejecutado', 'respaldo', NULLIF(:'nombre',''), 'ADMINISTRACION', 'OTRO',
  CASE WHEN :'resultado' = 'FALLIDO' THEN 'ALTO' ELSE 'INFORMATIVO' END,
  jsonb_build_object('tipo', :'tipo', 'resultado', :'resultado', 'operador', :'operador', 'motivo', :'motivo', 'destino', :'destino'));
SQL
}

# Ajuste de destinos guardado desde la web (vacío si no hay).
ajuste() {
  echo "SELECT valor->>:'campo' FROM parametro_sistema WHERE clave='respaldo_destinos';" | sql -v campo="$1" 2>/dev/null || true
}

# enviar_correo DESTINATARIO ASUNTO NOMBRE_ADJUNTO  (contenido por la entrada estándar)
enviar_correo() {
  $API_EXEC node -e "$(cat "$RAIZ/deploy/respaldo/enviar-correo.cjs")" "$1" "$2" "$3"
}

# Valor entero de la política guardada desde la web; si no se puede leer, el valor por defecto.
politica() {
  local v
  v=$(echo "SELECT valor->>:'campo' FROM parametro_sistema WHERE clave='respaldo_politica';" | sql -v campo="$1" 2>/dev/null || true)
  if [[ $v =~ ^[0-9]+$ ]]; then echo "$v"; else echo "$2"; fi
}
