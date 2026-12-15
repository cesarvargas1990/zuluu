#!/usr/bin/env bash
# Copia externa en su equipo: descarga por SSH las copias cifradas. Nunca borra por orden del servidor.
# Pregunta los datos la primera vez y los guarda en ~/.config/zulu-respaldo.env.
. "$(dirname "$0")/comun.sh"

if [ -z "${ZULU_SERVIDOR:-}" ] || [ -z "${ZULU_COPIAS_DIR:-}" ]; then
  [ -t 0 ] || fallar "Falta configuración. Ejecute una vez traer-copias.sh desde una terminal."
  read -r -p "Servidor SSH (usuario@host): " ZULU_SERVIDOR
  read -r -p "Carpeta local para las copias [$HOME/backups/zulu-externo]: " ZULU_COPIAS_DIR
  ZULU_COPIAS_DIR=${ZULU_COPIAS_DIR:-$HOME/backups/zulu-externo}
  mkdir -p "$(dirname "$CONF")"
  printf 'ZULU_SERVIDOR=%q\nZULU_COPIAS_DIR=%q\n' "$ZULU_SERVIDOR" "$ZULU_COPIAS_DIR" >> "$CONF"
fi
mkdir -p "$ZULU_COPIAS_DIR"
# Sin --delete: si el servidor se compromete o rota, las copias de este equipo se conservan.
rsync -a --ignore-existing --exclude '.*' \
  "$ZULU_SERVIDOR:${ZULU_SERVIDOR_BACKUP_DIR:-backups/zulu/cifrados}/" "$ZULU_COPIAS_DIR/"

fallos=0
for d in "$ZULU_COPIAS_DIR"/*/; do
  [ -f "$d/manifiesto.sha256" ] || continue
  (cd "$d" && sumar -c manifiesto.sha256 >/dev/null) || { echo "Copia dañada: $d" >&2; fallos=1; }
done
bash "$(dirname "$0")/retencion.sh" "$ZULU_COPIAS_DIR" "${ZULU_DIARIOS:-7}" "${ZULU_SEMANALES:-4}" "${ZULU_MENSUALES:-12}"
[ "$fallos" = 0 ] || fallar "Hay copias dañadas."
echo "Copias al día en $ZULU_COPIAS_DIR"
