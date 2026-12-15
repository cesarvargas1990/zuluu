# Se carga con `.` después de comun.sh.
# abrir_respaldo CARPETA TMP CONTENEDOR: verifica, descifra y restaura en un PostgreSQL desechable.
abrir_respaldo() {
  local origen=$1 tmp=$2 cont=$3 f
  if [ -d "$LLAVERO" ]; then export GNUPGHOME=$LLAVERO; fi
  if [ -t 0 ]; then GPG_TTY=$(tty); export GPG_TTY; fi
  (cd "$origen" && sumar -c manifiesto.sha256 >/dev/null) || fallar "Las huellas no coinciden: copia corrupta o alterada."
  for f in base.dump documentos.tar.gz configuracion.tar.gz; do
    gpg --quiet ${ZULU_FRASE_ARCHIVO:+--pinentry-mode loopback --passphrase-file "$ZULU_FRASE_ARCHIVO"} \
      --output "$tmp/$f" --decrypt "$origen/$f.gpg" || fallar "No se pudo descifrar (frase de paso o clave incorrecta)."
  done
  mkdir "$tmp/documentos"
  tar -xzf "$tmp/documentos.tar.gz" -C "$tmp/documentos"
  docker run -d --name "$cont" -e POSTGRES_PASSWORD=restauracion -e POSTGRES_USER=zulu_owner -e POSTGRES_DB=zulu_admin postgres:17-alpine >/dev/null
  # -h 127.0.0.1: el servidor temporal de inicialización solo escucha por socket.
  for _ in $(seq 1 120); do
    docker exec "$cont" pg_isready -h 127.0.0.1 -U zulu_owner -d zulu_admin >/dev/null 2>&1 && break
    sleep 1
  done
  echo 'CREATE ROLE zulu_app NOLOGIN;' | sql_en "$cont"
  docker exec -i "$cont" pg_restore --exit-on-error -U zulu_owner -d zulu_admin < "$tmp/base.dump"
}

# SQL contra el contenedor desechable.
sql_en() {
  local cont=$1; shift
  docker exec -i "$cont" psql -X -q -t -A -v ON_ERROR_STOP=1 -U zulu_owner -d zulu_admin "$@"
}
