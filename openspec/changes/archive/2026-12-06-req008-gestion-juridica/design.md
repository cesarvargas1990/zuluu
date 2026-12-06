# Diseño · REQ-008 Gestión jurídica

## Decisiones de arquitectura

| # | Decisión | Razón |
|---|----------|-------|
| D1 | Módulo Nest `juridico` independiente, área de permisos `04`, tablas propias | Mismo patrón de REQ-007; el ciclo jurídico (asignaciones, cierre) no encaja en el expediente digital |
| D2 | Documentos vía REQ-006: `expediente_juridico.expediente_digital_id` (único) → `expediente_digital` área 04, `confidencial=true`, creado en la misma transacción con el mismo código | Reutiliza almacenamiento privado, versiones inmutables, SHA-256, búsqueda y auditoría de descargas sin duplicarlos |
| D3 | Visibilidad del ASESOR_JURIDICO por asignación vigente (`asignacion_abogado.fin IS NULL` o ≥ hoy y `abogado.usuario_id = usuario`) | "Abogado: expedientes asignados" (§3) y "acceso mínimo" (RN-06) |
| D4 | La asignación crea un `acceso_documento` (REQ-006) para el usuario del abogado; reasignar lo borra. `DocumentosService.permiso` exige ese acceso al ASESOR_JURIDICO en área 04 | Un solo punto de verdad para descargas y exportes; cierra el acceso lateral por `/documentos` |
| D5 | Reglas puras (transiciones, clasificación de vencimiento) en `packages/shared/src/juridico.ts` con pruebas unitarias | Las usan API y web; tests rápidos sin BD |
| D6 | Consecutivo `numero` por copropiedad con `pg_advisory_xact_lock` + `MAX+1`, `@@unique([condominioId, numero])` | Mismo patrón que cuentas de cobro; sin saltos ni duplicados concurrentes |
| D7 | Actuaciones y asignaciones: sin DELETE; actuaciones sin UPDATE; asignación solo UPDATE para poner `fin` | RN-03, historial íntegro |
| D8 | Agenda sin correos: `GET /juridico/agenda?dias=7` y tablero; fecha en zona Bogotá | Fuera de alcance el envío; la fecha "de hoy" nunca con `new Date()` |
| D9 | Cartera: `obligacion_cartera_id` FK compuesta; el detalle lee número, concepto, periodo y valor; ningún escritor de cartera se invoca | CA-06 / RN-05 |

## Modelo de datos (todas con `condominio_id` + RLS `<tabla>_tenant`)

- `abogado` — nombre, identificacion (única por copropiedad), tarjeta_profesional, tipo `INTERNO|EXTERNO`, correo, telefono, usuario_id (opcional, único por copropiedad), activo. GRANT SELECT, INSERT, UPDATE.
- `expediente_juridico` — numero (único), tipo `COBRO|CONVIVENCIA|CONTRACTUAL|ADMINISTRATIVO|OTRO`, asunto, descripcion, prioridad, estado `ABIERTO|EN_GESTION|SUSPENDIDO|CERRADO|ARCHIVADO`, unidad_id, propietario_id, partes, origen, autoridad, radicado, responsable_id, obligacion_cartera_id, expediente_digital_id (único), fecha_apertura, resultado_cierre, fecha_cierre, cerrado_por. GRANT SELECT, INSERT, UPDATE.
- `asignacion_abogado` — expediente_id, abogado_id, inicio, fin, motivo. GRANT SELECT, INSERT, UPDATE.
- `actuacion_juridica` — expediente_id, tipo `ACTUACION|DEMANDA|NOTIFICACION|AUDIENCIA|COMUNICACION|ACUERDO_PAGO|RADICADO|CAMBIO_ESTADO|ASIGNACION|OTRO`, fecha, descripcion, radicado, autor_id. GRANT SELECT, INSERT.
- `obligacion_juridica` — expediente_id, titulo, descripcion, responsable_id, responsable (nombre), fecha_limite, confirmada, prioridad, estado `ABIERTA|EN_CURSO|CUMPLIDA|CANCELADA`, evidencia_cumplimiento, cumplida_en. GRANT SELECT, INSERT, UPDATE.

Sin tablas globales nuevas.

## API (`/api/v1/juridico`, `@RequiereCondominio`, permiso área 04)

| Ruta | Permiso | Notas |
|------|---------|-------|
| `GET tablero`, `GET agenda?dias=`, `GET expedientes?buscar&estado&tipo&prioridad&abogadoId` | leer | filtrado por visibilidad |
| `GET reportes/listado` (xlsx) | exportar | mismos filtros; audita |
| `GET abogados` · `POST abogados`, `PATCH abogados/:abogadoId` | leer · aprobar | administrar el directorio es función de la administradora |
| `POST expedientes` | crear | consecutivo + digital + auto-asignación si es asesor |
| `GET expedientes/:expedienteId` | leer | audita consulta; 404 si no visible |
| `PATCH expedientes/:expedienteId` | editar | campos no estructurales |
| `POST expedientes/:expedienteId/estado` | editar (reabrir: aprobar) | motivo; cierre con resultado/fecha/pendientes |
| `POST expedientes/:expedienteId/asignaciones` | aprobar | reasigna; solo administración |
| `POST expedientes/:expedienteId/actuaciones` | crear | |
| `POST expedientes/:expedienteId/obligaciones`, `PATCH …/:obligacionId` | crear / editar | confirmar, estado, evidencia |

Eventos de auditoría: `juridico.expediente_creado|actualizado|consultado|estado_cambiado|listado_exportado`, `juridico.abogado_creado|actualizado`, `juridico.abogado_asignado`, `juridico.actuacion_registrada`, `juridico.obligacion_creada|actualizada|cumplida`.

## Flujos

Crear (una transacción `withTenant`): validar relaciones → lock del consecutivo → `expediente_digital` (área 04, código `JUR-NNNN`, confidencial) → `expediente_juridico` → asignación inicial (si aplica) y acceso documental → auditoría.

Reasignar: validar abogado activo → cerrar asignación vigente (`fin = hoy`) → borrar `acceso_documento` del saliente → crear asignación y acceso del entrante → actuación `ASIGNACION` → auditoría.

Cerrar: transición válida → resultado + fecha + responsable (usuario que cierra) → si hay obligaciones `ABIERTA|EN_CURSO` y no hay `tratamientoPendientes` → 409; con tratamiento → obligaciones `CANCELADA` con esa justificación → actuación `CAMBIO_ESTADO`.

## Web

`/juridico` (tablero + agenda, expedientes con filtros y alta, directorio de abogados) y `/juridico/:id` (pestañas Actuaciones, Documentos, Obligaciones, Asignaciones y estado). Entrada de menú para ADMINISTRADORA y ASESOR_JURIDICO. Documentos: listado, carga y descarga con `documentosApi` sobre el expediente digital vinculado.

## Riesgos

- Cambia la visibilidad del ASESOR_JURIDICO en REQ-006 para expedientes del área 04 sin acceso compartido (documentado y con prueba).
- Roles y visibilidad del Consejo, anticipación de alertas y reglas de cierre quedan como supuestos hasta validación (§12).
