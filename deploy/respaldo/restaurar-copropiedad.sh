#!/usr/bin/env bash
# Recupera en producción lo que le FALTE a una copropiedad (filas y archivos borrados), desde un respaldo.
# Nunca modifica ni borra lo existente, no toca otras copropiedades ni la auditoría.
# Uso: restaurar-copropiedad.sh [FECHA|ultimo] [NIT|UUID] [--aplicar] [--si]
# Sin --aplicar solo muestra lo que se recuperaría.
. "$(dirname "$0")/comun.sh"
. "$(dirname "$0")/restauracion.sh"

fecha=''; copro=''; aplicar=0; si=0
for a in "$@"; do
  case $a in
    --aplicar) aplicar=1 ;;
    --si) si=1 ;;
    *) if [ -z "$fecha" ]; then fecha=$a; else copro=$a; fi ;;
  esac
done

if [ -z "$fecha" ]; then
  [ -t 0 ] || fallar "Indique la fecha del respaldo o 'ultimo'."
  echo "Respaldos disponibles:"; ls "$BACKUP_DIR" | grep -E "$PATRON_SELLO" | sort -r | head -20
  read -r -p "Fecha [ultimo]: " fecha
fi
if [ -z "$fecha" ] || [ "$fecha" = ultimo ]; then fecha=$(ls "$BACKUP_DIR" | grep -E "$PATRON_SELLO" | sort | tail -1); fi
[[ $fecha =~ $PATRON_SELLO ]] && [ -d "$BACKUP_DIR/$fecha" ] || fallar "No existe el respaldo '$fecha' en $BACKUP_DIR."
if [ -z "$copro" ]; then
  [ -t 0 ] || fallar "Indique el NIT o identificador de la copropiedad."
  echo "Copropiedades:"; echo "SELECT nit || '  ' || razon_social FROM condominio ORDER BY razon_social;" | sql
  read -r -p "NIT de la copropiedad: " copro
fi
condominio=$(echo "SELECT id FROM condominio WHERE nit = :'c' OR id::text = :'c' LIMIT 1;" | sql -v c="$copro")
[ -n "$condominio" ] || fallar "No existe la copropiedad '$copro'."
nombre=$(echo "SELECT razon_social FROM condominio WHERE id = :'c';" | sql -v c="$condominio")

tmp=$(mktemp -d); cont="zulu-restauracion-$$"
trap 'docker rm -f "$cont" >/dev/null 2>&1 || true; rm -rf "$tmp"' EXIT
abrir_respaldo "$BACKUP_DIR/$fecha" "$tmp" "$cont"

# Tablas de la copropiedad presentes hoy y en el respaldo (la auditoría nunca se reescribe).
consulta="SELECT c.table_name FROM information_schema.columns c JOIN information_schema.tables t USING (table_schema, table_name)
 WHERE c.table_schema='public' AND c.column_name='condominio_id' AND t.table_type='BASE TABLE' AND c.table_name NOT LIKE 'auditoria%' ORDER BY 1;"
antes=$(echo "$consulta" | sql_en "$cont")
tablas=''
for t in $(echo "$consulta" | sql); do
  if grep -qx "$t" <<< "$antes"; then tablas="$tablas $t"; fi
done

columnas_de() { echo "SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='$1' AND is_generated='NEVER' ORDER BY ordinal_position;"; }
guion="$tmp/recuperar.sql"
{
  echo 'BEGIN;'
  echo "SELECT set_config('app.condominio_id', '$condominio', true) \\g /dev/null"
  echo 'CREATE TEMP TABLE _plan(tabla text, columnas text, llave text, insertadas int DEFAULT 0) ON COMMIT DROP;'
  for t in $tablas; do
    viejas=$(columnas_de "$t" | sql_en "$cont")
    cols=''
    for c in $(columnas_de "$t" | sql); do
      if grep -qx "$c" <<< "$viejas"; then cols="$cols${cols:+,}\"$c\""; fi
    done
    llave=$(sql -v t="$t" <<'SQL'
SELECT string_agg(format('r.%I = x.%I', a.attname, a.attname), ' AND ')
FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
WHERE i.indrelid = format('public.%I', :'t')::regclass AND i.indisprimary;
SQL
)
    [ -n "$llave" ] || { echo "AVISO: $t no tiene llave primaria; se omite." >&2; continue; }
    echo "CREATE TEMP TABLE \"_r_$t\" ON COMMIT DROP AS SELECT $cols FROM public.\"$t\" WITH NO DATA;"
    echo "COPY \"_r_$t\" FROM STDIN WITH CSV;"
    echo "COPY (SELECT $cols FROM public.\"$t\" WHERE condominio_id = '$condominio') TO STDOUT WITH CSV;" | sql_en "$cont"
    echo '\.'
    # Lo que ya existe se descarta: nunca se sobrescribe.
    echo "DELETE FROM \"_r_$t\" r USING public.\"$t\" x WHERE $llave;"
    echo "INSERT INTO _plan(tabla, columnas) VALUES ('$t', '$cols');"
  done
  cat <<'SQL'
DO $$
DECLARE p record; fila record; n int; avance boolean := true; pendientes int := 0;
BEGIN
  -- Varias pasadas: una fila espera a que exista aquella de la que depende.
  WHILE avance LOOP
    avance := false;
    FOR p IN SELECT * FROM _plan LOOP
      FOR fila IN EXECUTE format('SELECT ctid AS id FROM %I', '_r_' || p.tabla) LOOP
        BEGIN
          EXECUTE format('INSERT INTO public.%I (%s) SELECT %s FROM %I WHERE ctid = $1 ON CONFLICT DO NOTHING',
            p.tabla, p.columnas, p.columnas, '_r_' || p.tabla) USING fila.id;
          GET DIAGNOSTICS n = ROW_COUNT;
          IF n > 0 THEN
            EXECUTE format('DELETE FROM %I WHERE ctid = $1', '_r_' || p.tabla) USING fila.id;
            UPDATE _plan SET insertadas = insertadas + 1 WHERE tabla = p.tabla;
            avance := true;
          END IF;
        EXCEPTION WHEN foreign_key_violation THEN NULL;
        END;
      END LOOP;
    END LOOP;
  END LOOP;
  FOR p IN SELECT * FROM _plan LOOP
    EXECUTE format('SELECT count(*) FROM %I', '_r_' || p.tabla) INTO n;
    IF n > 0 THEN RAISE WARNING '% filas de % chocan con datos actuales y no se pueden recuperar', n, p.tabla; pendientes := pendientes + n; END IF;
  END LOOP;
  IF pendientes > 0 THEN RAISE EXCEPTION 'No se aplicó nada: revise los avisos con quien administre los datos.'; END IF;
END $$;
SELECT tabla || ': ' || insertadas FROM _plan WHERE insertadas > 0 ORDER BY tabla;
SELECT 'TOTAL ' || coalesce(sum(insertadas), 0) FROM _plan;
SQL
} > "$guion"

# Archivos que faltan hoy.
actuales=$($DOCS_EXEC sh -c "cd '$DOCS_DIR' 2>/dev/null && find '$condominio' -type f 2>/dev/null || true" < /dev/null)
faltan=0
if [ -d "$tmp/documentos/$condominio" ]; then
  faltan=$(cd "$tmp/documentos" && find "$condominio" -type f | { grep -vxF -f <(printf '%s\n' "${actuales:-/}") || true; } | wc -l | tr -d ' ')
fi

echo "Copropiedad: $nombre · respaldo $fecha"
echo "Simulación (filas que faltan hoy, por tabla):"
{ cat "$guion"; echo 'ROLLBACK;'; } | sql
echo "Archivos que faltan: $faltan"
[ "$aplicar" = 1 ] || { echo "No se cambió nada. Repita con --aplicar para recuperar."; exit 0; }

if [ "$si" != 1 ]; then
  [ -t 0 ] || fallar "Sin terminal: confirme con --si."
  read -r -p "Escriba RECUPERAR para aplicar en producción: " r
  [ "$r" = RECUPERAR ] || fallar "Cancelado."
fi
inicio=$(date -u +%Y-%m-%dT%H:%M:%SZ)
echo "Primero, un respaldo del estado actual…"
bash "$(dirname "$0")/respaldar.sh" --motivo "Antes de recuperar $nombre" --operador "${USER:-operador}" >/dev/null
resumen=$({ cat "$guion"; echo 'COMMIT;'; } | sql | tail -1)
if [ "$faltan" -gt 0 ]; then
  # -k: nunca reemplaza un archivo existente.
  tar -cf - -C "$tmp/documentos" "$condominio" | $DOCS_EXEC tar -xkf - -C "$DOCS_DIR"
fi
registrar RESTAURACION MANUAL "$inicio" EXITOSO "$fecha" '' '' "${USER:-operador}" "Recuperar copropiedad $nombre" "$resumen filas y $faltan archivos recuperados"
sql -v c="$condominio" -v d="$resumen filas, $faltan archivos, respaldo $fecha" <<'SQL'
INSERT INTO auditoria (condominio_id, accion, objeto_tipo, objeto_id, modulo, tipo_operacion, criticidad, despues)
VALUES (:'c', 'respaldo.copropiedad_recuperada', 'condominio', :'c', 'ADMINISTRACION', 'OTRO', 'ALTO', jsonb_build_object('detalle', :'d'));
SQL
echo "Recuperado: $resumen filas y $faltan archivos."
