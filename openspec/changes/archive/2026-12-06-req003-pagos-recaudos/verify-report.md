# Informe de verificación · REQ-003 Recaudos (2026-12-06)

**Resultado: PASA con advertencias** (sin críticos).

## Evidencia

- Reglas (`recaudos.reglas.ts`): 42 pruebas unitarias (parseo de valores colombianos, fechas, imputación, tipos de archivo).
- Integración `test/recaudos.int.spec.ts`: 30 pruebas con Postgres real y `zulu_app` (CA-01 a CA-09, aislamiento A/B, permisos, soportes, importación Excel).
- Comando ejecutado: `cd apps/api && npx dotenv -e ../../.env -- vitest run --config vitest.integration.config.ts test/recaudos` → 30/30 en verde.
- Unit API: `pnpm --filter @zulu/api test` → 104/104 en verde (incluye reglas de recaudos).

## Criterios de aceptación

| CA | Cobertura | Prueba |
|---|---|---|
| CA-01 registro válido con soporte | Cumple | PENDIENTE, `RC-0001`, SHA-256, evento `recaudo.registrado` |
| CA-02 duplicados con confirmación | Cumple | 409 + `confirmarDuplicado`; distinto valor/referencia/unidad no duplica |
| CA-03 pagos por identificar | Cumple | sin unidad → bandeja; verificar 409; asignar con `editar` |
| CA-04 abono parcial | Cumple | saldo pendiente en obligación |
| CA-05 excedente / saldo a favor | Cumple | cálculo consistente al consultar |
| CA-06 anulación con motivo | Cumple | conserva imputaciones; verificado no se modifica; sin DELETE |
| CA-07 permisos asistente | Cumple | 403 verificar/anular/modificar/exportar |
| CA-08 importación Excel | Cumple | previsualiza errores/duplicados; solo crea al confirmar |
| CA-09 detalle e historial | Cumple | imputaciones, soporte, auditoría con nombre; filtros |
| Aislamiento condominios | Cumple | B no lista ni opera sobre pagos de A (404) |

## Brechas (pasan a `docs/PENDIENTES-GENERAL.md`)

- **P-REC-2** Validación de ZULU del flujo de verificación/anulación, importación Excel y supuestos de la tabla en `proposal.md` (quién verifica, medios, orden de imputación manual, anticipos).
- Sin pruebas E2E de Playwright del módulo (solo integración API).
- Soportes en bytea en la base (mismo patrón que documentos de propietarios); límite 10 MB.
- Imputación manual sin orden automático; integración con cartera (REQ-004) reduce saldo de obligaciones coincidentes al verificar.
- Sin pasarela, conciliación bancaria ni contabilidad (excluido por diseño).