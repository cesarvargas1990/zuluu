# Diseño REQ-010

## Modelo (todas con `condominio_id`, RLS `<tabla>_tenant` FORCE, GRANT mínimo)
- `proveedor` (nombre, nit único por copropiedad, correo, teléfono, activo).
- `contrato` (numero único, proveedor_id, objeto, valor NUMERIC(18,2), moneda, fecha_inicio, fecha_fin, fecha_preaviso?, estado, supervisor_id?, condiciones_pago, version, anticipaciones INT[], expediente_digital_id (único), expediente_juridico_id?, acta_cierre?, excepcion_cierre?, fecha_cierre?, cerrado_por?).
- `contrato_version` (insert-only): snapshot por versión (valor, fechas, preaviso, condiciones, novedad_id).
- `contrato_obligacion` (parte, descripcion, frecuencia, responsable_id?, fecha_inicio, fecha_fin?, activa).
- `contrato_ocurrencia`: unique(obligacion_id, fecha_limite); estado PENDIENTE|EVIDENCIADA|CUMPLIDA; evidencia, evidenciada_por/en, aprobado_por/en.
- `contrato_garantia`: tipo, numero, entidad, fecha_inicio, fecha_fin, revisada.
- `contrato_novedad` (tipo, fecha, motivo, estado_aprobacion PENDIENTE|APROBADA|RECHAZADA|NO_APLICA, cambios JSON, version_resultante, autor).
- `contrato_alerta`: unique(contrato_id, tipo, referencia_id, dias_antes); estado ENVIADA|FALLIDA; destinatario, detalle.

## Reglas puras (`packages/shared/src/contratos.ts`)
transiciones, `sumarMeses`, `generarFechasOcurrencia`, `clasificarVencimientoContrato`, `estadoEfectivoContrato`, `fechasAlerta`.

## API `/contratos` (área 03)
leer: tablero, agenda, listar, detalle, proveedores. crear: proveedores, contratos, obligaciones, garantías. editar: actualizar borrador, evidencia, novedades, suspender/reanudar. aprobar: activar, aprobar cumplimiento, aprobar otrosí, terminar/archivar, procesar alertas. exportar: Excel.
Consecutivo no aplica (número manual). Alertas: `POST /contratos/alertas/procesar` evalúa la agenda a `hoy` y crea la alerta de la anticipación más cercana vencida por objetivo (idempotente por clave única).

## Auditoría
`contrato.creado|actualizado|activado|estado_cambiado|terminado|archivado`, `contrato.obligacion_creada`, `contrato.evidencia_registrada`, `contrato.cumplimiento_aprobado`, `contrato.garantia_creada`, `contrato.novedad_registrada`, `contrato.otrosi_aprobado`, `contrato.alerta_enviada|alerta_fallida`, `proveedor.creado|actualizado`.
