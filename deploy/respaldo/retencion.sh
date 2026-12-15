#!/usr/bin/env bash
# retencion.sh DIR DIARIOS SEMANALES MENSUALES
# Conserva la copia más reciente de cada uno de los últimos N días, semanas y meses, y además todas
# las de los dos últimos días (un respaldo posterior a un daño no debe pisar la copia buena).
set -euo pipefail
dir=${1:?directorio}; diarios=${2:?}; semanales=${3:?}; mensuales=${4:?}
[ -d "$dir" ] || exit 0
[ "$diarios" -ge 1 ] || { echo "diarios debe ser al menos 1" >&2; exit 1; }

ls "$dir" | { grep -E '^[0-9]{8}T[0-9]{6}Z$' || true; } | sort -r |
  awk -v D="$diarios" -v S="$semanales" -v M="$mensuales" '
    {
      y = substr($0,1,4)+0; m = substr($0,5,2)+0; d = substr($0,7,2)+0
      a = int((14-m)/12); yy = y+4800-a; mm = m+12*a-3
      jdn = d + int((153*mm+2)/5) + 365*yy + int(yy/4) - int(yy/100) + int(yy/400) - 32045
      dia = substr($0,1,8); sem = int(jdn/7); mes = substr($0,1,6)
      if (NR == 1) ultimo = jdn
      guardar = (jdn >= ultimo - 1)
      if (!(dia in vd) && nd < D) { vd[dia] = 1; nd++; guardar = 1 }
      if (!(sem in vs) && ns < S) { vs[sem] = 1; ns++; guardar = 1 }
      if (!(mes in vm) && nm < M) { vm[mes] = 1; nm++; guardar = 1 }
      if (!guardar) print
    }' |
  while read -r sello; do
    chmod -R u+w "$dir/$sello"
    rm -rf "${dir:?}/$sello"
    echo "Retención: eliminado $sello"
  done
