# Diseño · REQ-017 Reglamento y cumplimiento

## Modelo (RLS)

Todas las tablas con `condominio_id`, política `<tabla>_tenant` FORCE y grants mínimos (`zulu_app` sin `DELETE` en historial).

### Normativa

- **`reg_norma`** — tipo (`REGLAMENTO` | `MANUAL_CONVIVENCIA` | `OTRO`), nombre, descripción, estado activo/inactivo del instrumento.
- **`reg_norma_version`** — `norma_id`, número de versión (entero autoincremental por norma), estado (`BORRADOR` | `APROBADA` | `PUBLICADA` | `SUPERADA`), `vigencia_desde` / `vigencia_hasta` (fecha Bogotá), `acto_aprobacion` (texto), `publicada_en` (timestamptz, nullable), aprobado/publicado por.
- **`reg_articulo`** — `version_id`, número/código de artículo, título, texto, orden; **solo inserción**. Trigger `reg_articulo_solo_borrador`: rechaza `INSERT` si la versión no está en `BORRADOR`.
- Trigger o regla de servicio al publicar: la versión `PUBLICADA` vigente de la misma norma pasa a `SUPERADA` y se fija `vigencia_hasta`; la nueva queda `PUBLICADA` con `vigencia_desde`.

**Consulta histórica:** `articuloVigenteEn(normaId, articuloCodigo, fechaHechos)` devuelve el `reg_articulo` cuya versión estaba `PUBLICADA` y vigente en `fechaHechos`.

### Casos de cumplimiento

- **`reg_caso`** — radicado `REG-0001` (candado `pg_advisory_xact_lock` por copropiedad), `clave_idempotencia` única, `inmueble_id`, `fecha_hechos` (date Bogotá), `articulo_id` (FK al artículo vigente en fecha de hechos), `version_id` (snapshot de la versión vigente), `descripcion`, estado (`RADICADO` | `NOTIFICADO` | `EN_DESCARGOS` | `EN_REVISION` | `DECIDIDO` | `EN_RECURSO` | `FIRME` | `CERRADO`), `responsable_id`, `reincidencia_caso_id` opcional (FK a otro `reg_caso` en `FIRME`, misma unidad y artículo), referencias opcionales `pqrs_id`, `jur_expediente_id`, expediente digital REQ-006 (área 04, confidencial), `motivo_cierre`.
- **`reg_involucrado`** — `caso_id`, `propietario_id` o datos de tercero, rol (`PRESUNTO_INCUMPLIDOR` | `DENUNCIANTE` | `TESTIGO` | `OTRO`).
- **`reg_actuacion`** — historial append-only: `caso_id`, tipo, actor, fecha, descripción, soporte opcional (documento).
- **`reg_notificacion`** — `caso_id`, canal (`CORREO` | `FISICA` | `TABLERO` | `OTRO`), fecha, `constancia_documento_id` obligatorio, `termino_dias` (entero calendario ingresado), `vence_en` (calculado), estado (`PENDIENTE` | `VENCIDA` | `ATENDIDA`).
- **`reg_revision`** — checklist de garantías append-only: `caso_id`, requerimiento_previo, notificacion_verificable, termino_vencido_o_descargos, competencia, proporcionalidad (booleanos), resultado (`APROBADA` | `RECHAZADA`), observaciones, revisor.
- **`reg_decision`** — `caso_id`, órgano (`ADMINISTRACION` | `CONSEJO` | `ASAMBLEA` | `COMITE_CONVIVENCIA`), tipo (`ARCHIVO` | `LLAMADO_ATENCION` | `SANCION`), `acta_documento_id`, motivacion, `notificada_en`, `firme_en` (nullable hasta declarar firmeza), registrado por.
- **`reg_recurso`** — append-only: `decision_id`, fecha, soporte, resultado (`PENDIENTE` | `CONCEDIDO` | `NEGADO` | `DESESTIMADO`), `termino_recurso_dias` (calendario, ingresado manualmente), `vence_en`.
- **`reg_compromiso`** — `caso_id`, responsable, `vencimiento`, descripcion, estado (`PENDIENTE` | `CUMPLIDO` | `INCUMPLIDO` | `CANCELADO`), evidencia opcional; **semáforo no persistido**.

**Grants:** `reg_actuacion`, `reg_revision`, `reg_recurso` solo `SELECT` + `INSERT` para `zulu_app`.

## Reglas puras

`packages/shared/src/reglamento.ts`:

- `articuloVigenteEn(versiones, articuloCodigo, fechaHechos)` (RN-01): resuelve artículo/version a la fecha; sin match → error «Seleccione artículo y versión».
- `evaluarTransicionCaso` (RN-03): máquina de estados; archivo motivado desde estados tempranos si procede.
- `exigeConstanciaNotificacion` (RN-05): notificación sin `constancia_documento_id` → «Registre constancia de notificación».
- `calcularVencimientoCalendario(fecha, dias)`: suma días calendario (sin hábiles/festivos).
- `checklistGarantiasCompleto` / `ultimaRevisionAprobada` (RN-04, CA-03): antes de decidir → «Falta revisión del debido proceso».
- `competenciaValida(tipoDecision, organo)` (RN-04): `SANCION` solo `CONSEJO` | `ASAMBLEA`; `COMITE_CONVIVENCIA` nunca sanciona.
- `evaluarFirmeza(decision, recursos, ahora)` (RN-05): firme = notificada + sin recurso pendiente + (término vencido o recurso resuelto sin revocar); si no → «Decisión pendiente de firmeza».
- `puedeEjecutarSancion` / `puedeCrearCompromisoDerivado`: exigen firmeza para compromisos de sanción.
- `validarReincidencia(casoAnterior, unidadId, articuloId)` (RN-06): solo caso `FIRME` misma unidad y artículo.
- `puedeCerrarCaso` (CA-05): motivo obligatorio + sin compromisos `PENDIENTE` → «Indique motivo de cierre».
- `semaforoCompromiso`: reutiliza `calcularSemaforo` de tareas con umbral configurable (`reg_config`, de fábrica 3 días).
- `indicadoresCumplimiento`: conteos por estado; términos vencidos en notificaciones y compromisos.

Tras cambiar reglas: `pnpm --filter @zulu/shared build`.

## API

`apps/api/src/reglamento/` bajo `/api/v1/reglamento`:

| Permiso | Endpoints (propuesta) |
|---------|----------------------|
| `leer` | `GET normas`, `GET normas/:id/versiones`, `GET articulos?vigenteEn=`, `GET casos`, `GET casos/:id`, tablero/indicadores |
| `crear` | `POST casos` (radicar con idempotencia), `POST casos/:id/actuaciones`, `POST casos/:id/notificaciones`, `POST casos/:id/descargos` |
| `editar` | `PATCH normas/:id/versiones/:vid` (solo `BORRADOR`), `POST normas/:id/versiones/:vid/articulos`, `PATCH casos/:id` (datos no decisorios), `POST casos/:id/compromisos`, `POST casos/:id/compromisos/:cid/verificar` |
| `aprobar` | `POST normas/:id/versiones/:vid/aprobar`, `POST normas/:id/versiones/:vid/publicar`, `POST casos/:id/revisiones`, `POST casos/:id/decisiones`, `POST casos/:id/decisiones/:did/notificar`, `POST casos/:id/decisiones/:did/recursos`, `POST casos/:id/decisiones/:did/firmeza`, `POST casos/:id/cerrar`, `POST casos/:id/archivar` |
| `exportar` | `GET casos/exportar`, `GET normas/exportar` (Excel) |

**Radicar** (transacción): candado advisory → consecutivo `REG-NNNN` → validar artículo vigente en `fecha_hechos` → crear expediente digital → estado `RADICADO` → actuación inicial → auditoría.

**Decidir** (transacción): `SELECT … FOR UPDATE` del caso → validar estado, garantías, competencia, acta y motivación → `reg_decision` → transición a `DECIDIDO` → actuación.

**Declarar firmeza:** evalúa recursos y términos; si procede, fija `firme_en` y transiciona a `FIRME`.

**Publicar norma:** supera versión anterior sin borrar; artículos congelados al salir de `BORRADOR`.

**Consecutivo:** `REG-NNNN` con `pg_advisory_xact_lock` por copropiedad (mismo patrón que `TAR-`, `PQRS-`, `JUR-`).

**Auditoría:** `norma.version_publicada`, `norma.version_aprobada`, `caso.radicado`, `caso.notificado`, `caso.decision_registrada`, `caso.firmeza_declarada`, `caso.cerrado`, `caso.archivado`, `caso.revision_registrada`, `caso.compromiso_*`, consultas sensibles y exportaciones.

## Permisos

Área **04** para toda la operación de reglamento y cumplimiento. Sin excepciones por responsable de caso (a diferencia de tareas/mantenimiento): responsable asignado puede consultar vía permiso de área. Publicar normativa, revisar garantías, decidir y declarar firmeza requieren `aprobar`.

## Web (pendiente implementación)

Rutas propuestas:

- `/reglamento` — tablero de cumplimiento, biblioteca normativa, bandeja de casos, agenda de compromisos, indicadores.
- `/reglamento/casos/:casoId` — expediente cronológico, notificaciones y descargos, decisiones y recursos, compromisos, reincidencia.
- `/reglamento/normas/:normaId` — versiones, artículos en borrador, publicación.

Menú en área 04 según matriz de permisos. Mensajes de validación según spec.

## Pruebas

- Unitarias: `packages/shared/src/reglamento.spec.ts` (vigencia de artículos, transiciones, competencia, firmeza, reincidencia, cierre, semáforo).
- Integración: `apps/api/test/reglamento.int.spec.ts` — CA-01…CA-07 (publicación normativa, radicación e idempotencia, notificación y garantías, competencia y firmeza, compromisos y cierre, indicadores, RLS/concurrencia/auditoría).

## Pendientes de validación jurídica (no codificar valores)

Tipos de medida y montos, plazos legales de términos y recursos, competencias reales por copropiedad, canales de notificación aceptados, política de datos personales y reglas de reincidencia institucionales. El sistema parametriza órganos y tipos pero **no precarga** multas ni plazos sin aprobación ZULU.