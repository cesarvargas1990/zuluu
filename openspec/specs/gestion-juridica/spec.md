# Capacidad: Gestión jurídica

## Requisitos

### Requisito: Expedientes jurídicos (CA-01)
El sistema DEBE crear expedientes con tipo, asunto, descripción, prioridad y fecha de apertura obligatorios y asignarles un código único por copropiedad (`JUR-0001`, consecutivo sin saltos concurrentes). Unidad, propietario, partes, origen, autoridad, radicado y responsable DEBEN ser opcionales; unidad, propietario y responsable DEBEN pertenecer a la copropiedad. El listado DEBE filtrarse por texto, estado, tipo, prioridad y abogado.

#### Escenario: crear y listar
- DADO una administradora con los datos obligatorios
- CUANDO crea el expediente
- ENTONCES recibe un código `JUR-0001`, el estado es `ABIERTO` y aparece en el listado y en la búsqueda por su asunto
- Y una segunda creación recibe `JUR-0002`

#### Escenario: datos incompletos o ajenos
- DADO un asunto vacío, o una unidad de otra copropiedad
- CUANDO se intenta crear
- ENTONCES el sistema responde 400/404 y no crea nada

### Requisito: Abogados y asignaciones (CA-02)
El sistema DEBE mantener un directorio de abogados (nombre, identificación única por copropiedad, tarjeta profesional, tipo interno/externo, contacto, estado, usuario opcional) y asignarlos a expedientes con inicio, fin y motivo. Reasignar DEBE cerrar la asignación vigente sin borrarla, crear la nueva y, si el abogado saliente tiene usuario, revocar su acceso al expediente.

#### Escenario: reasignación
- DADO un expediente asignado al abogado A (con usuario)
- CUANDO la administradora lo reasigna al abogado B con motivo
- ENTONCES el historial muestra ambas asignaciones, la de A con fecha de fin, A pierde acceso y B (si tiene usuario) lo obtiene

#### Escenario: abogado inactivo
- DADO un abogado inactivo
- CUANDO se intenta asignar
- ENTONCES el sistema responde 409

### Requisito: Actuaciones inmutables (CA-03)
El sistema DEBE registrar actuaciones (tipo, fecha, descripción, radicado opcional) con autor y fecha de registro, mostrarlas en orden cronológico y NO DEBE permitir editarlas ni eliminarlas. Cada cambio de estado y cada asignación DEBEN generar una actuación automática.

### Requisito: Estados, cierre y reapertura
El sistema DEBE aplicar las transiciones ABIERTO→EN_GESTION|SUSPENDIDO|CERRADO, EN_GESTION↔SUSPENDIDO, EN_GESTION|SUSPENDIDO→CERRADO, CERRADO→ARCHIVADO y reapertura CERRADO|ARCHIVADO→EN_GESTION solo con permiso `aprobar`; toda transición exige motivo. Cerrar (CA-06) DEBE exigir resultado, fecha de cierre y responsable; si hay obligaciones abiertas DEBE bloquear con "Existen obligaciones pendientes de resolución" salvo que se indique el tratamiento de pendientes, que las cancela con esa justificación. Cerrar NUNCA modifica cartera.

### Requisito: Vencimientos y agenda (CA-04)
El sistema DEBE permitir obligaciones con fecha límite, responsable, prioridad y estado; la fecha DEBE ser confirmada por una persona con permiso de edición (`confirmada`) y NO DEBE calcularse un término legal automáticamente. La agenda DEBE listar obligaciones abiertas vencidas o que vencen dentro de `dias` (7 por defecto) usando la fecha de Bogotá, ordenadas por fecha, solo de expedientes visibles. Cumplir una obligación DEBE exigir evidencia o justificación.

### Requisito: Documentos del expediente (CA-05)
Cada expediente DEBE tener un expediente digital REQ-006 (área 04, confidencial) para poderes, contratos, requerimientos, notificaciones y decisiones, con versiones inmutables y descargas auditadas. Un perfil sin acceso NO DEBE leer ni descargar; una nueva versión DEBE conservar la anterior.

### Requisito: Integración con cartera (CA-06)
Un expediente PUEDE referenciar una obligación de cartera de su copropiedad; el detalle DEBE mostrar la referencia (número, concepto, periodo, valor) de solo lectura y NO DEBE crear movimientos ni alterar saldos.

### Requisito: Permisos y visibilidad
Las rutas DEBEN exigir permiso del área 04 (`leer`, `crear`, `editar`, `aprobar`, `exportar`). El rol ASESOR_JURIDICO DEBE ver únicamente expedientes con asignación vigente a su usuario; la ADMINISTRADORA ve todos. Un expediente fuera de la visibilidad NO DEBE revelar su existencia (404 en detalle, ausente en listados, agenda, tablero y reportes).

### Requisito: Aislamiento de condominio
Toda tabla nueva DEBE llevar `condominio_id` con RLS. Un ID válido de otra copropiedad NO DEBE permitir consulta ni cambio y el usuario de otra copropiedad NO DEBE verlo en listados.

#### Escenario: acceso cruzado
- DADO un expediente de la copropiedad A
- CUANDO un administrador de la copropiedad B pide su detalle, su agenda o su listado
- ENTONCES recibe 404 o resultados vacíos

### Requisito: Auditoría
El sistema DEBE auditar creación, edición, cambio de estado, asignación, actuación, obligación (creación, confirmación, cumplimiento), alta/edición de abogados, consulta de detalle y exportación, con actor y condominio, sin datos sensibles innecesarios.

### Requisito: Tablero y reportes (CA-07)
El tablero DEBE mostrar expedientes por estado y tipo, por abogado con asignación vigente y vencimientos vencidos/próximos, limitado a lo visible. El listado Excel DEBE respetar filtros y visibilidad y exigir permiso `exportar`.
