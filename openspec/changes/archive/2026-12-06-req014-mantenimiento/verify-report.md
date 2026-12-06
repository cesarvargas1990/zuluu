# Informe de verificación · REQ-014 Mantenimiento (2026-12-06)
**Resultado: PASA con advertencias** (sin críticos).
## Evidencia
Reglas compartidas: 7 pruebas. Integración `test/mantenimiento.int.spec.ts`: 18 pruebas con Postgres real y `zulu_app`. Web `Mantenimiento.test.tsx`. Totales: shared 55 · api 104 · web 115 · integración 275. Typecheck limpio; lint 0 errores. Migración `20261206160000_req014_mantenimiento` (7 tablas con RLS forzada; costos, eventos y revisiones solo inserción).
## Criterios de aceptación
| CA | Cobertura |
|---|---|
| CA-01 activos y planes; una orden por (plan, fecha) | Cumple |
| CA-02 reprogramar con motivo conservando plazo original; calendario | Cumple |
| CA-03 validaciones (Fecha inválida, Costo no válido, permisos) | Cumple |
| CA-04 ejecución, checklist, costos estimado vs real | Cumple |
| CA-05 evidencias antes/después, devolver con motivo, aprobar con supervisor distinto del ejecutor, excepción documentada, doble aprobación 201+409 | Cumple |
| CA-06 filtros, historial por activo, tablero, Excel autorizado, alertas sin duplicados | Cumple |
| CA-07 RLS A/B, ejecutor ve solo lo suyo, historial inmutable, auditoría | Cumple |
## Brechas
P-MAN-1 a P-MAN-5 en `docs/PENDIENTES-GENERAL.md`.
