# Especificación · Informes (REQ-015)

## Requisitos

### Requisito: Identificación y período (RN-01, CA-04)
Todo informe identifica copropiedad, tipo, período (`inicio`, `fin`), fecha de corte, autor, fuentes consultadas y versión. El sistema DEBE rechazar inicio posterior al fin, fechas mal formadas o corte anterior al fin con «Período inválido». Código `INF-NNNN` único por copropiedad.

### Requisito: Fuentes oficiales (RN-02, CA-01, CA-02)
Los módulos de origen son la fuente oficial; el informe NO duplica movimientos ni confunde recaudo verificado con causación. Los saldos de cartera se calculan al corte con `calcularSaldo`. Cada sección declara módulo, `consultadoEn`, referencia y estado (`DISPONIBLE` | `SIN_DATOS` | `NO_DISPONIBLE`).

### Requisito: Indicadores (RN-03)
- Ejecución presupuestal = ejecutado / presupuesto vigente × 100; denominador cero o negativo → valor `null` y nota «No aplica», nunca cero sustituto.
- Cumplimiento (tareas u órdenes) = completadas a tiempo / con vencimiento en el período × 100; sin actividades → `null`.

### Requisito: Estados y versiones (RN-04, CA-05, CA-07)
Estados: `BORRADOR` → `EN_REVISION` → `APROBADO` → `PUBLICADO` → `ARCHIVADO`. Devolución desde revisión exige motivo («Indique motivo de devolución»). Publicar sin aprobación → «Aprobación requerida». Una versión publicada es inmutable (trigger y validación de servicio); correcciones crean versión n+1 en borrador. Al publicar, la versión publicada anterior pasa a `ARCHIVADO`.

### Requisito: Comparativos y datos faltantes (RN-05, CA-06)
Comparar con período equivalente (`periodoEquivalente`). Variación porcentual solo con base numérica distinta de cero; sin dato anterior → `null` (no inventar). Si alguna fuente no está disponible, `incompleto = true` y se listan en exportación.

### Requisito: Programación (RN-06, CA-05)
Programación con frecuencia y `proxima`; ejecución idempotente: una sola vez por `(programación, período_inicio)`. Repetir la ejecución no duplica informes. Informes programados nacen en `BORRADOR` con destinatarios de la plantilla.

### Requisito: Exportación (CA-05)
Exportar PDF y Excel con filtros/secciones de la versión, fecha de corte y marca de borrador si aplica. Exige `exportar` y `leer` en el área del tipo; «No tiene permiso para exportar». Cada descarga queda en `informe_exportacion` y auditoría.

### Requisito: Permisos por tipo (CA-02, CA-07)
- Administrativo → permisos área **01**.
- Financiero → permisos área **02**.
- Operativo → permisos área **05**.
Aprobar/devolver exige `aprobar` en esa área y actor distinto del autor. Destinatarios de versión publicada consultan sin permiso de área.

### Requisito: Seguridad (CA-07)
RLS por `condominio_id`. `informe_revision`, `informe_exportacion` e `informe_evento` sin `UPDATE` ni `DELETE` para `zulu_app`. Mutaciones concurrentes de versión con bloqueo de fila; una aprobación simultánea prospera y la otra recibe conflicto. Aislamiento entre copropiedades → 404 genérico.

## Escenarios de aceptación

- **CA-01** Dado tareas y expedientes en el período, cuando se genera un informe administrativo, entonces los totales coinciden con los registros de origen y cada fuente tiene `consultadoEn`.
- **CA-02** Dado recaudos verificados y presupuesto en cero, cuando se genera un informe financiero, entonces el recaudado concilia con la BD, la ejecución es `null` («No aplica») y quien no tiene área 02 no genera ni ve el informe.
- **CA-03** Dado órdenes de mantenimiento, cuando se filtra por activo y responsable, entonces los conteos reflejan el filtro; sin órdenes el cumplimiento es `null` y la fuente `SIN_DATOS`.
- **CA-04** Dado período inválido o sección ajena al tipo, entonces 409/400 con «Período inválido» o «Sección no disponible»; borrador guarda observaciones y secciones elegidas.
- **CA-05** Dado borrador sin aprobar, publicar falla; tras aprobación por revisor distinto del autor, publicar a destinatarios notifica por correo; exportar PDF/Excel registra la exportación; programación no duplica al reejecutar.
- **CA-06** Dado recaudos en período y mes anterior, la variación se calcula; sin base anterior la variación es `null`; fuentes vacías se marcan `SIN_DATOS` y `incompleto`.
- **CA-07** Dado versión publicada, `UPDATE` directo del contenido falla por trigger; nueva versión archiva la anterior al publicar; otra copropiedad no accede; eventos y exportaciones son append-only.

## Mensajes del sistema
«Período inválido» · «Fuente no disponible» · «Informe generado» · «Enviado a revisión» · «Indique motivo de devolución» · «Aprobación requerida» · «No tiene permiso para exportar» · «No tiene permiso para aprobar» · «Solo se edita un borrador; una versión publicada es inmutable, cree una nueva versión.»