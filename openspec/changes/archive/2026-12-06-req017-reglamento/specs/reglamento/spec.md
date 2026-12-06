# Especificación · Reglamento y cumplimiento (REQ-017)

## Requisitos

### Requisito: Biblioteca normativa versionada (RN-01, CA-01)

El sistema DEBE permitir registrar instrumentos normativos (`REGLAMENTO`, `MANUAL_CONVIVENCIA`, `OTRO`) con versiones en estados `BORRADOR` → `APROBADA` → `PUBLICADA` → `SUPERADA`, cada una con vigencia desde/hasta, acto de aprobación y artículos de solo inserción. Agregar artículos a una versión que no sea `BORRADOR` DEBE rechazarse (trigger). Publicar una versión `APROBADA` la deja `PUBLICADA`, marca la versión publicada anterior como `SUPERADA` sin sobrescribir su contenido y fija la vigencia. Aprobar y publicar exigen permiso `aprobar` en área **04**.

Un caso de incumplimiento DEBE vincularse al artículo cuya versión estaba vigente en la **fecha de los hechos**. Si no hay versión vigente para esa fecha, el sistema DEBE rechazar con «Seleccione artículo y versión».

#### Escenario: publicar y recuperar histórico (CA-01)
- DADO una versión en `BORRADOR` con artículos y acto de aprobación registrado
- CUANDO un usuario con `aprobar` la publica
- ENTONCES la versión pasa a `PUBLICADA`, la anterior queda `SUPERADA` y el texto histórico permanece consultable
- Y un caso con fecha de hechos en el período de vigencia de la versión anterior muestra ese artículo/version al consultar

### Requisito: Radicación de casos (RN-01, RN-02, CA-02)

Toda denuncia o reporte de presunto incumplimiento DEBE identificar copropiedad, inmueble, involucrados, fecha de los hechos, artículo/version vigente a esa fecha, descripción y evidencias en expediente digital confidencial (área 04). El sistema DEBE asignar código `REG-NNNN` único por copropiedad (`pg_advisory_xact_lock`) y aceptar `clave_idempotencia` para evitar duplicados en reintentos.

El sistema DEBE tratar el radicado como presunto incumplimiento: una denuncia **no constituye infracción probada** (RN-02). Evidencias originales son inmutables (REQ-006). Duplicidad de radicado o reintento con la misma clave idempotente DEBE devolver el caso existente sin duplicar.

### Requisito: Estados del caso (RN-03)

Estados: `RADICADO` → `NOTIFICADO` → `EN_DESCARGOS` → `EN_REVISION` → `DECIDIDO` → `EN_RECURSO` → `FIRME` → `CERRADO`. El sistema DEBE permitir archivo motivado (`ARCHIVO`) que cierra el trámite sin sanción cuando no proceda continuar. Las transiciones inválidas DEBEN rechazarse con mensaje explícito.

### Requisito: Notificaciones y descargos (RN-03, RN-05, CA-03)

Cada notificación DEBE registrar canal, fecha, **constancia obligatoria** (soporte documental) y término en días calendario ingresado por quien notifica; el sistema calcula la fecha de vencimiento sumando días calendario (sin festivos ni hábiles en esta entrega). Sin constancia → «Registre constancia de notificación».

El sistema DEBE permitir registrar descargos y pruebas del involucrado en el expediente. Antes de decidir (salvo archivo motivado) DEBE existir: requerimiento notificado con constancia, y descargos recibidos **o** término vencido, y la última `reg_revision` de garantías en estado `APROBADA`. Si falta → «Falta revisión del debido proceso».

`reg_actuacion` y `reg_revision` son de solo inserción; la cronología del expediente DEBE mostrarse en orden.

### Requisito: Revisión de garantías procesales (RN-04, CA-03)

Antes de registrar una decisión (salvo `ARCHIVO` motivado), el sistema DEBE exigir una revisión de garantías con checklist: requerimiento previo, notificación verificable, término vencido o descargos recibidos, competencia del órgano, proporcionalidad. Registrar revisión exige permiso `aprobar` en área **04**. Solo inserción; no editar ni borrar revisiones.

### Requisito: Decisiones, competencia y recursos (RN-04, RN-05, CA-04)

Registrar una decisión DEBE exigir permiso `aprobar` en área **04**, órgano competente, tipo (`ARCHIVO` | `LLAMADO_ATENCION` | `SANCION`), acta y motivación. El sistema DEBE rechazar decisión tipo `SANCION` si el órgano no es `CONSEJO` u `ASAMBLEA` (el comité de convivencia y la administración sola **no impone sanciones** — competencia propuesta a validar).

Tras decidir, el sistema DEBE permitir notificación de la decisión, registro de recursos (`reg_recurso`, solo inserción) y evaluación de firmeza: firme cuando la decisión fue notificada, no hay recurso pendiente y el término de recurso venció o el recurso se resolvió sin revocar. Ejecutar medidas o crear compromisos derivados de una `SANCION` sin firmeza → «Decisión pendiente de firmeza».

### Requisito: Compromisos, reincidencia y cierre (RN-05, RN-06, CA-05)

El sistema DEBE registrar compromisos con responsable, plazo y evidencia de cumplimiento. El semáforo del compromiso se **deriva** en consulta (`calcularSemaforo`); nunca se persiste.

Reincidencia: solo referenciando manualmente un caso anterior en estado `FIRME` de la **misma unidad y artículo**; no se infiere automáticamente.

Cerrar un caso exige motivo («Indique motivo de cierre») y **no** puede haber compromisos pendientes. El historial DEBE permanecer íntegro (append-only).

### Requisito: Indicadores e integraciones (CA-06)

El tablero DEBE conciliar conteos por estado con el origen (casos reales, no duplicados). Referencias opcionales a PQRS y expedientes jurídicos son de solo lectura. **No** se crean tareas automáticas ni cobros en cartera. El semáforo de compromisos es indicador visual; no dispara tareas en esta entrega.

### Requisito: Permisos y acceso (CA-07)

Área **04**: `leer` consulta normativa y casos · `crear` radica casos, actuaciones y notificaciones · `editar` gestiona casos, descargos, compromisos y normativa en borrador · `aprobar` publica normativa, revisa garantías, decide, declara firmeza y cierra · `exportar` Excel.

Sin portal de residentes ni rol Auditor. Acceso no autorizado → «Acceso no autorizado» (404 genérico si el recurso es de otra copropiedad).

### Requisito: Seguridad y auditoría (CA-07)

Toda tabla con `condominio_id` y RLS. `reg_actuacion`, `reg_revision`, `reg_recurso` y eventos sin `UPDATE` ni `DELETE` para `zulu_app`. Mutaciones de caso con `SELECT … FOR UPDATE`. Expedientes confidenciales vía REQ-006. Decisiones, publicaciones normativas y accesos sensibles en auditoría append-only.

## Escenarios de aceptación

- **CA-01** Dado una versión normativa aprobada con artículos, cuando se publica, entonces la anterior queda superada sin perder texto y un caso vinculado por fecha de hechos recupera el artículo histórico correcto; agregar artículo a versión publicada falla.
- **CA-02** Dado datos de caso completos con evidencias, cuando se radica, entonces recibe `REG-0001`, queda en `RADICADO`, el expediente es confidencial y un reintento con la misma clave idempotente no duplica; radicado incompleto o artículo sin versión vigente falla con «Seleccione artículo y versión».
- **CA-03** Dado un caso notificado, cuando se intenta decidir sin constancia de notificación o sin revisión de garantías aprobada, entonces el sistema rechaza con el mensaje correspondiente; con constancia, término vencido o descargos y revisión aprobada, la decisión puede registrarse.
- **CA-04** Dado un usuario sin competencia de `CONSEJO`/`ASAMBLEA`, cuando intenta registrar decisión `SANCION`, entonces se rechaza; sin acta o motivación también falla; con recurso pendiente o término vigente, ejecutar sanción o compromiso derivado falla con «Decisión pendiente de firmeza».
- **CA-05** Dado compromisos registrados, cuando se consulta el semáforo y se verifica cumplimiento, entonces el indicador refleja vencimiento sin persistirse; cerrar sin motivo o con compromisos abiertos falla con «Indique motivo de cierre».
- **CA-06** Dado casos en distintos estados, cuando se consulta el tablero, entonces los totales cuadran con el listado y no se duplican referencias a tareas o cobros externos.
- **CA-07** Dado usuarios de distintos roles y copropiedades, cuando operan concurrentemente sobre el mismo caso, entonces permisos de área 04 se respetan, otra copropiedad no accede, el candado serializa radicados/decisiones y actuaciones/revisiones son append-only con auditoría.

## Mensajes del sistema

«Seleccione artículo y versión» · «Registre constancia de notificación» · «Falta revisión del debido proceso» · «Decisión pendiente de firmeza» · «Indique motivo de cierre» · «Acceso no autorizado»