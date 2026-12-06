# Diseño · REQ-012
**Modelo (RLS):** `tarea` (estado, avance, `vencimiento_original`/`vencimiento`, `serie_id`+`fecha_serie` únicos, `origen`+`referencia` únicos, expediente digital área 01 para evidencias), `tarea_evento` (solo inserción), `tarea_alerta` (clave única tarea+tipo+destinatario; estado PENDIENTE/ENVIADA/FALLIDA con intentos), `tarea_serie`, `tarea_config` (umbral, escalamiento, validación; por copropiedad).
**Reglas puras:** `packages/shared/src/tareas.ts` (semáforo, transiciones, alertas debidas, fechas de serie).
**API:** `apps/api/src/tareas/` bajo `/tareas`; permisos mixtos (área 01 + responsable/supervisor). Mutaciones con `SELECT … FOR UPDATE` de la tarea. Alertas: `POST /tareas/alertas/procesar` envía fuera de la transacción y registra el resultado (patrón contratos).
**Web:** `/tareas` (Tablero, Bandeja, Calendario, Alertas, Series, Configuración) y `/tareas/:tareaId`.
