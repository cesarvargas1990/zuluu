# Propuesta · REQ-017 Reglamento y cumplimiento

Fuente: `~/Documents/zuluu/REQ-017_ZULU_Reglamento/REQ-017_ZULU_Reglamento_TodoTask.docx`.

## Intención

Centralizar las disposiciones normativas vigentes de la copropiedad (reglamento, manual de convivencia y análogos) y gestionar presuntos incumplimientos con trazabilidad, confidencialidad y garantías de defensa — sin prejuzgar la responsabilidad, conservando versiones históricas y respetando el debido proceso antes de decidir o ejecutar medidas.

Referencia normativa de contexto: Ley 675 de 2001, especialmente artículos 59 a 62; **validar con asesoría jurídica y reglamento vigente de la copropiedad antes de producción**. No se precargan términos legales, multas ni plazos sin revisión jurídica.

## Alcance (17.01–17.07)

- **17.01 Normativa y versiones:** registrar reglamento, manual, artículos, vigencia, acto de aprobación y publicación; conservar versiones anteriores sin sobrescribirlas. Entregable: biblioteca normativa.
- **17.02 Presuntos incumplimientos:** radicar hechos, inmueble, involucrados, artículo vigente a la fecha de los hechos, descripción y evidencias; clasificar sin prejuzgar («una denuncia no es una infracción probada»). Entregable: bandeja de casos.
- **17.03 Debido proceso:** registrar requerimiento, notificación verificable con constancia, término aplicable (días calendario ingresados manualmente), descargos, pruebas y revisión de garantías procesales. Entregable: expediente y cronología.
- **17.04 Decisiones y recursos:** registrar decisión motivada del órgano competente, acta, notificación, recursos y resultado; controlar firmeza antes de ejecución de sanciones o compromisos derivados. Entregable: bandeja de decisiones.
- **17.05 Seguimiento y cierre:** registrar compromisos con semáforo derivado, verificación, reincidencias referenciando casos firmes previos y cierre motivado. Entregable: agenda e historial.
- **17.06 Integraciones e indicadores:** vincular inmuebles, PQRS, jurídica, documentos e informes; medir casos por estado y términos vencidos. Entregable: tablero de cumplimiento.
- **17.07 Permisos y auditoría:** permisos por rol y copropiedad, evidencias protegidas, bitácora append-only y pruebas de concurrencia y aislamiento. Entregable: bitácora y pruebas CA-07.

## Decisiones (propuestas; validar con asesoría jurídica de ZULU)

- **Permisos área 04** (Jurídica y convivencia): `leer` consulta normativa y casos · `crear` radica casos, actuaciones y notificaciones · `editar` gestiona casos, descargos, compromisos y normativa en borrador · `aprobar` publica versiones normativas, revisa garantías, decide, declara firmeza y cierra · `exportar` Excel. **No hay portal de residentes ni rol Auditor** en esta entrega: la administración y jurídica operan en nombre de la copropiedad.
- **Normativa versionada:** `reg_norma` (metadatos del instrumento) + `reg_norma_version` (estados `BORRADOR` → `APROBADA` → `PUBLICADA` → `SUPERADA`, vigencia desde/hasta, acto de aprobación) + `reg_articulo` (solo inserción; trigger impide agregar artículos a una versión que no sea `BORRADOR`). Publicar una versión la supera a la anterior sin sobrescribirla. Un caso se vincula al artículo cuya versión estaba vigente en la **fecha de los hechos** («Seleccione artículo y versión»).
- **Caso `REG-0001`:** candado `pg_advisory_xact_lock`, `clave_idempotencia`, expediente digital confidencial área 04. Estados: `RADICADO` → `NOTIFICADO` → `EN_DESCARGOS` → `EN_REVISION` → `DECIDIDO` → `EN_RECURSO` → `FIRME` → `CERRADO`. Entidades append-only donde aplique: `reg_actuacion`, `reg_revision`, eventos de auditoría.
- **Notificación:** canal registrado, **constancia obligatoria** (soporte vía REQ-006), término en días calendario ingresado por quien notifica; el sistema calcula vencimiento pero no festiva ni días hábiles en esta entrega.
- **Revisión de garantías:** checklist configurable en código (requerimiento previo, notificación verificable, término vencido o descargos recibidos, competencia, proporcionalidad); solo inserción; la última revisión debe estar `APROBADA` antes de decidir (salvo archivo motivado).
- **Competencia propuesta:** decisión tipo `SANCION` solo por `CONSEJO` u `ASAMBLEA` (el comité de convivencia **no impone sanciones**; la administración sola tampoco). Las demás decisiones (`ARCHIVO`, `LLAMADO_ATENCION`) pueden registrarse por `ADMINISTRACION`, `CONSEJO` u `ASAMBLEA` según configuración validada. Registrar decisión exige `aprobar` en área 04, acta y motivación.
- **Firmeza antes de ejecución:** decidir (salvo archivo motivado) exige requerimiento notificado con constancia, descargos recibidos o término vencido y última revisión de garantías `APROBADA` («Falta revisión del debido proceso»). Ejecutar o crear compromisos de una sanción exige firmeza («Decisión pendiente de firmeza»): firme = decisión notificada, sin recurso pendiente y término de recurso vencido o recurso resuelto sin revocar.
- **Reincidencia:** solo referenciando un caso anterior `FIRME` de la misma unidad y artículo; no se infiere automáticamente.
- **Cierre:** exige motivo («Indique motivo de cierre») y sin compromisos pendientes.
- **Semáforo de compromisos:** derivado con `calcularSemaforo` (patrón tareas); nunca se guarda.

## Fuera de alcance (esta entrega)

Portal de residentes o autogestión, remisión automática de cobros a cartera, creación automática de tareas (queda el semáforo de compromisos como guía visual), cómputo de días hábiles y festivos, restricción de bienes comunes esenciales (RN-06 no se implementa), rol Auditor, precarga de multas o plazos legales, cron automático de alertas.

## Dependencias

Propietarios, inmuebles e involucrados (datos maestros), usuarios y membresías, REQ-006 (documentos — evidencias, constancias, actas), REQ-008 (jurídica — referencia cruzada opcional), REQ-009 (PQRS — referencia cruzada opcional), REQ-012 (tareas — semáforo reutilizado; sin integración automática), REQ-015 (informes — indicadores de cumplimiento).

## Riesgos y reversión

Migración solo agrega tablas `reg_*` con políticas RLS. Reversión: redeploy anterior; tablas quedan sin uso. Pendiente validar con ZULU: reglamento vigente, artículos, competencias reales, tipos de medidas, términos y recursos, canales de notificación, política de datos y reglas de reincidencia.