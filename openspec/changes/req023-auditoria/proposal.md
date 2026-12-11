# Propuesta · REQ-023 Auditoría

Fuente: TodoTask 51 «REQ-023 – Auditoría».

## Intención

Convertir la bitácora que ya existía (`auditoria`, solo inserción, RLS) en un módulo de auditoría integral: eventos clasificados (módulo, tipo de operación, criticidad), trazabilidad de cambios con valores antes/después, consulta con filtros, historial de un registro, informes Excel/PDF, alertas configurables ante operaciones irregulares, verificación de integridad y política de conservación — sin alterar el comportamiento de los 27 archivos que ya llaman `AuditoriaService.registrar*`.

Referencias normativas de contexto: Ley 675 de 2001 y Ley 1581 de 2012 (tratamiento de datos personales: la bitácora guarda IP y nombre del actor, nunca contraseñas, tokens ni credenciales). **Validar con asesoría jurídica de ZULU** el plazo mínimo de conservación (supuesto: 60 meses).

## Alcance

- **23.01 Registro:** accesos, cierres de sesión, intentos fallidos, 403, cambios de roles/permisos, altas e inactivaciones de usuarios, creación/modificación/eliminación lógica/anulación/aprobación, exportaciones y consultas de detalle sensibles (decorador `@AuditarConsulta` en cartera, recaudos y gastos) y de la propia bitácora.
- **23.02 Trazabilidad:** antes/después, usuario, fecha/hora, IP, módulo, copropiedad. Historial por objeto (`objetoTipo`/`objetoId`).
- **23.03 Consulta e informes:** filtros (usuario, módulo, fecha en hora de Bogotá, tipo de operación, criticidad, objeto, texto), paginación por cursor, resumen, Excel y PDF (la exportación queda auditada).
- **23.04 Alertas:** cinco reglas configurables (umbral, ventana, criticidad, activa): accesos fallidos reiterados, accesos no autorizados, operación masiva, modificación sensible, movimiento inusual (anulaciones financieras reiteradas). Detección bajo demanda, idempotente, enganchada también al programador.
- **23.05 Integridad:** huella SHA-256 encadenada por copropiedad, trigger de inmutabilidad (UPDATE/DELETE/TRUNCATE) incluso para el propietario, verificación bajo demanda que detecta contenido alterado, registros eliminados y cola truncada.
- **23.06 Conservación:** política configurable (mínimo 60 meses, por defecto 120). Solo se configura e informa: la aplicación nunca depura la bitácora.

## Decisiones

- **Hash y numeración en la base de datos** (trigger `auditoria_encadenar`, `SECURITY DEFINER`, candado `pg_advisory_xact_lock` por copropiedad): cubre cualquier inserción, no solo las del servicio, y la misma función SQL (`auditoria_calcular_hash`) sirve para verificar. La clasificación se calcula en TypeScript (`clasificarEvento`, `packages/shared`) y entra en la huella.
- **Eventos globales** (login/logout/fallos, sin `condominio_id`): no se duplican por copropiedad; la política RLS de lectura los muestra a las copropiedades donde el actor tiene membresía. Forman su propia cadena global.
- **Histórico:** la migración numera y encadena las filas existentes («génesis» = momento de la migración) y las clasifica con una aproximación SQL (solo en la migración). La huella certifica el contenido desde ese momento, no antes.
- **Permisos (área 01, sin áreas nuevas ni ampliar roles):** `leer` consulta/historial/resumen/alertas/reglas/retención/última verificación · `exportar` informes · `aprobar` procesar y atender alertas, configurar reglas y retención, verificar integridad. Superadmin solo con acceso excepcional (lectura).
- **Sin rol Auditor/Revisoría Fiscal** (P-GEN-1).
