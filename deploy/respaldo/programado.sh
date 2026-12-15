#!/usr/bin/env bash
# Para cron (cada 15 minutos): atiende solicitudes manuales de la web y respeta la frecuencia configurada.
. "$(dirname "$0")/comun.sh"

pendiente=$(sql -F $'\x1f' <<'SQL'
SELECT s.id, coalesce(u.email, s.solicitado_por::text), replace(replace(s.motivo, chr(10), ' '), chr(31), ' ')
FROM solicitud_respaldo s LEFT JOIN usuario u ON u.id = s.solicitado_por
WHERE s.atendida_en IS NULL LIMIT 1;
SQL
)
if [ -n "$pendiente" ]; then
  IFS=$'\x1f' read -r id quien motivo <<< "$pendiente"
  r=0
  bash "$(dirname "$0")/respaldar.sh" --origen MANUAL --operador "$quien" --motivo "$motivo" || r=$?
  [ $r != 75 ] || exit 0 # otro respaldo en curso: la solicitud sigue pendiente
  # Se marca atendida aunque falle: el fallo queda en el historial y se puede volver a solicitar.
  echo "UPDATE solicitud_respaldo SET atendida_en = now() WHERE id = :'id';" | sql -v id="$id"
  exit $r
fi

horas=$(politica frecuenciaHoras 24)
toca=$(sql -v horas="$horas" <<'SQL'
SELECT coalesce(now() - max(inicio) >= make_interval(hours => :'horas'::int) - interval '10 minutes', true)
FROM respaldo_ejecucion WHERE tipo = 'RESPALDO' AND resultado = 'EXITOSO';
SQL
)
[ "$toca" = t ] || exit 0
bash "$(dirname "$0")/respaldar.sh" --origen AUTOMATICO --operador tarea-programada --motivo 'Programado'
