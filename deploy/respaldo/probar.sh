#!/usr/bin/env bash
# Prueba de extremo a extremo en contenedores desechables y con una clave temporal. No toca nada real.
# Uso: probar.sh   (requiere docker, gpg y pnpm install)
set -euo pipefail
aqui=$(cd "$(dirname "$0")" && pwd); raiz=$(cd "$aqui/../.." && pwd)
t=$(mktemp -d /tmp/zr.XXXXXX); db="zulu-prueba-respaldo-$$"
trap 'docker rm -f "$db" >/dev/null 2>&1 || true; GNUPGHOME="$t/g" gpgconf --kill all 2>/dev/null || true; rm -rf "$t"' EXIT
ok() { echo "  ✓ $*"; }
no() { echo "  ✗ $*" >&2; exit 1; }

echo "Retención"
mkdir "$t/r"
for dia in 01 02 03 04 05 06 07 08 09 10 11 12 13 14; do mkdir "$t/r/202612${dia}T020000Z"; done
mkdir "$t/r/20261214T140000Z" "$t/r/20260915T020000Z" "$t/r/otro"
bash "$aqui/retencion.sh" "$t/r" 3 2 2 >/dev/null
quedan=$(ls "$t/r" | tr '\n' ' ')
# 3 días (14, 13, 12), 2 semanas, 2 meses (diciembre y septiembre) y todo lo de los días 13 y 14.
[ "$quedan" = "20260915T020000Z 20261212T020000Z 20261213T020000Z 20261214T020000Z 20261214T140000Z otro " ] || no "quedaron: $quedan"
ok "diarios, semanales y mensuales; ignora carpetas ajenas"

echo "Respaldo y restauración"
export GNUPGHOME="$t/g"; mkdir -m 700 "$GNUPGHOME"
gpg --batch --quiet --passphrase '' --quick-generate-key 'prueba@zulu.test' rsa3072 encrypt never
gpg --batch --armor --export prueba@zulu.test > "$t/publica.asc"
docker run -d --name "$db" -e POSTGRES_USER=zulu_owner -e POSTGRES_PASSWORD=x -e POSTGRES_DB=zulu_admin -p 127.0.0.1::5432 postgres:17-alpine >/dev/null
for _ in $(seq 1 120); do docker exec "$db" pg_isready -h 127.0.0.1 -U zulu_owner -d zulu_admin >/dev/null 2>&1 && break; sleep 1; done
puerto=$(docker port "$db" 5432/tcp | head -1 | sed 's/.*://')
(cd "$raiz/apps/api" && DATABASE_URL="postgresql://zulu_owner:x@127.0.0.1:$puerto/zulu_admin" pnpm exec prisma migrate deploy >/dev/null)

A=11111111-1111-4111-8111-111111111111; B=22222222-2222-4222-8222-222222222222
docker exec "$db" mkdir -p "/tmp/docs/$A/e1" "/tmp/docs/$B/e2"
docker exec "$db" sh -c "printf documento-ficticio > /tmp/docs/$A/e1/a.txt; printf otro > /tmp/docs/$B/e2/b.txt"
hash=$(printf documento-ficticio | { sha256sum 2>/dev/null || shasum -a 256; } | cut -d' ' -f1)
docker exec -i "$db" psql -q -v ON_ERROR_STOP=1 -U zulu_owner -d zulu_admin >/dev/null <<SQL
INSERT INTO condominio (id, razon_social, nit, updated_at) VALUES ('$A','Copropiedad Ficticia A','T-A',now()), ('$B','Copropiedad Ficticia B','T-B',now());
INSERT INTO expediente_digital (id, condominio_id, area, codigo, titulo, creado_por, updated_at)
  VALUES ('33333333-3333-4333-8333-333333333333','$A','01','E1','Ficticio','$A',now());
INSERT INTO documento_digital (id, condominio_id, expediente_id, nombre, categoria, creado_por, updated_at)
  VALUES ('44444444-4444-4444-8444-444444444444','$A','33333333-3333-4333-8333-333333333333','a','x','$A',now());
INSERT INTO version_documento (condominio_id, documento_id, numero, nombre_archivo, mime_type, tamano, sha256, ruta_privada, creado_por)
  VALUES ('$A','44444444-4444-4444-8444-444444444444',1,'a.txt','text/plain',18,'$hash','$A/e1/a.txt','$A');
INSERT INTO solicitud_respaldo (motivo, solicitado_por) VALUES ('Motivo con | y ''comillas''', '$A');
SQL

mkdir "$t/cfg"; echo 'SECRETO=ficticio' > "$t/cfg/.env"
export ZULU_RESPALDO_CONF="$t/sin-config" ZULU_DB_EXEC="docker exec -i $db" ZULU_DOCS_EXEC="docker exec -i $db" \
  ZULU_DOCS_DIR=/tmp/docs ZULU_BACKUP_DIR="$t/b" ZULU_CLAVE_PUBLICA="$t/publica.asc" ZULU_CONFIG_DIR="$t/cfg" ZULU_BACKUP_DESTINOS=equipo \
  ZULU_GNUPGHOME="$t/g" ZULU_NODE_LOCAL=1 ZULU_API_EXEC="$t/api"
printf '#!/bin/sh\nif [ "$2" = -e ]; then case "$3" in *health*) exit 0;; esac; fi\ncat >> "%s/correo.bin"; echo "$@" | tail -c 200 >> "%s/correo.log"\n' "$t" "$t" > "$t/api"; chmod +x "$t/api"
consulta() { docker exec "$db" psql -t -A -U zulu_owner -d zulu_admin -c "$1"; }

bash "$aqui/programado.sh" >/dev/null
[ "$(consulta "SELECT resultado||' '||origen FROM respaldo_ejecucion")" = 'EXITOSO MANUAL' ] || no "no se registró la solicitud manual"
[ "$(consulta "SELECT count(*) FROM solicitud_respaldo WHERE atendida_en IS NULL")" = 0 ] || no "solicitud sin atender"
ok "atiende la solicitud manual y la registra"
[ "$(consulta "SELECT count(*) FROM auditoria WHERE accion='respaldo.ejecutado' AND hash IS NOT NULL AND modulo='ADMINISTRACION'")" = 1 ] || no "no quedó en la bitácora encadenada"
ok "queda en la bitácora con huella encadenada"
bash "$aqui/programado.sh" >/dev/null
[ "$(consulta "SELECT count(*) FROM respaldo_ejecucion")" = 1 ] || no "respaldó antes de tiempo"
ok "respeta la frecuencia"
copia=$(ls -d "$t"/b/*Z | head -1)
! grep -q 'SECRETO' "$copia"/*.gpg && ok "la configuración queda cifrada" || no "secreto en claro"

bash "$aqui/restaurar-prueba.sh" "$copia" --condominio "$A" --salida "$t/extraido" >/dev/null
grep -q 'Ficticia A' "$t/extraido/condominio.csv" || no "falta la copropiedad A"
! grep -rq "Ficticia B\|$B" "$t/extraido" || no "la extracción de A contiene datos de B"
[ -f "$t/extraido/documentos/e1/a.txt" ] || no "faltan documentos"
ok "restaura, verifica documentos y extrae solo una copropiedad"

sleep 1
docker exec "$db" sh -c "printf alterado > /tmp/docs/$A/e1/a.txt"
bash "$aqui/respaldar.sh" >/dev/null
nueva=$(ls -d "$t"/b/*Z | sort | tail -1)
[ "$nueva" != "$copia" ] && [ -d "$copia" ] || no "la segunda copia no debe borrar la primera del mismo día"
! bash "$aqui/restaurar-prueba.sh" "$nueva" >/dev/null 2>&1 || no "no detectó el documento alterado"
ok "detecta un documento alterado"
chmod u+w "$copia/base.dump.gpg"; echo x >> "$copia/base.dump.gpg"
! bash "$aqui/restaurar-prueba.sh" "$copia" >/dev/null 2>&1 || no "no detectó la copia alterada"
ok "detecta una copia alterada"

sleep 1
if ZULU_DOCS_DIR=/no-existe bash "$aqui/respaldar.sh" >/dev/null 2>&1; then no "debió fallar"; fi
[ "$(consulta "SELECT count(*) FROM respaldo_ejecucion WHERE resultado='FALLIDO'")" = 1 ] || no "no registró el fallo"
[ -z "$(ls -A "$t/b" | grep -v 'Z$')" ] || no "quedaron restos parciales"
ok "un fallo queda registrado y sin copia parcial"
sleep 1
if ZULU_CLAVE_PUBLICA="$t/no-existe" bash "$aqui/respaldar.sh" >/dev/null 2>&1; then no "debió fallar sin clave"; fi
[ "$(consulta "SELECT count(*) FROM respaldo_ejecucion WHERE detalle LIKE '%clave pública%'")" = 1 ] || no "no registró la falta de clave"
ok "sin clave pública queda registrado"
mkdir "$t/b/.candado"; echo $$ > "$t/b/.candado/pid"
r=0; bash "$aqui/respaldar.sh" >/dev/null 2>&1 || r=$?
[ "$r" = 75 ] && [ -d "$t/b/.candado" ] || no "no respetó el respaldo en curso"
echo 999999 > "$t/b/.candado/pid"; sleep 1
bash "$aqui/respaldar.sh" >/dev/null || no "no recuperó un candado abandonado"
ok "respeta un respaldo en curso y recupera un candado abandonado"

# Destinos externos con programas simulados: s3 responde bien y drive falla.
mkdir "$t/bin"
printf '#!/bin/sh\necho "$@" >> "%s/aws.log"\n' "$t" > "$t/bin/aws"; printf '#!/bin/sh\nexit 1\n' > "$t/bin/rclone"; chmod +x "$t/bin/"*
sleep 1
if PATH="$t/bin:$PATH" ZULU_BACKUP_DESTINOS='s3 drive' ZULU_S3_URI=s3://ficticio/zulu ZULU_DRIVE_REMOTE=drive:x bash "$aqui/respaldar.sh" >/dev/null 2>&1; then no "debió avisar el fallo de drive"; fi
grep -q 's3://ficticio/zulu/' "$t/aws.log" || no "no envió a S3"
[ "$(consulta "SELECT string_agg(destino||':'||resultado, ',' ORDER BY destino) FROM respaldo_ejecucion WHERE tipo='COPIA_EXTERNA'")" = 'drive:FALLIDO,s3:EXITOSO' ] || no "registro de copias externas"
ok "copia a S3 y Drive (simulados) con su resultado"
sleep 1
ZULU_BACKUP_DESTINOS=carpeta ZULU_CARPETA_DESTINO="$t/externa" bash "$aqui/respaldar.sh" >/dev/null || no "falló la copia a carpeta"
ultima=$(ls "$t/b" | grep 'Z$' | sort | tail -1)
(cd "$t/externa/$ultima" && { sha256sum -c manifiesto.sha256 2>/dev/null || shasum -a 256 -c manifiesto.sha256; } >/dev/null) || no "la copia en carpeta no coincide"
[ "$(consulta "SELECT resultado FROM respaldo_ejecucion WHERE destino='carpeta'")" = EXITOSO ] || no "no registró la copia a carpeta"
rm -rf "$t/b"
[ -f "$t/externa/$ultima/base.dump.gpg" ] || no "la copia debe sobrevivir al borrado del original"
ok "copia a una carpeta aparte, verificable e independiente"
echo "Clave protegida, correo, monitor y recuperación de una copropiedad"
printf 'frase de prueba larga y ficticia' > "$t/frase"
export ZULU_BACKUP_DIR="$t/b2" ZULU_FRASE_ARCHIVO="$t/frase" ZULU_GNUPGHOME="$t/g2" ZULU_CLAVE_PUBLICA="$t/pub2.asc" ZULU_CLAVE_COPIA="$t/copia-clave.asc"
bash "$aqui/crear-clave.sh" >/dev/null 2>&1 || no "no creó la clave"
grep -q 'PUBLIC KEY' "$t/pub2.asc" && grep -q 'PRIVATE KEY' "$t/copia-clave.asc" || no "faltan la pública o la segunda copia"
if GNUPGHOME="$t/g2" gpg --batch --pinentry-mode loopback --passphrase '' --export-secret-keys >/dev/null 2>&1; then
  GNUPGHOME="$t/g2" gpgconf --kill gpg-agent
  ! GNUPGHOME="$t/g2" gpg --batch --pinentry-mode loopback --passphrase '' --export-secret-keys 2>/dev/null | grep -q . || no "clave sin frase"
fi
ok "clave con frase de paso y segunda copia"

clave_doc=$(head -c 32 /dev/urandom | base64)
echo "ZULU_DOCUMENTOS_ENC_KEY=$clave_doc" > "$t/cfg/.env"
# Documento cifrado como lo escribe la API.
node -e "const c=require('crypto'),fs=require('fs');const iv=c.randomBytes(12),x=c.createCipheriv('aes-256-gcm',Buffer.from(process.argv[1],'base64'),iv);const d=Buffer.concat([x.update('documento-ficticio'),x.final()]);fs.writeFileSync(process.argv[2],Buffer.concat([Buffer.from('ZENC1'),iv,x.getAuthTag(),d]))" "$clave_doc" "$t/cifrado.bin"
docker exec -i "$db" sh -c "cat > /tmp/docs/$A/e1/a.txt" < "$t/cifrado.bin"
docker exec -i "$db" psql -q -v ON_ERROR_STOP=1 -U zulu_owner -d zulu_admin >/dev/null <<SQL
UPDATE parametro_sistema SET valor = '{"correo":"copias@demo.test","latidoUrl":"https://monitor.example/ping/x"}' WHERE clave='respaldo_destinos';
INSERT INTO expediente_digital (id, condominio_id, area, codigo, titulo, creado_por, updated_at) VALUES
  ('55555555-5555-4555-8555-555555555555','$A','01','E2','Se conserva el cambio','$A',now()),
  ('66666666-6666-4666-8666-666666666666','$B','01','E3','De B','$B',now());
SQL
sleep 1
printf '#!/bin/sh\necho "$@" >> "%s/curl.log"\n' "$t" > "$t/bin/curl"; chmod +x "$t/bin/curl"
PATH="$t/bin:$PATH" bash "$aqui/respaldar.sh" >/dev/null || no "falló el respaldo con correo"
[ "$(consulta "SELECT resultado FROM respaldo_ejecucion WHERE destino='correo'")" = EXITOSO ] && [ -s "$t/correo.bin" ] || no "no envió por correo"
ok "envía la copia cifrada por correo cuando se configura"
PATH="$t/bin:$PATH" bash "$aqui/programado.sh" >/dev/null || no "falló programado"
grep -q 'https://monitor.example/ping/x$' "$t/curl.log" || no "no avisó al monitor: $(cat "$t/curl.log")"
ok "avisa al monitor externo que el servidor vive"

bash "$aqui/restaurar-prueba.sh" "$(ls -d "$t"/b2/*Z | tail -1)" >/dev/null || no "no verificó el documento cifrado"
ok "prueba de restauración con clave protegida y documentos cifrados"

# Daño: se borran datos de A y de B y se edita otro registro de A.
docker exec -i "$db" psql -q -v ON_ERROR_STOP=1 -U zulu_owner -d zulu_admin >/dev/null <<SQL
DELETE FROM version_documento WHERE condominio_id='$A';
DELETE FROM documento_digital WHERE condominio_id='$A';
DELETE FROM expediente_digital WHERE id IN ('33333333-3333-4333-8333-333333333333','66666666-6666-4666-8666-666666666666');
UPDATE expediente_digital SET titulo='Editado despues del respaldo' WHERE id='55555555-5555-4555-8555-555555555555';
SQL
docker exec "$db" rm "/tmp/docs/$A/e1/a.txt"
cuenta() { consulta "SELECT (SELECT count(*) FROM expediente_digital WHERE condominio_id='$A')||'/'||(SELECT count(*) FROM version_documento WHERE condominio_id='$A')||'/'||(SELECT count(*) FROM expediente_digital WHERE condominio_id='$B')"; }
sim=$(bash "$aqui/restaurar-copropiedad.sh" ultimo T-A) || no "falló la simulación"
[ "$(cuenta)" = 1/0/0 ] || no "la simulación cambió datos"
grep -q 'TOTAL 3' <<< "$sim" && grep -q 'Archivos que faltan: 1' <<< "$sim" || no "simulación inesperada: $sim"
ok "simula sin cambiar nada"
bash "$aqui/restaurar-copropiedad.sh" ultimo T-A --aplicar --si >/dev/null || no "falló la recuperación"
[ "$(cuenta)" = 2/1/0 ] || no "filas tras recuperar: $(cuenta)"
[ "$(consulta "SELECT titulo FROM expediente_digital WHERE id='55555555-5555-4555-8555-555555555555'")" = 'Editado despues del respaldo' ] || no "sobrescribió un dato actual"
docker exec "$db" test -f "/tmp/docs/$A/e1/a.txt" || no "no recuperó el archivo"
[ "$(consulta "SELECT count(*) FROM auditoria WHERE accion='respaldo.copropiedad_recuperada' AND condominio_id='$A'")" = 1 ] || no "sin auditoría"
ok "recupera lo borrado de A, sin sobrescribir ni tocar B"
echo "TODO CORRECTO"
