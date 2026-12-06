# Propuesta · REQ-014 Mantenimiento (TT-42)
Fuente: `REQ-014_ZULU_Mantenimiento_TodoTask.docx` + maqueta HTML (`~/Documents/zuluu/REQ-014_ZULU_Mockup_Mantenimiento/`).
## Intención
Centralizar intervenciones preventivas y correctivas de activos y zonas comunes con programación, órdenes de trabajo, costos, evidencias fotográficas y cierre con aprobación de un supervisor distinto del ejecutor.
## Alcance (14.01–14.07)
Catálogo de activos/ubicaciones · planes recurrentes con checklist · generación idempotente de órdenes por (plan, fecha) y agenda con reprogramación conservando la fecha original · órdenes preventivas/correctivas con responsable, proveedor y contrato opcionales · diagnóstico, avance, checklist y costos (material, mano de obra, otro) · evidencias antes/durante/después (REQ-006, área 05) · revisión (aprobar o devolver con motivo) · vínculo a solicitud de gasto (REQ-011) sin duplicar ejecución · alertas idempotentes · tablero, historial por activo y Excel.
## Decisiones (a validar con ZULU)
- Área de permisos **05** (Infraestructura). `leer` ve todo · `crear` activos, planes y órdenes · `editar` programa, reasigna, reprograma, cancela · `aprobar` aprueba el cierre y procesa alertas · `exportar` Excel. Responsable y supervisor de una orden la ven y actualizan sin permiso de área.
- Cierre: diagnóstico, trabajo realizado, checklist completo y evidencia del **antes y del después**; lo aprueba el supervisor asignado o quien tenga `aprobar`, nunca el responsable. Una excepción documentada (solo con `aprobar`) permite cerrar sin evidencia y queda en el historial.
- Costo real = suma de líneas de costo (nunca guardado); el estimado se guarda. El vínculo a gasto es referencia a una solicitud REQ-011 aprobada; no crea movimientos presupuestales.
- Semáforo con umbral propuesto de 3 días; alertas por correo desde botón (sin cron).
## Fuera de alcance
Usuarios externos de proveedor (el proveedor se registra como dato), inventario de repuestos, WhatsApp/cron.
