# Informe de verificación · REQ-017 Reglamento y cumplimiento

Fecha: 2026-12-06 · Resultado: **cumple** CA-01…CA-07 con las brechas `P-REG-1…5` registradas en `docs/PENDIENTES-GENERAL.md`.

| Criterio | Evidencia |
|---|---|
| CA-01 normativa versionada | `reglamento.int.spec.ts` · publica, supera sin perder texto, trigger bloquea artículos fuera de borrador, artículo vigente por fecha |
| CA-02 radicación | REG-0001, idempotencia, expediente confidencial área 04, «Seleccione artículo y versión», consecutivos únicos concurrentes |
| CA-03 debido proceso | «Registre constancia de notificación», «Falta revisión del debido proceso», archivo motivado |
| CA-04 competencia y firmeza | comité/administración no sancionan, «Decisión pendiente de firmeza», recurso, revocatoria, firmeza por término vencido |
| CA-05 compromisos y cierre | semáforo derivado, evidencia obligatoria, «Indique motivo de cierre», sin pendientes |
| CA-06 indicadores | tablero cuadra con el listado; Excel |
| CA-07 permisos y seguridad | área 04, aislamiento RLS (404), solo inserción, auditoría, decisiones simultáneas serializadas |

Pruebas: 16 de integración + 9 unitarias de reglas. Typecheck y lint sin errores en API y shared.
