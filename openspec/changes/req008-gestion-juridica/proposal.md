# REQ-008 · Gestión jurídica

Módulo para centralizar los procesos jurídicos de la copropiedad: expedientes con consecutivo, directorio de abogados con asignaciones históricas, línea de tiempo de actuaciones, agenda de vencimientos con alertas, documentos con versiones y reportes. Fuente: TodoTask TT-000035 (`REQ-008_ZULU_Gestion_Juridica_TodoTask.docx` + mockup HTML). Área de permisos: **04 · Jurídica y convivencia**.

## Alcance (subtemas 08.01 a 08.07)

- 08.01 Expedientes: crear, listar con filtros, consultar y clasificar (cobro, convivencia, contractual, administrativo, otro); asociar unidad, propietario, partes, origen, autoridad, radicado externo opcional y responsable. Consecutivo único por copropiedad (`JUR-0001`).
- 08.02 Abogados y asignaciones: directorio interno/externo (identificación, tarjeta profesional, contacto, vínculo opcional con un usuario) y asignaciones con historial; reasignar conserva lo anterior y revoca el acceso previo.
- 08.03 Actuaciones: línea de tiempo inmutable (tipo, fecha, autor, descripción, radicado); los cambios de estado generan una actuación.
- 08.04 Vencimientos y compromisos: obligaciones con fecha límite, responsable, prioridad y estado; confirmación humana de la fecha; agenda con "vencida/próxima"; cumplir exige evidencia o justificación.
- 08.05 Documentos: repositorio por expediente **reutilizando REQ-006** (expediente digital área 04 vinculado, versiones, SHA-256, descargas auditadas).
- 08.06 Integración y reportes: referencia de solo lectura a una obligación de cartera; tablero (por estado, tipo, abogado, vencimientos); listado Excel autorizado; cierre con validaciones.
- 08.07 Permisos, auditoría y pruebas: permisos por rol y por expediente (el abogado solo ve lo asignado), aislamiento por copropiedad con RLS, bitácora de cada cambio, pruebas de aceptación CA-01 a CA-07.

## Fuera del alcance

- Integración automática con juzgados y cálculo automático de términos legales (RN-04): la fecha límite la escribe y confirma una persona.
- Modificar saldos de cartera al cerrar un caso (RN-05): el vínculo es solo de referencia.
- Rol "Auditor": no existe en el sistema; la bitácora se consulta con el acceso excepcional de superadmin (solo lectura, ya auditado).
- Eliminar actuaciones o documentos (RN-03): solo inserción y nuevas versiones.
- Visibilidad del Consejo sobre el área 04: sin cambios en la matriz (sin acceso por defecto) hasta que ZULU lo valide (pendiente §12 del documento).

## Decisiones (propuestas; a validar con ZULU)

1. Documentos de un expediente jurídico = expediente digital REQ-006 (área 04, confidencial) creado en la misma transacción; evita duplicar almacenamiento, versiones y auditoría.
2. Acceso del ASESOR_JURIDICO por asignación vigente: la asignación crea el acceso al expediente digital y reasignar lo revoca. Para ello `DocumentosService` exige acceso compartido a ese rol en el área 04 (cambio acotado en REQ-006).
3. Un asesor que crea un expediente debe tener un abogado activo vinculado a su usuario y queda asignado automáticamente; la administradora puede crear sin abogado.
4. Estados: abierto → en gestión ↔ suspendido → cerrado → archivado; reabrir solo con permiso `aprobar` y motivo.
5. Alertas: umbral configurable por consulta (`dias`, 7 por defecto); sin envío de correo en esta fase (agenda y tablero visibles en la aplicación).

## Módulos y paquetes afectados

`apps/api` (nuevo módulo `juridico`, ajuste en `documentos`), `apps/web` (páginas, navegación), `packages/shared` (estados, tipos y transiciones), `apps/api/prisma` (migración con RLS).

## Plan de reversa

La migración solo agrega tablas y tipos nuevos; revertir = quitar el módulo y las tablas `*_juridic*`/`abogado`. El único cambio en código existente (`documentos.service.ts`, regla de compartir para ASESOR_JURIDICO en el área 04) es una línea y tiene prueba propia.

## Aprobación

Documento fuente en "propuesta para validación". El usuario autorizó desarrollar esta versión con las decisiones de arriba.
