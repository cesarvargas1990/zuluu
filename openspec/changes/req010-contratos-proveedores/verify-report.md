# Informe de verificación REQ-010

Local: typecheck, lint (0 errores), unit (shared 29, api 96, web 98) e integración (204) en verde.

| Requisito | Evidencia |
|---|---|
| R1 número único, proveedor activo, fechas, valor `Decimal` | `contratos.int.spec.ts` · registro (CA-01) |
| R2 borrador + expediente digital área 03; versión 1 al activar | registro y otrosí |
| R3 activar exige «Contrato firmado» | activación (RN-02) |
| R4 ocurrencias únicas; evidencia ≠ aprobación | obligaciones (CA-02) |
| R5 alertas idempotentes con resultado y reintento | alertas (CA-03) |
| R6 agenda VENCIDO/PRÓXIMO | agenda (CA-03) |
| R7 otrosí con versiones, novedades inmutables | novedades (CA-05) |
| R8 terminar con pendientes exige excepción | cierre (CA-05) |
| R9 archivar, nada se borra | cierre; GRANT sin DELETE |
| R10 RLS, 404 entre copropiedades, auditoría | aislamiento (CA-07) |
| R11 sin pagos | no existe vínculo a cartera/recaudos |
| Reglas puras | `contratos.spec.ts` |

## Brechas / decisiones a validar con ZULU
- **Proveedores:** la especificación los da por existentes; no había tabla, se creó un directorio mínimo (nombre, NIT, contacto, activo).
- **Alertas:** se disparan con `POST /contratos/alertas/procesar` (botón en la agenda); no hay ejecución programada (cron) ni escalamiento automático. Alerta = la anticipación cumplida más cercana, solo al supervisor por correo.
- **Finanzas (CA-06):** no existe vínculo contrato↔pagos; el tablero reporta valores y cumplimiento del contrato. La consulta de pagos reales queda para cuando finanzas exponga el vínculo.
- **Soportes:** reutilizan REQ-006 (versiones, acceso, descargas autorizadas); la UI enlaza al repositorio. Las garantías llevan vigencia propia pero su archivo se sube como documento.
- **Permisos:** matriz sin cambios (área 03: ADMINISTRADORA todo; ASISTENTE y ASESOR_JURIDICO leer/crear/editar; CONTADORA leer). Activar, aprobar cumplimiento y otrosí, terminar, archivar y procesar alertas exigen `aprobar`. Consejo y auditor no tienen área 03.
- Anticipaciones 60/30/15/7, categorías y reglas de renovación/liquidación son propuesta; no renueva automáticamente. Sin política de retención.
