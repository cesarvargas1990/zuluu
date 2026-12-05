# Diseño REQ-009

## Modelo (todas con `condominio_id`, RLS `<tabla>_tenant`, FORCE, GRANT mínimo a `zulu_app`)
- `pqrs_caso`: numero (único por copropiedad), tipo, canal, asunto, descripcion, solicitante_nombre/correo/telefono, unidad_id?, propietario_id?, prioridad, estado (RADICADA, EN_GESTION, RESPONDIDA, CERRADA, ANULADA), fecha_radicacion, plazo_dias?, fecha_vencimiento?, responsable_id?, clave_idempotencia (único), codigo_hash, expediente_digital_id (REQ-006, área 08), evidencia_cierre, fecha_cierre, cerrado_por.
- `pqrs_asignacion` (insert-only; `fin` se cierra al reasignar): caso, responsable_id, inicio, fin, motivo.
- `pqrs_actuacion` (insert-only): caso, tipo, descripcion, autor_id.
- `pqrs_respuesta` (insert-only salvo estado de envío vía nueva versión): caso, version, canal (CORREO|FISICO|PRESENCIAL), contenido, estado (ENVIADA|FALLIDA|REGISTRADA), evidencia, autor_id.
- `pqrs_plazo_config`: tipo, dias, dias_habiles, aprobado_por NOT NULL, vigente_desde, activo.
- `pqrs_festivo`: fecha única por copropiedad, nombre.

## Reglas puras (`packages/shared/src/pqrs.ts`)
`codigoPqrs`, `evaluarTransicionPqrs`, `sumarDiasHabiles(fecha, n, festivos)`, `clasificarVencimientoPqrs(venc, hoy, estado, festivos)`, `generarCodigoSeguimiento` (en API), catálogos.

## API `/pqrs` (permisos área 08)
leer: tablero, listar, detalle. crear: radicar. editar: actuaciones, responder, cerrar, anular(requiere aprobar). aprobar: asignar, plazos, festivos. exportar: Excel. Público: `GET /publico/pqrs/:condominioId/:radicado?codigo=` con `@Throttle`.
Consecutivo con `pg_advisory_xact_lock` + MAX+1. Correo vía `Mailer`; fallo capturado → respuesta FALLIDA.

## Auditoría
`pqrs.radicada`, `pqrs.asignada`, `pqrs.respondida`, `pqrs.respuesta_fallida`, `pqrs.cerrada`, `pqrs.anulada`, `pqrs.plazo_configurado`, `pqrs.festivo_creado`.
