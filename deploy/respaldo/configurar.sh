#!/usr/bin/env bash
# Asistente para el servidor: clave pública, carpeta de copia y tarea programada.
# Correo, S3 y monitor externo se configuran desde la web (Administración ZULU > Respaldos).
. "$(dirname "$0")/comun.sh"
[ -t 0 ] || fallar "Ejecute este asistente desde una terminal."

read -r -p "Ruta de la clave PÚBLICA (.asc) [$HOME/.config/zulu-respaldo-publica.asc]: " clave
clave=${clave:-$HOME/.config/zulu-respaldo-publica.asc}
[ -r "$clave" ] || fallar "No existe $clave. Créela en su equipo (ver docs/manuales/REQ-024-continuidad.md)."
if grep -q 'PRIVATE KEY' "$clave"; then fallar "Ese archivo es la clave PRIVADA. No la copie al servidor."; fi

echo "Destinos de copia externa: carpeta (otra ruta o usuario@host:ruta), equipo (su computador, por SSH), s3, drive. Puede escribir varios."
read -r -p "Destinos [carpeta]: " destinos
destinos=${destinos:-carpeta}
extra=''
for d in $destinos; do
  case $d in
    equipo) ;;
    carpeta)
      read -r -p "Carpeta de la copia [$HOME/backups/zulu-copia]: " carpeta
      extra+=$(printf 'ZULU_CARPETA_DESTINO=%q' "${carpeta:-$HOME/backups/zulu-copia}")$'\n' ;;
    s3)
      command -v aws >/dev/null || echo "AVISO: instale aws-cli y configure sus credenciales."
      read -r -p "URI S3 (s3://bucket/zulu): " uri
      read -r -p "Endpoint (vacío para AWS): " endpoint
      extra+=$(printf 'ZULU_S3_URI=%q\nZULU_S3_ENDPOINT=%q' "$uri" "$endpoint")$'\n' ;;
    drive)
      command -v rclone >/dev/null || echo "AVISO: instale rclone y ejecute 'rclone config'."
      read -r -p "Remoto de rclone (ej. drive:zulu-respaldos): " remoto
      extra+=$(printf 'ZULU_DRIVE_REMOTE=%q' "$remoto")$'\n' ;;
    *) fallar "Destino desconocido: $d" ;;
  esac
done

mkdir -p "$(dirname "$CONF")"
{ printf 'ZULU_CLAVE_PUBLICA=%q\nZULU_BACKUP_DESTINOS=%q\n' "$clave" "$destinos"; printf '%s' "$extra"; } > "$CONF"
chmod 600 "$CONF"
echo "Configuración guardada en $CONF"
echo "Agregue esta línea con 'crontab -e':"
echo "*/15 * * * * bash $RAIZ/deploy/respaldo/programado.sh >> $HOME/backups/zulu/programado.log 2>&1"
