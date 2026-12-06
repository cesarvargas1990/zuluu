# Informe de verificación · REQ-015 Informes (2026-12-06)
**Resultado: PASA con advertencias** (sin críticos).
## Evidencia
Reglas compartidas `informes.spec.ts` (7). Integración `test/informes.int.spec.ts`: 15 pruebas con Postgres real y `zulu_app`. Web `Informes.test.tsx` (5). Totales: shared 62 · api 104 · web 120 · integración 298. Typecheck limpio; lint 0 errores. Migración `20261206180000_req015_informes` (6 tablas con RLS forzada; revisiones, exportaciones y eventos solo inserción; trigger que impide modificar una versión publicada).
## Criterios de aceptación
| CA | Cobertura |
|---|---|
| CA-01 administrativo por período; totales = registros de origen | Cumple (tareas y expedientes contra la BD; fuentes con fecha de consulta) |
| CA-02 conciliación financiera al corte; presupuesto cero | Cumple (recaudo verificado = suma de origen; ejecución `null` «No aplica») |
| CA-03 operativo filtrado por activo y responsable | Cumple |
| CA-04 borrador con secciones y observaciones; períodos inválidos | Cumple («Período inválido») |
| CA-05 PDF/Excel con corte; sin publicación sin aprobación; programación sin duplicados | Cumple («Aprobación requerida», «No tiene permiso para exportar») |
| CA-06 comparativo equivalente; fuentes faltantes sin inventar | Cumple (variación null sin base; `incompleto`) |
| CA-07 aislamiento, roles, versiones inmutables, auditoría, concurrencia | Cumple (trigger, doble aprobación 201+409, bitácora de consultas financieras y exportaciones) |
## Brechas (pasan a `docs/PENDIENTES-GENERAL.md`)
P-INF-1 a P-INF-5.
