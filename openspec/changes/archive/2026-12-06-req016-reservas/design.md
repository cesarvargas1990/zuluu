# Diseño · REQ-016 Reserva de zonas comunes

## Modelo (RLS)

Todas las tablas con `condominio_id`, política `<tabla>_tenant` FORCE y grants mínimos (`zulu_app` sin `DELETE` en historial).

- **`res_zona`** — nombre único por copropiedad, capacidad (entero ≥ 1), horario habilitado (JSON: días + franjas), duración mínima/máxima (minutos), anticipación mínima (minutos), tarifa (`Decimal`, opcional), depósito (`Decimal`, opcional), reglas (texto), estado (`ACTIVA` | `INACTIVA`).
- **`res_reserva`** — radicado `RES-0001` (candado `pg_advisory_xact_lock` por copropiedad), `clave_idempotencia` única, `zona_id`, `inmueble_id`, `solicitante_id` (usuario o propietario según modelo existente), `inicio`/`fin` (`timestamptz`, calculados en zona America/Bogota), `asistentes` (entero), `acepto_condiciones`, estado (`PENDIENTE` | `AUTORIZADA` | `RECHAZADA` | `CANCELADA` | `FINALIZADA`), `motivo` (rechazo/cancelación), `version` (incrementa en cambios estructurales), campos de **reprogramación propuesta** (`propuesta_inicio`, `propuesta_fin`, `propuesta_motivo`, `propuesta_por`) mientras no se confirma.
- **`res_bloqueo`** — `zona_id`, `inicio`/`fin`, `motivo`, origen (`MANTENIMIENTO` | `INSTITUCIONAL` | `OTRO`), `mant_orden_id` opcional (FK mantenimiento), creado por.
- **`res_pago`** — por reserva: tipo único (`COBRO` | `DEPOSITO`) por reserva; `referencia`, `importe` (`Decimal`), estado (`PENDIENTE` | `VALIDADO` | `RECHAZADO` | `DEVUELTO`), soporte vía expediente digital (REQ-006, área 01); validación por usuario área 02.
- **`res_evento`** — historial append-only por reserva (actor, fecha, acción, valores anteriores/nuevos JSON).
- **`res_novedad`** — novedades de uso append-only (reserva, texto, actor, fecha).
- **`res_notificacion`** — única por `(reserva_id, evento, destinatario_id)`; estado `PENDIENTE` | `ENVIADA` | `FALLIDA`; intentos; evento ∈ {`RADICADA`, `AUTORIZADA`, `RECHAZADA`, `CANCELADA`, `REPROGRAMADA`, `RECORDATORIO`, …}.

**Grants:** `res_evento`, `res_novedad` solo `SELECT` + `INSERT` para `zulu_app`.

## Reglas puras

`packages/shared/src/reservas.ts`:

- `validarFranja` (RN-01): inicio < fin; duración dentro de mín/máx de la zona; asistentes ≤ capacidad → «Aforo excedido»; inicio dentro del horario habilitado → «Fuera del horario permitido»; anticipación mínima respecto a `hoyEnBogota()`.
- `franjasSeCruzan` / `franjasContiguas`: cruces estrictos inválidos; contiguos válidos (RN-02).
- `evaluarTransicionReserva` (RN-03): rechazo/cancelación exigen motivo; finalizar solo si `fin <= ahora`.
- `exigePagosValidados` (RN-04): si tarifa/depósito > 0, autorizar exige `VALIDADO` en cada pago obligatorio → «Pago pendiente de validación».
- `reprogramacionActiva`: mientras haya propuesta pendiente, la franja vigente sigue siendo la original (RN-05).
- `ocupacionEfectiva` (RN-06, CA-06): suma horas autorizadas/finalizadas / horas habilitadas; excluye canceladas y rechazadas.
- `notificacionesDebidas`: qué eventos disparan recordatorio según anticipación configurada.

Tras cambiar reglas: `pnpm --filter @zulu/shared build`.

## API

`apps/api/src/reservas/` bajo `/api/v1/reservas`:

| Permiso | Endpoints (propuesta) |
|---------|----------------------|
| `leer` | `GET zonas`, `GET calendario`, `GET reservas`, `GET reservas/:id`, tablero/indicadores |
| `crear` | `POST zonas` (borrador), `POST reservas` (radicar solicitud con idempotencia) |
| `editar` | `PATCH zonas`, `POST bloqueos`, `POST reservas/:id/reprogramar`, `POST reservas/:id/cancelar`, `POST reservas/:id/finalizar`, `POST reservas/:id/novedades`, `POST reservas/:id/pagos` (registrar referencia/soporte) |
| `aprobar` | `POST reservas/:id/autorizar`, `POST reservas/:id/rechazar`, `POST reservas/:id/confirmar-reprogramacion`, `POST notificaciones/procesar` |
| `exportar` | `GET reservas/exportar` (Excel) |

**Finanzas (área 02):** `POST reservas/:id/pagos/:pagoId/validar`, `…/rechazar`, `…/devolver` con `@RequierePermiso('02', 'aprobar')` y soporte obligatorio en devolución.

**Autorizar** (transacción): `SELECT … FOR UPDATE` de `res_zona` + verificación de cruces con reservas `AUTORIZADA` y `res_bloqueo` activos; validar pagos si aplica; transición a `AUTORIZADA`; evento + notificación.

**Reprogramar:** crea propuesta; **confirmar** valida disponibilidad de la nueva franja sin liberar la original hasta confirmación exitosa.

**Bloqueo:** rechaza si intersecta reserva `AUTORIZADA` sin gestión previa («Franja no disponible»).

**Consecutivo:** `RES-NNNN` con `pg_advisory_xact_lock` por copropiedad (mismo patrón que `TAR-`, `OT-`).

**Notificaciones:** `POST /reservas/notificaciones/procesar` evalúa recordatorios y reintenta fallidas; envío fuera de la transacción (patrón contratos/tareas).

**Auditoría:** `reserva.radicada`, `reserva.autorizada`, `reserva.rechazada`, `reserva.cancelada`, `reserva.reprogramada`, `reserva.finalizada`, `reserva.pago_registrado`, `reserva.pago_validado`, `zona.configurada`, `bloqueo.creado`, `reserva.notificacion_enviada|fallida`.

## Permisos

Área **01** para operación administrativa de reservas. Validación financiera de pagos: área **02** `aprobar`. Sin excepciones por responsable de reserva (a diferencia de tareas/mantenimiento): todo pasa por permisos de área.

## Web (pendiente implementación)

Rutas propuestas: `/reservas` (tablero, catálogo de zonas, calendario, bandeja de autorizaciones, bloqueos, pagos) y `/reservas/:reservaId` (detalle, historial, novedades). Menú en área 01 según matriz de permisos.

## Pruebas

- Unitarias: `packages/shared/src/reservas.spec.ts` (franjas, transiciones, ocupación, pagos obligatorios).
- Integración: `apps/api/test/reservas.int.spec.ts` — CA-01…CA-07 (configuración, radicación, autorización concurrente, pagos, reprogramación, indicadores, RLS y auditoría).