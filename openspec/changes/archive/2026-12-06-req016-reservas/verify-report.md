# Informe de verificación · REQ-016 Reserva de zonas comunes (2026-12-06)
**Resultado: PASA con advertencias** (sin críticos).
## Evidencia
Reglas compartidas `reservas.spec.ts` (8). Integración `test/reservas.int.spec.ts`: 13 pruebas con Postgres real y `zulu_app`. Web `Reservas.test.tsx` (5). Totales: shared 70 · api 104 · web 125 · integración 311. Typecheck limpio; lint sin errores ni avisos. Migración `20261206200000_req016_reservas` (7 tablas con RLS forzada; eventos y novedades solo inserción).
## Criterios de aceptación
| CA | Cobertura |
|---|---|
| CA-01 zona; aforo, horarios y tarifas inválidos | Cumple («Aforo inválido», «Horario inválido», «Duración inválida», «Anticipación inválida», «Tarifa inválida») |
| CA-02 radicar, disponibilidad, sin aprobación simultánea de franjas superpuestas | Cumple (pendientes no garantizan; contiguas válidas; concurrencia 201+409) |
| CA-03 aprobar elegible, rechazar con motivo, historial y confirmación | Cumple |
| CA-04 pago obligatorio sin validar; soporte y referencia | Cumple («Pago pendiente de validación»; validación solo con `aprobar` en área 02; devolución con soporte y sin duplicar cobros) |
| CA-05 reprogramar sin perder la original; bloqueo; cancelación y notificación | Cumple (conflicto al confirmar deja la original; bloqueos no desplazan reservas) |
| CA-06 indicadores concilian con reservas; ocupación sin canceladas | Cumple (3,5 h de 16 h = 21,9 %; canceladas fuera) |
| CA-07 roles, aislamiento, concurrencia, auditoría | Cumple (operaciones y consejo 403, copropiedad B 404, historial inmutable, finalizar solo tras el uso) |
## Brechas
P-RES-1 a P-RES-5 en `docs/PENDIENTES-GENERAL.md`.
