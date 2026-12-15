#!/usr/bin/env bash
# Crea en el servidor la clave de los respaldos, protegida con una frase de paso que solo usted conoce,
# y saca una segunda copia (cifrada con esa misma frase). Ejecútelo usted desde una terminal.
. "$(dirname "$0")/comun.sh"
[ -t 0 ] || [ -n "${ZULU_FRASE_ARCHIVO:-}" ] || fallar "Ejecute este asistente desde una terminal (ssh -t)."

export GNUPGHOME=$LLAVERO
mkdir -p "$GNUPGHOME"; chmod 700 "$GNUPGHOME"
if [ -t 0 ]; then GPG_TTY=$(tty); export GPG_TTY; fi
uid='Respaldos ZULU servidor <respaldos@zulu.test>'
frase=(${ZULU_FRASE_ARCHIVO:+--pinentry-mode loopback --passphrase-file "$ZULU_FRASE_ARCHIVO"})

if ! gpg --list-secret-keys "$uid" >/dev/null 2>&1; then
  echo "Escriba una frase de paso larga (mínimo 4 palabras). Guárdela en su gestor de claves:"
  echo "sin ella NADIE puede abrir los respaldos."
  gpg --quiet ${frase[@]+"${frase[@]}"} ${ZULU_FRASE_ARCHIVO:+--batch} --quick-generate-key "$uid" rsa4096 encrypt never
  # No se admite una clave sin frase.
  gpgconf --kill gpg-agent
  if gpg --batch --pinentry-mode loopback --passphrase '' --export-secret-keys "$uid" >/dev/null 2>&1; then
    huella=$(gpg --list-keys --with-colons "$uid" | awk -F: '$1=="fpr"{print $10; exit}')
    gpg --batch --yes --delete-secret-and-public-key "$huella"
    fallar "La frase de paso quedó vacía. Vuelva a ejecutar y escriba una."
  fi
fi

destino=${ZULU_CLAVE_PUBLICA:-$HOME/.config/zulu-respaldo-publica.asc}
mkdir -p "$(dirname "$destino")"
if [ -f "$destino" ]; then cp -f "$destino" "$destino.anterior"; fi
gpg --batch --armor --export "$uid" > "$destino"
chmod 600 "$destino"

copia=${ZULU_CLAVE_COPIA:-$HOME/zulu-clave-respaldo-PROTEGIDA.asc}
gpg --quiet --armor ${frase[@]+"${frase[@]}"} ${ZULU_FRASE_ARCHIVO:+--batch} --export-secret-keys "$uid" > "$copia"
chmod 600 "$copia"
grep -q 'BEGIN PGP PRIVATE KEY' "$copia" || fallar "No se pudo exportar la segunda copia."
echo "Listo. Los próximos respaldos se cifran con esta clave. Copia protegida: $copia"

correo=${ZULU_CORREO_CLAVE:-}
if [ -z "$correo" ] && [ -t 0 ]; then
  read -r -p "Correo donde guardar la segunda copia (vacío para omitir): " correo
fi
if [ -n "$correo" ]; then
  enviar_correo "$correo" "Clave de respaldos ZULU (protegida)" zulu-clave-respaldo.asc < "$copia" &&
    echo "Segunda copia enviada a $correo"
fi
