#!/usr/bin/env bash
# Restaura un respaldo en un PostgreSQL desechable y comprueba su integridad. No toca producción.
# Se ejecuta en el servidor; pide la frase de paso de la clave.
# Uso: restaurar-prueba.sh CARPETA_DEL_RESPALDO [--condominio UUID --salida CARPETA] [--conservar]
. "$(dirname "$0")/comun.sh"
. "$(dirname "$0")/restauracion.sh"

origen=${1:?Indique la carpeta del respaldo}; shift
condominio=''; salida=''; conservar=0
while [ $# -gt 0 ]; do
  case $1 in
    --condominio) condominio=$2; shift 2 ;;
    --salida) salida=$2; shift 2 ;;
    --conservar) conservar=1; shift ;;
    *) fallar "Opción desconocida: $1" ;;
  esac
done
[ -z "$condominio" ] || [[ $condominio =~ ^[0-9a-fA-F-]{36}$ ]] || fallar "Identificador de copropiedad inválido."
[ -z "$condominio" ] || [ -n "$salida" ] || fallar "Indique --salida para la extracción."

sello=$(basename "$origen")
inicio=$(date +%s)
tmp=$(mktemp -d)
cont="zulu-restauracion-$$"
resultado=FALLIDO; detalle='No terminó'
al_salir() {
  if [ "$conservar" = 1 ]; then
    echo "Entorno conservado: contenedor $cont, archivos en $tmp (contienen datos reales: bórrelos al terminar)."
  else
    docker rm -f "$cont" >/dev/null 2>&1 || true
    rm -rf "$tmp"
  fi
  if [ -n "${ZULU_SERVIDOR:-}" ]; then
    ssh "$ZULU_SERVIDOR" "bash ${ZULU_SERVIDOR_DIR:-zuluu}/deploy/respaldo/registrar.sh $(printf '%q ' "$resultado" "$sello" "${USER:-operador}" "$detalle")" ||
      echo "AVISO: no se pudo registrar la prueba en el servidor." >&2
  fi
}
trap al_salir EXIT

abrir_respaldo "$origen" "$tmp" "$cont"
DB_EXEC="docker exec -i $cont"; DB_USER=zulu_owner; DB_NAME=zulu_admin

migraciones=$(echo 'SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL;' | sql)
copropiedades=$(echo 'SELECT count(*) FROM condominio;' | sql)
[ "$migraciones" -gt 0 ] || fallar "La base restaurada no tiene migraciones."

# Los documentos pueden estar cifrados: se verifican con la clave que viene en la configuración respaldada.
tar -xzf "$tmp/configuracion.tar.gz" -C "$tmp" .env 2>/dev/null || true
DOCUMENTOS_ENC_KEY=$(sed -n 's/^ZULU_DOCUMENTOS_ENC_KEY=//p' "$tmp/.env" 2>/dev/null | tail -1)
export DOCUMENTOS_ENC_KEY
lista=$(echo 'SELECT ruta_privada, sha256 FROM version_documento;' | sql)
total=$(printf '%s' "$lista" | grep -c '|' || true)
codigo=$(cat "$(dirname "$0")/verificar-documentos.cjs")
if [ -n "${ZULU_NODE_LOCAL:-}" ]; then
  r=0; printf '%s\n' "$lista" | node -e "$codigo" "$tmp/documentos" || r=$?
else
  r=0; printf '%s\n' "$lista" | docker run --rm -i --network none -e DOCUMENTOS_ENC_KEY -v "$tmp/documentos:/d:ro" "${ZULU_NODE_IMAGEN:-zulu-api:latest}" node -e "$codigo" /d || r=$?
fi
[ "$r" = 0 ] || { detalle="Documentos ausentes o alterados"; fallar "$detalle"; }

if [ -n "$condominio" ]; then
  mkdir -p "$salida"
  existe=$(echo "SELECT count(*) FROM condominio WHERE id = :'c';" | sql -v c="$condominio")
  [ "$existe" = 1 ] || fallar "La copropiedad no está en este respaldo."
  echo "COPY (SELECT * FROM condominio WHERE id = '$condominio') TO STDOUT WITH CSV HEADER;" | sql > "$salida/condominio.csv"
  tablas=$(echo "SELECT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='condominio_id' ORDER BY 1;" | sql)
  for t in $tablas; do
    echo "COPY (SELECT * FROM \"$t\" WHERE condominio_id = '$condominio') TO STDOUT WITH CSV HEADER;" | sql > "$salida/$t.csv"
  done
  if [ -d "$tmp/documentos/$condominio" ]; then cp -R "$tmp/documentos/$condominio" "$salida/documentos"; fi
  echo "Datos de la copropiedad extraídos en $salida"
fi

segundos=$(($(date +%s) - inicio))
resultado=EXITOSO
detalle="Restaurado en ${segundos}s (RTO 8 h): $migraciones migraciones, $copropiedades copropiedades, $total documentos verificados"
echo "$detalle"
