# Propuesta · REQ-016 Reserva de zonas comunes

Fuente: `~/Documents/zuluu/REQ-016_ZULU_Mockup_Reservas/REQ-016_ZULU_Reservas_TodoTask.docx` + maqueta HTML del mismo directorio.

## Intención

Centralizar la disponibilidad y autorización de espacios comunes de la copropiedad: catálogo de zonas, calendario, solicitudes con radicado único, bandeja de autorizaciones, control de cobros y depósitos, bloqueos por mantenimiento u otros motivos, reprogramaciones con historial, notificaciones y tablero de ocupación — evitando cruces de horario y garantizando el cumplimiento de condiciones de uso.

## Alcance (16.01–16.07)

- **16.01 Configuración de zonas:** nombre, capacidad, horario habilitado, duración mínima/máxima, anticipación, tarifa, depósito, reglas de uso y estado (activa/inactiva). Entregable: catálogo de zonas.
- **16.02 Disponibilidad y solicitudes:** consultar calendario por zona, registrar inmueble, solicitante, asistentes, franja horaria y aceptación de condiciones. Entregable: calendario y formulario de solicitud.
- **16.03 Autorizaciones:** revisar elegibilidad, requisitos y disponibilidad; aprobar o rechazar con motivo; emitir confirmación. Entregable: bandeja de autorizaciones.
- **16.04 Pagos y soportes:** registrar referencias de cobro y depósito con soporte; validación financiera por finanzas cuando aplique; devolución con soporte. Entregable: control financiero de reservas.
- **16.05 Cambios y notificaciones:** cancelar o reprogramar, bloquear franjas, notificar decisiones, recordar reservas próximas y registrar novedades de uso. Entregable: agenda, bloqueos y novedades.
- **16.06 Integraciones e indicadores:** vincular inmueble, solicitante, orden de mantenimiento opcional; medir ocupación efectiva, solicitudes y cancelaciones por período. Entregable: tablero e historial.
- **16.07 Permisos y auditoría:** acceso por rol y copropiedad; historial append-only; pruebas de concurrencia y aislamiento. Entregable: bitácora y pruebas CA-07.

## Decisiones (propuestas; validar con ZULU)

- **Permisos área 01** (Administración): `leer` consulta zonas, calendario y reservas · `crear` radica solicitudes (registradas por la administración en nombre de unidad/propietario) · `editar` configura zonas, bloqueos, reprograma, cancela, finaliza y registra novedades · `aprobar` autoriza/rechaza y confirma reprogramaciones · `exportar` Excel. **No hay portal de residentes ni rol Portería** en esta entrega: la administración registra y consulta en nombre del inmueble.
- **Validación financiera:** registrar cobro/depósito con soporte exige permisos de área 01 (`crear`/`editar`); **validar o rechazar** el pago exige `aprobar` en el área **02** (Finanzas / contadora). La autorización de la reserva exige pagos en estado `VALIDADO` si la zona tiene tarifa o depósito obligatorio («Pago pendiente de validación»).
- **Autorización con concurrencia:** al autorizar se bloquea la zona (`SELECT … FOR UPDATE`), se verifican cruces con reservas `AUTORIZADA` y bloqueos vigentes; franjas **contiguas** (fin = inicio del vecino) son válidas. Dos aprobaciones simultáneas de la misma franja: una prospera y la otra recibe conflicto («Franja no disponible»).
- **Reprogramación:** la reserva original permanece vigente hasta confirmar la nueva franja; si hay conflicto no se pierde la reserva ni su estado. Confirmar la reprogramación exige `aprobar` en área 01.
- **Bloqueos:** origen `MANTENIMIENTO`, `INSTITUCIONAL` u `OTRO`; vínculo opcional a orden de mantenimiento (REQ-014). Los bloqueos **no desplazan** reservas ya autorizadas: al crear un bloqueo que intersecta una autorizada → rechazo («Franja no disponible»); la administración debe cancelar o reprogramar explícitamente.
- **Finalización:** solo después del fin de la franja (`fin <= ahora` en hora Bogotá). Rechazo y cancelación exigen motivo («Indique el motivo»).
- **Ocupación efectiva:** horas de reservas `AUTORIZADA` o `FINALIZADA` / horas habilitadas de la zona en el período; **excluye canceladas y rechazadas**.
- **Notificaciones y recordatorios:** `POST /reservas/notificaciones/procesar` (sin cron); idempotentes por (reserva, evento, destinatario); fallidas se reintentan (patrón contratos/tareas).
- **RN-06 pendientes de política:** anticipación, elegibilidad, cancelación y restricciones por cartera quedan configurables pero **no se imponen restricciones por cartera** sin política validada por ZULU.

## Fuera de alcance (esta entrega)

Portal de residentes o autogestión, rol Portería, cobro automático en cartera/recaudos, cron automático de recordatorios, integración WhatsApp/SMS, pago en línea, política de conservación de soportes (pendiente ZULU).

## Dependencias

Propietarios, residentes e inmuebles (datos maestros), usuarios y membresías, REQ-003/004 (cartera/recaudos — solo referencia futura de restricciones), REQ-006 (documentos para soportes de pago y devolución), REQ-012 (tareas — alertas derivadas opcionales), REQ-014 (mantenimiento — bloqueos vinculados a OT), REQ-015 (informes — indicadores de ocupación).

## Riesgos y reversión

Migración solo agrega tablas `res_*` con políticas RLS. Reversión: redeploy anterior; tablas quedan sin uso. Pendiente validar con ZULU: catálogo de zonas reservables, horarios y aforos, tarifas y depósitos, reglas de cancelación, canales de notificación y responsables de autorización.