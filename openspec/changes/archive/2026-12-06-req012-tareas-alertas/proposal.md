# Propuesta · REQ-012 Tareas y alertas (TT-41)
Fuente: `REQ-012_ZULU_Tareas_Alertas_TodoTask.docx` + maqueta HTML (`~/Documents/zuluu/REQ-012_ZULU_Mockup_Tareas_Alertas/`).

## Intención
Centralizar los compromisos administrativos y operativos con responsable, fecha límite y semáforo, prevenir vencimientos con alertas sin duplicados y conservar historial y evidencias.

## Alcance (12.01–12.07)
Tareas con categoría/origen/prioridad · asignar, reasignar y reprogramar con motivo conservando la fecha original · semáforo calculado (nunca guardado) con umbral configurable · centro de alertas (asignación, próxima, vencimiento, vencida, escalamiento) idempotente · avance, comentarios, evidencias (REQ-006 área 01), revisión, cierre y reapertura · calendario y series recurrentes · vínculo a origen idempotente (jurídico, PQRS, contratos, gastos…) · tablero, filtros y Excel · permisos, auditoría y pruebas.

## Decisiones (a validar con ZULU)
- Permisos área **01**: `leer` ve todas las tareas · `crear` crea tareas/series · `editar` reasigna, reprograma, cancela y reabre · `aprobar` valida el cierre y configura umbrales · `exportar` Excel. El **responsable y el supervisor** de una tarea la actualizan (avance, comentarios, revisión) aunque su rol no tenga el área 01; quien no tiene `leer` solo ve sus tareas.
- Cierre: avance 100 %, evidencia si la tarea la exige; con validación configurada el responsable envía a revisión y cierra el supervisor o quien tenga `aprobar`.
- Alertas por correo desde un botón «Procesar alertas» (sin cron, como contratos); fallidas se reintentan; clave única (tarea, tipo, destinatario). Escalamiento al supervisor tras 1 día de mora; umbral 3 días (configurables).
- Fechas en calendario (no hábiles); integraciones no modifican plazos legales: solo crean/enlazan.
