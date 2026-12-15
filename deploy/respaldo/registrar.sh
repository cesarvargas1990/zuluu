#!/usr/bin/env bash
# Anota en el servidor el resultado de una prueba de restauración hecha en otro equipo.
# Uso: registrar.sh EXITOSO|FALLIDO SELLO OPERADOR DETALLE
. "$(dirname "$0")/comun.sh"
registrar RESTAURACION MANUAL "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$1" "$2" '' '' "$3" 'Prueba de restauración' "$4"
