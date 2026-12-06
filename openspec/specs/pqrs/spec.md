# Especificación · PQRS (REQ-009)

## Requisitos
- R1. El sistema DEBE radicar un caso con tipo, asunto, descripción y solicitante, asignar consecutivo `PQRS-NNNN` por copropiedad y devolver un código de seguimiento una sola vez (se guarda solo su hash).
- R2. Radicar dos veces con la misma `claveIdempotencia` DEBE devolver el mismo caso sin crear otro.
- R3. El plazo (`fechaVencimiento`) DEBE calcularse solo con una configuración aprobada vigente para el tipo; sin ella el caso queda sin plazo y se advierte.
- R4. Asignar/reasignar DEBE exigir permiso `aprobar`, un responsable miembro activo de la copropiedad, registrar historial y NO reiniciar plazo.
- R5. Las actuaciones DEBEN ser inmutables (solo inserción).
- R6. Una respuesta DEBE guardarse versionada; si el canal CORREO falla queda `FALLIDA`, el caso NO pasa a RESPONDIDA y se informa "No se pudo enviar la respuesta".
- R7. Cerrar DEBE exigir responsable, una respuesta ENVIADA/REGISTRADA y evidencia de comunicación; de lo contrario "Registre la evidencia de comunicación antes de cerrar".
- R8. La consulta pública DEBE exigir radicado + código, responder 404 genérico ante cualquier fallo y estar limitada por IP; NO expone datos personales ni notas internas.
- R9. Aislamiento por RLS entre copropiedades; no miembro recibe 404.
- R10. Todo cambio DEBE auditarse. Fechas "de hoy" con `hoyEnBogota()`.
- R11. Clasificación de vencimiento: SIN_PLAZO | VENCIDO | PROXIMO (≤3 días hábiles) | EN_PLAZO; cerrados no vencen.

## Escenarios
- CA-01 Dado campos válidos, cuando se radica, entonces "Solicitud radicada correctamente", consecutivo y código.
- CA-02 Dado campos faltantes, entonces 400 "Complete los campos obligatorios".
- CA-03 Dado un tipo sin configuración aprobada, entonces el caso queda SIN_PLAZO.
- CA-04 Dado un caso asignado, cuando se reasigna, entonces conserva `fechaVencimiento` y hay dos asignaciones en historial.
- CA-05 Dado envío fallido, entonces respuesta FALLIDA y caso sin RESPONDIDA; reintento crea versión 2.
- CA-06 Dado cierre sin evidencia, entonces 400; con evidencia y respuesta, CERRADA.
- CA-07 Dado otra copropiedad, entonces no ve ni afecta casos; consulta pública con código errado → 404.
