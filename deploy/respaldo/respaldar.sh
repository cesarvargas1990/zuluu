#!/usr/bin/env bash
# Respaldo cifrado de base, documentos y configuración.
# Uso: respaldar.sh [--origen MANUAL|AUTOMATICO] [--motivo TEXTO] [--operador NOMBRE]
. "$(dirname "$0")/comun.sh"

origen=MANUAL; motivo=''; operador=${USER:-servidor}
while [ $# -gt 0 ]; do
  case $1 in
    --origen) origen=$2 ;;
    --motivo) motivo=$2 ;;
    --operador) operador=$2 ;;
    *) fallar "Opción desconocida: $1" ;;
  esac
  shift 2
done

CLAVE=${ZULU_CLAVE_PUBLICA:-$HOME/.config/zulu-respaldo-publica.asc}
mkdir -p "$BACKUP_DIR"
# Candado con el PID: si el proceso ya no existe (reinicio, corte), se recupera solo.
candado="$BACKUP_DIR/.candado"
if ! mkdir "$candado" 2>/dev/null; then
  pid=$(cat "$candado/pid" 2>/dev/null || true)
  if [ -z "$pid" ] || kill -0 "$pid" 2>/dev/null; then
    echo "ERROR: ya hay un respaldo en curso (si no, borre $candado)." >&2
    exit 75
  fi
  rm -rf "$candado" "$BACKUP_DIR"/.parcial-*
  mkdir "$candado"
fi
echo $$ > "$candado/pid"

sello=$(date -u +%Y%m%dT%H%M%SZ)
inicio=$(date -u +%Y-%m-%dT%H:%M:%SZ)
parcial="$BACKUP_DIR/.parcial-$sello"
paso='preparación'
terminado=0
al_salir() {
  rm -rf "$parcial" "$candado"
  if [ "$terminado" = 0 ]; then
    registrar RESPALDO "$origen" "$inicio" FALLIDO "$sello" '' '' "$operador" "$motivo" "Falló en: $paso" || true
  fi
}
trap al_salir EXIT
paso='clave pública (ejecute configurar.sh)'
[ -r "$CLAVE" ] || fallar "No se encontró la clave pública ($CLAVE). Ejecute configurar.sh."
paso='gpg no está instalado'
command -v gpg >/dev/null || fallar "Falta gpg."
paso='carpeta temporal'
mkdir "$parcial"

cifrar() { # archivo en claro → archivo.gpg, y borra el claro
  gpg --batch --quiet --trust-model always --recipient-file "$CLAVE" --output "$1.gpg" --encrypt "$1"
  rm -f "$1"
}

paso='base de datos'
$DB_EXEC pg_dump -U "$DB_USER" -d "$DB_NAME" -Fc > "$parcial/base.dump"
paso='verificación de la base'
$DB_EXEC pg_restore --list < "$parcial/base.dump" >/dev/null
cifrar "$parcial/base.dump"

paso='documentos'
$DOCS_EXEC tar -czf - -C "$DOCS_DIR" . > "$parcial/documentos.tar.gz"
tar -tzf "$parcial/documentos.tar.gz" >/dev/null
cifrar "$parcial/documentos.tar.gz"

paso='configuración'
archivos=''
for f in .env docker-compose.production.yml deploy/nginx-web.conf deploy/01-app-role.sh; do
  [ -f "${ZULU_CONFIG_DIR:-$RAIZ}/$f" ] && archivos="$archivos $f"
done
[ -n "$archivos" ] || fallar "No hay archivos de configuración para respaldar."
# shellcheck disable=SC2086
tar -czf "$parcial/configuracion.tar.gz" -C "${ZULU_CONFIG_DIR:-$RAIZ}" $archivos
cifrar "$parcial/configuracion.tar.gz"

paso='huellas'
(cd "$parcial" && sumar ./*.gpg > manifiesto.sha256 && sumar -c manifiesto.sha256 >/dev/null)
chmod 400 "$parcial"/*
bytes=$(cat "$parcial"/*.gpg | wc -c | tr -d ' ')
mv "$parcial" "$BACKUP_DIR/$sello"
terminado=1
registrar RESPALDO "$origen" "$inicio" EXITOSO "$sello" "$bytes" local "$operador" "$motivo" ''
echo "Respaldo $sello creado en $BACKUP_DIR/$sello"

bash "$(dirname "$0")/retencion.sh" "$BACKUP_DIR" "$(politica diarios 7)" "$(politica semanales 4)" "$(politica mensuales 12)"

# Copias externas. "equipo" no requiere nada aquí: su computador las descarga con traer-copias.sh.
fallos=0
for destino in ${ZULU_BACKUP_DESTINOS:-equipo}; do
  t=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  case $destino in
    equipo) continue ;;
    carpeta) # ruta local o usuario@host:ruta
      carpeta=${ZULU_CARPETA_DESTINO:-$HOME/backups/zulu-copia}
      if [[ $carpeta != *:* ]]; then mkdir -p "$carpeta"; fi
      if rsync -a "$BACKUP_DIR/$sello" "$carpeta/"; then r=EXITOSO; else r=FALLIDO; fi
      if [[ $carpeta != *:* ]] && [ "$r" = EXITOSO ]; then
        (cd "$carpeta/$sello" && sumar -c manifiesto.sha256 >/dev/null) || r=FALLIDO
        bash "$(dirname "$0")/retencion.sh" "$carpeta" "$(politica diarios 7)" "$(politica semanales 4)" "$(politica mensuales 12)"
      fi ;;
    s3)
      if aws s3 cp --recursive --only-show-errors ${ZULU_S3_ENDPOINT:+--endpoint-url "$ZULU_S3_ENDPOINT"} \
        "$BACKUP_DIR/$sello" "${ZULU_S3_URI:?Falta ZULU_S3_URI}/$sello/"; then r=EXITOSO; else r=FALLIDO; fi ;;
    drive)
      if rclone copy "$BACKUP_DIR/$sello" "${ZULU_DRIVE_REMOTE:?Falta ZULU_DRIVE_REMOTE}/$sello"; then r=EXITOSO; else r=FALLIDO; fi ;;
    *) r=FALLIDO ;;
  esac
  [ "$r" = EXITOSO ] || fallos=1
  registrar COPIA_EXTERNA "$origen" "$t" "$r" "$sello" "$bytes" "$destino" "$operador" "$motivo" ''
done
[ "$fallos" = 0 ] || fallar "Falló al menos una copia externa."
