# Especificación · Contratos de proveedores (REQ-010)

## Requisitos
- R1. Un contrato DEBE tener número único por copropiedad, proveedor activo de la misma copropiedad y `fechaFin > fechaInicio`; preaviso opcional entre inicio y fin. Mensajes: "Contrato registrado", "La fecha final debe ser posterior a la inicial".
- R2. Se crea en BORRADOR con un expediente digital de área 03; la versión 1 (snapshot de condiciones) se congela al activar.
- R3. Activar DEBE exigir un documento de categoría «Contrato firmado» con al menos una versión ("Adjunte contrato firmado") y datos obligatorios.
- R4. Las obligaciones recurrentes DEBEN generar una ocurrencia por fecha, sin duplicar aunque se regenere; registrar evidencia y aprobar cumplimiento son acciones distintas (`editar` / `aprobar`; "No tiene permisos para aprobar").
- R5. Las alertas DEBEN calcularse desde fecha final, preaviso, garantías y obligaciones con anticipaciones del contrato; no se duplican y registran resultado (ENVIADA/FALLIDA); una alerta nunca cambia el estado ni renueva.
- R6. La agenda DEBE distinguir VENCIDO / PROXIMO / EN_PLAZO.
- R7. Las novedades son de solo inserción. Un otrosí propuesto queda PENDIENTE; al aprobarse crea versión n+1 con los cambios y conserva los snapshots anteriores.
- R8. Terminar DEBE exigir acta o justificación y, con obligaciones pendientes o garantías vigentes sin revisar, rechazar con "Existen obligaciones pendientes" salvo excepción motivada con permiso `aprobar`.
- R9. Archivar solo contratos TERMINADOS (o borradores) y nada se borra.
- R10. Aislamiento RLS por copropiedad; no miembro recibe 404; todo cambio auditado; fechas «hoy» con `hoyEnBogota()`.
- R11. Valor en `Decimal` (nunca float); el contrato no crea pagos.

## Escenarios
- CA-01 contrato válido → id y número; fechas inválidas 400; duplicado 409.
- CA-02 obligación recurrente → N ocurrencias; evidencia + aprobación → CUMPLIDA; regenerar no duplica.
- CA-03 agenda separa vencidos/próximos; procesar alertas dos veces no duplica y registra FALLIDA si el correo falla.
- CA-04 soportes versionados vía REQ-006; garantías con vigencia propia; descarga sin acceso bloqueada (REQ-006).
- CA-05 otrosí aprobado extiende vigencia y conserva versión 1; terminar con pendientes exige excepción.
- CA-06 tablero y Excel coinciden con los registros.
- CA-07 aislamiento, permisos, auditoría y ciclo completo.
