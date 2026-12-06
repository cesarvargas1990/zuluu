# Informe de verificación · REQ-012 Tareas y alertas (2026-12-06)

**Resultado: PASA con advertencias** (sin críticos).

## Evidencia
- Reglas compartidas (`tareas.ts`): 13 pruebas unitarias. Integración `test/tareas.int.spec.ts`: 18 pruebas con Postgres real y `zulu_app`. Web `Tareas.test.tsx`: 5 pruebas.
- Migración `20261206140000_req012_tareas_alertas` (5 tablas con RLS forzada; `tarea_evento` solo inserción).

## Criterios de aceptación
| CA | Cobertura | Prueba |
|---|---|---|
| CA-01 crear válida; rechazar fechas incoherentes/responsable ausente | Cumple | creación y validación (fecha, responsable ajeno 404, prioridad inválida, idempotencia por origen) |
| CA-02 reasignar/reprogramar conservando valores y motivo | Cumple | exige «Indique motivo del cambio», conserva original, historial con anterior/nuevo |
| CA-03 semáforo (4 d verde, 3 y 0 amarillo, −1 rojo, azul, gris) y alertas sin duplicados | Cumple | integración + unitarias; umbral configurable; fallo→reintento→sin duplicado; escalamiento al supervisor |
| CA-04 avance 0–100, evidencia, reapertura | Cumple | rango, «Evidencia requerida», cierre, reapertura con motivo, validación por supervisor, oportuno con fecha original |
| CA-05 una instancia por ocurrencia, calendario, vínculo a origen | Cumple | generar dos veces y en concurrencia → 4 instancias; calendario; origen+referencia únicos |
| CA-06 filtros y exportación autorizada; cierre oportuno | Cumple | filtros, Excel con `exportar` y solo registros visibles, tablero |
| CA-07 permisos, aislamiento, concurrencia, auditoría, reintentos | Cumple | responsable ve solo lo suyo, doble cierre 201+409, RLS A/B, historial no modificable, eventos de auditoría |

## Brechas (pasan a `docs/PENDIENTES-GENERAL.md`)
- **P-TAR-1** La matriz de permisos y los umbrales (3 días, escalamiento 1 día), canales, frecuencia de recordatorios y si el cierre exige validación son propuestas: ZULU debe validarlos. Tareas en días calendario (no hábiles).
- **P-TAR-2** Alertas solo por correo y por botón «Procesar alertas» (sin cron/WhatsApp; ver P-GEN-5); no hay bandeja de notificaciones en la aplicación.
- **P-TAR-3** Sin creación automática de tareas desde jurídico/PQRS/contratos/gastos: el módulo expone la creación idempotente por (origen, referencia) pero los módulos no la invocan todavía; los plazos legales de origen no se modifican.
- **P-TAR-4** Sin rol Auditor; el Consejo accede con rol de responsable pero no ve tareas ajenas (sin `leer` en el área 01). Calendario es una lista por día (sin vista mensual gráfica). Sin recorrido autenticado en producción ni E2E.
