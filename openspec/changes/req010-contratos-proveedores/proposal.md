# Propuesta REQ-010 · Contratos de proveedores (TT-38)

## Intención
Centralizar los contratos de bienes y servicios de la copropiedad: ficha, obligaciones con ocurrencias, agenda de vencimientos con alertas, soportes, otrosíes/novedades y cierre, sin duplicar registros financieros.

## Alcance
- 10.01 Directorio mínimo de **proveedores** (no existía en el sistema; la especificación lo da por existente) y contratos con número único, valor `Decimal`, fechas coherentes, supervisor y condiciones de pago.
- 10.02 Obligaciones de ambas partes con frecuencia; cada ocurrencia es independiente (única por obligación+fecha), con evidencia y aprobación de cumplimiento por otra acción (`aprobar`).
- 10.03 Agenda (contrato, preaviso, garantías, obligaciones) y alertas configurables por contrato (propuesta 60/30/15/7), idempotentes y con resultado de envío. Nunca renuevan solos.
- 10.04 Soportes = REQ-006 (`expediente_digital` área 03, versiones y acceso). Activar exige un documento «Contrato firmado». Garantías/pólizas con vigencia propia.
- 10.05 Novedades inmutables; otrosí aprobado crea nueva versión (snapshot) y actualiza vigencia/valor sin perder historial; terminación con revisión de pendientes y excepción autorizada.
- 10.06 Tablero, listado Excel, vínculo opcional a expediente jurídico. Finanzas es la fuente de pagos: el contrato no genera pagos.
- 10.07 RLS, permisos área 03, auditoría y pruebas.

## Fuera de alcance
Escalamiento automático de pendientes, ejecución programada (cron) de alertas (se dispara con `POST /contratos/alertas/procesar`), renovación automática, integración con pagos/presupuesto (no existe vínculo en finanzas), política de retención, acceso del Consejo/auditor (la matriz no les da área 03).

## Riesgos y reversión
Migración solo agrega objetos nuevos. Reversión: redeploy del código anterior; tablas quedan sin uso. Anticipaciones, categorías y reglas de renovación/liquidación son propuesta a validar con ZULU.
