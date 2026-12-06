# Especificación · Reserva de zonas comunes (REQ-016)

## Requisitos

### Requisito: Zonas reservables (RN-01, CA-01)

Cada zona tiene nombre único por copropiedad, capacidad, horario habilitado, duración mínima/máxima, anticipación, tarifa y depósito opcionales, reglas y estado. El sistema DEBE rechazar capacidad inválida, horarios inconsistentes, duración mínima mayor que máxima o tarifas/depósitos negativos. Zona inactiva no admite nuevas solicitudes.

### Requisito: Radicación y franja (RN-01, CA-02)

Toda reserva identifica copropiedad, zona, inmueble, solicitante, franja (`inicio`, `fin`) en hora local America/Bogota, asistentes y aceptación de condiciones. El sistema DEBE rechazar inicio ≥ fin, aforo > capacidad («Aforo excedido»), franja fuera del horario habilitado («Fuera del horario permitido») o anticipación insuficiente. Código `RES-NNNN` único por copropiedad; `clave_idempotencia` evita duplicados en reintentos. Radicar con éxito muestra «Solicitud radicada».

Las solicitudes `PENDIENTE` no garantizan disponibilidad.

### Requisito: Disponibilidad y autorización (RN-02, CA-02, CA-03)

Al autorizar, el sistema DEBE bloquear la zona en transacción, verificar cruces con reservas `AUTORIZADA` y bloqueos vigentes. Franjas contiguas (fin de una = inicio de otra) son válidas; solapamiento estricto → «Franja no disponible». Dos autorizaciones simultáneas de la misma franja: una prospera y la otra recibe conflicto (409). Autorización exitosa emite «Reserva autorizada» y deja evento en historial.

Rechazar exige motivo («Indique el motivo») y transiciona a `RECHAZADA`.

### Requisito: Estados (RN-03)

Estados: `PENDIENTE` → `AUTORIZADA` | `RECHAZADA`; `AUTORIZADA` → `CANCELADA` | `FINALIZADA`; reprogramación confirmada actualiza franja conservando historial. Cancelar y rechazar exigen motivo. Finalizar solo cuando `fin` ya pasó (hora Bogotá); antes → rechazo.

### Requisito: Pagos y validación financiera (RN-04, CA-04)

Si la zona tiene tarifa o depósito obligatorio (> 0), autorizar exige un `res_pago` de tipo `COBRO` y/o `DEPOSITO` en estado `VALIDADO` por quien tenga `aprobar` en área **02**. Pago pendiente o rechazado → «Pago pendiente de validación». Un solo registro por (reserva, tipo); no duplicar cobros. Devolución de depósito exige soporte documental y pasa a `DEVUELTO` con validación financiera.

### Requisito: Reprogramación y bloqueos (RN-05, CA-05)

Reprogramar registra propuesta (`propuesta_inicio`, `propuesta_fin`, motivo); la reserva original permanece vigente hasta `confirmar-reprogramacion`. Si la nueva franja tiene conflicto, la propuesta falla sin alterar la franja autorizada. Confirmar exige `aprobar` en área 01.

Crear bloqueo que intersecta una reserva `AUTORIZADA` → «Franja no disponible» (no desplaza automáticamente). Bloqueo con origen `MANTENIMIENTO` puede vincular `mant_orden_id`. Cancelar reserva autorizada exige motivo y dispara notificación idempotente.

### Requisito: Notificaciones y políticas (RN-06)

Notificaciones únicas por (reserva, evento, destinatario); procesamiento por botón sin cron; fallidas se reintentan. Reglas de anticipación, elegibilidad y cancelación configurables en zona. No imponer restricciones por cartera sin política validada por ZULU.

### Requisito: Indicadores (CA-06)

Ocupación efectiva = suma de horas de reservas `AUTORIZADA` o `FINALIZADA` / horas habilitadas de la zona en el período; excluye `CANCELADA` y `RECHAZADA`. Tablero concilia conteos con el origen; filtros por zona y período.

### Requisito: Permisos y acceso (CA-07)

Área **01**: `leer` consulta · `crear` radica solicitudes (administración en nombre de unidad/propietario) · `editar` configura zonas/bloqueos, reprograma, cancela, finaliza y registra novedades · `aprobar` autoriza/rechaza y confirma reprogramaciones · `exportar` Excel. Sin portal de residentes ni rol Portería. Validación de pagos: `aprobar` en área **02**.

### Requisito: Seguridad (CA-07)

RLS por `condominio_id`. `res_evento` y `res_novedad` sin `UPDATE` ni `DELETE` para `zulu_app`. Mutaciones de reserva con `SELECT … FOR UPDATE`. Aislamiento entre copropiedades → 404 genérico. Soportes protegidos vía REQ-006. Decisiones y consultas sensibles en auditoría append-only.

## Escenarios de aceptación

- **CA-01** Dado parámetros de zona inválidos (aforo 0, horario vacío, tarifa negativa), cuando se configura o actualiza la zona, entonces el sistema rechaza con validación y no persiste valores inconsistentes; zona válida queda en catálogo.
- **CA-02** Dado dos solicitudes pendientes para franjas superpuestas, cuando se autoriza la primera, entonces la segunda no puede autorizarse y recibe «Franja no disponible»; el calendario muestra la franja ocupada para autorizadas y pendientes distinguibles.
- **CA-03** Dado solicitud elegible sin conflicto, cuando se autoriza, entonces pasa a `AUTORIZADA`, emite «Reserva autorizada», registra evento y notificación; rechazar sin motivo falla con «Indique el motivo».
- **CA-04** Dado zona con tarifa y depósito obligatorios, cuando el pago no está `VALIDADO`, autorizar falla con «Pago pendiente de validación»; tras validación por área 02, autorizar prospera; devolución sin soporte se rechaza.
- **CA-05** Dado reserva autorizada, cuando se propone reprogramación a franja ocupada, entonces la original sigue vigente; al bloquear franja libre sin cruce con autorizadas el bloqueo se crea; cancelar con motivo notifica y registra evento.
- **CA-06** Dado reservas autorizadas, finalizadas y canceladas en un período, cuando se consulta ocupación, entonces el porcentaje excluye canceladas/rechazadas y cuadra con horas habilitadas de la zona.
- **CA-07** Dado usuarios de distintos roles y copropiedades, cuando operan y consultan, entonces permisos de área 01/02 se respetan, otra copropiedad no accede, autorización concurrente serializa correctamente y eventos/novedades son append-only.

## Mensajes del sistema

«Franja no disponible» · «Aforo excedido» · «Fuera del horario permitido» · «Pago pendiente de validación» · «Solicitud radicada» · «Reserva autorizada» · «Indique el motivo»