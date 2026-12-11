# Informe de verificación · REQ-023 Auditoría (backend)

Fecha: 2026-12-11 · Resultado: **cumple** el alcance de API con las brechas `P-AUD-1…10` registradas en `docs/PENDIENTES-GENERAL.md`. La pantalla web (agente B) se verifica aparte.

| Criterio | Evidencia |
|---|---|
| Registro clasificado (módulo, tipo, criticidad, IP, antes/después) | `auditoria.int.spec.ts` · login, fallos, 403, consultas sensibles, exportación, reglas, retención; `auditoria-clasificacion.spec.ts` (11) |
| Inmutabilidad (incluso propietario) | UPDATE/DELETE/TRUNCATE rechazados con el rol propietario; `zulu_app` sin privilegios; sin endpoints de escritura |
| Aislamiento RLS | B no ve eventos, alertas, reglas ni retención de A; alerta ajena responde 404; superadmin sin acceso excepcional, 403 |
| Cadena e integridad | `seq` consecutivo + `hash_previo`; inserción múltiple encadenada; detecta contenido alterado, registro eliminado en medio y cola truncada |
| Filtros, historial, paginación, resumen | por usuario/módulo/tipo/criticidad/objeto/texto/fechas; cursor sin repetidos; historial cronológico con antes/después |
| Alertas | idempotentes, atención con nota obligatoria y una sola vez, reglas validadas y auditadas |
| Exportación | xlsx (PK…) y pdf (%PDF), formato inválido 400, evento EXPORTACION |
| Conservación | 120 por defecto, mínimo 60, máximo 600, cambio auditado |
| Sin secretos | `sanitizar.spec.ts` (6) + comprobación de que ningún evento contiene la clave ni el token |
| Migración con datos históricos | Probada en una base con migraciones previas y filas heredadas: numera, encadena, clasifica y la verificación calcula 0 filas rotas |

Pruebas: 31 de integración nuevas (suite completa de integración 364 en verde), 11 unitarias de reglas (shared) y 6 de `sanitizar`. Typecheck y lint sin errores.

Rendimiento medido (Postgres 17 local, 100.000 eventos en una copropiedad, rol de aplicación con RLS): inserción con trigger ≈ 31 µs por fila; listado paginado y conteo acotado < 1 ms (índices por copropiedad, módulo, criticidad, objeto y actor); agregación de 30 días ≈ 40 ms.

## Brechas

Ver `docs/PENDIENTES-GENERAL.md` (sección REQ-023): `P-AUD-1` mínimo de conservación y depuración · `P-AUD-2` rol Auditor y visibilidad del área 01 · `P-AUD-3` anclaje externo de la cadena · `P-AUD-4` cobertura de consultas · `P-AUD-5` alcance de las alertas · `P-AUD-6` eventos globales y datos personales · `P-AUD-7` candado por copropiedad · `P-AUD-8` histórico · `P-AUD-9` exportación · `P-AUD-10` E2E y producción.
