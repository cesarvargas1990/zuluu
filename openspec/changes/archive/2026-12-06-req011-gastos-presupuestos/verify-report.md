# Informe de verificación · REQ-011 Gastos y presupuestos (2026-12-06)

**Resultado: PASA con advertencias** (sin críticos). Implementado y probado en local; **no desplegado**.

## Evidencia
- `pnpm typecheck` limpio · `pnpm lint` 0 errores (4 avisos previos) · `pnpm test`: shared 35, api 104 (incluye 8 de reglas de dinero), web 104 (6 nuevas).
- Integración completa: 227 pruebas pasan; `test/gastos.int.spec.ts` = 23 pruebas contra Postgres real con `zulu_app` y RLS.
- Migración `20261206120000_req011_gastos_presupuestos` (7 tablas, RLS forzada, `gasto_autorizacion` y `gasto_movimiento` sin UPDATE/DELETE para la app).

## Criterios de aceptación
| CA | Cobertura | Prueba |
|---|---|---|
| CA-01 vigencia, rubros, consolidación, códigos únicos | Cumple | «presupuesto y rubros» (jerarquía, duplicados 409, padre con valor, consolidado sin duplicar raíz/hijos); unitarias `consolidarRubros` |
| CA-02 solicitud con rubro, concepto, importe>0, responsable, soporte | Cumple | «solicitudes» (importe 0/negativo 400, responsable ajeno 404, «Adjunte soporte», idempotencia, expediente área 02) |
| CA-03 aprobación en servidor, concurrencia, motivo de rechazo | Cumple | «autorización» (no autoaprobación 403, rechazo sin motivo 400, saldo insuficiente, **dos aprobaciones concurrentes: 201+409**, niveles por rol y orden) |
| CA-04 10 M / 3 M / 1 M → 2 M, 1 M, 7 M | Cumple | integración E1 + unitaria `calcularSaldos` |
| CA-05 traslado conserva total, historial, no reducir bajo compromisos | Cumple | «modificaciones» (traslado, adición, reducción 409, aprobación revalida saldo) |
| CA-06 reportes concilian, exportación con permiso, integraciones idempotentes | Cumple | tablero/alertas 80-95 %, conciliación, Excel con `exportar` + auditoría, claves de idempotencia, contrato/proveedor REQ-010 |
| CA-07 aislamiento, segregación, reversos, cierre, auditoría | Cumple | aislamiento A/B, permisos por rol, reverso único con historial, cierre con tratamiento, solo-inserción por SQL, eventos de auditoría |

## Advertencias / brechas (pasan a `docs/PENDIENTES-GENERAL.md`)
- **P-GAS-1** Matriz de niveles: sin niveles basta una aprobación de quien tenga `aprobar` (supuesto). ZULU debe definir montos, rubros y aprobadores; el Consejo no tiene área 02 en la matriz de permisos, por lo que no puede aprobar en el sistema todavía.
- **P-GAS-2** Base contable de ejecución (causación vs. pago) sin definir (RN-06): la ejecución es un registro manual con referencia; sin vínculo a pagos/cuentas por pagar. Fondos restringidos, impuestos y anticipos no modelados.
- **P-GAS-3** Alertas 80 %/95 % solo visibles en el tablero (sin correo ni cron).
- **P-GAS-4** Soportes de modificaciones presupuestales: solo motivo; sin documento versionado propio. El soporte de solicitudes sí usa REQ-006 (≥1 documento con versión).
- **P-GAS-5** Cierre: único tratamiento `LIBERAR`; sin arrastre a la vigencia siguiente ni presupuesto por versiones (el inicial aprobado es inmutable, los cambios van por modificaciones).
- **P-GAS-6** Sin rol Auditor (HU-11.07); la consulta de historial usa `leer`. Sin recorrido autenticado en producción ni E2E.
- Solicitud: responsable debe tener membresía activa; cancelar exige `editar` (la asistente no puede retirar su propia solicitud).
