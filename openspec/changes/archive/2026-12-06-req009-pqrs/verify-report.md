# Informe de verificación REQ-009

Resultado local: typecheck, lint (0 errores), unit (shared 23, api 96, web 92) e integración (184) en verde.

| Requisito | Evidencia |
|---|---|
| R1 radicación, consecutivo, código con hash | `pqrs.int.spec.ts` · radicación |
| R2 idempotencia (también en paralelo) | idem · 3 peticiones simultáneas → 1 caso |
| R3 plazo solo con configuración aprobada | plazos (CA-03); festivos |
| R4 asignación/reasignación sin reiniciar plazo | asignación (CA-04) |
| R5 actuaciones inmutables | DELETE como `zulu_app` rechazado |
| R6 respuesta fallida/versiones | CA-05 |
| R7 cierre con respuesta, evidencia y responsable | CA-06 |
| R8 consulta pública | 404 genérico idéntico; sin datos personales; `@Throttle` |
| R9 aislamiento | CA-07 |
| R10 auditoría | eventos verificados en pruebas |
| R11 clasificación | `pqrs.spec.ts` |

## Brechas / decisiones a validar con ZULU
- Plazos y festivos son configuración de la copropiedad: no se precarga ningún término legal; ZULU debe aprobar valores.
- Sin formulario público de radicación ni adjuntos propios (se reutiliza REQ-006, expediente área 08, solo enlace).
- Matriz de permisos área 08 sin cambios (ADMINISTRADORA todo; ASISTENTE leer/crear/editar). Asignar, plazos, festivos y anular exigen `aprobar` (solo administradora).
- El código de seguimiento se muestra una única vez; si se pierde, no se puede recuperar (solo su hash).
- No hay notificación automática de vencimientos por correo (solo tablero/semáforo).
