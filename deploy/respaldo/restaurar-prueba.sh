#!/usr/bin/env bash
# Restaura un respaldo en un PostgreSQL desechable y comprueba su integridad. No toca producción.
# Requiere docker y la clave privada en gpg (se ejecuta en su equipo, no en el servidor).
# Uso: restaurar-prueba.sh CARPETA_DEL_RESPALDO [--condominio UUID --salida CARPETA] [--conservar]
. "$(dirname "$0")/comun.sh"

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

(cd "$origen" && sumar -c manifiesto.sha256 >/dev/null) || fallar "Las huellas no coinciden: copia corrupta o alterada."
for f in base.dump documentos.tar.gz configuracion.tar.gz; do
  gpg --quiet --output "$tmp/$f" --decrypt "$origen/$f.gpg"
done
mkdir "$tmp/documentos"
tar -xzf "$tmp/documentos.tar.gz" -C "$tmp/documentos"

docker run -d --name "$cont" -e POSTGRES_PASSWORD=restauracion -e POSTGRES_USER=zulu_owner -e POSTGRES_DB=zulu_admin postgres:17-alpine >/dev/null
# -h 127.0.0.1: el servidor temporal de inicialización solo escucha por socket.
for _ in $(seq 1 120); do
  docker exec "$cont" pg_isready -h 127.0.0.1 -U zulu_owner -d zulu_admin >/dev/null 2>&1 && break
  sleep 1
done
DB_EXEC="docker exec -i $cont"; DB_USER=zulu_owner; DB_NAME=zulu_admin
echo 'CREATE ROLE zulu_app NOLOGIN;' | sql
docker exec -i "$cont" pg_restore --exit-on-error -U zulu_owner -d zulu_admin < "$tmp/base.dump"

migraciones=$(echo 'SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL;' | sql)
copropiedades=$(echo 'SELECT count(*) FROM condominio;' | sql)
[ "$migraciones" -gt 0 ] || fallar "La base restaurada no tiene migraciones."

malos=0; total=0
while IFS='|' read -r ruta hash; do
  [ -n "$ruta" ] || continue
  total=$((total + 1))
  if [ ! -f "$tmp/documentos/$ruta" ] || [ "$(sumar "$tmp/documentos/$ruta" | cut -d' ' -f1)" != "$hash" ]; then
    malos=$((malos + 1)); echo "Documento ausente o alterado: $ruta" >&2
  fi
done < <(echo 'SELECT ruta_privada, sha256 FROM version_documento;' | sql)
[ "$malos" = 0 ] || { detalle="$malos de $total documentos no coinciden"; fallar "$detalle"; }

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
