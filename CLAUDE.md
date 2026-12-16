# ZULU ADMIN · Majagua Digital

Plataforma web para administrar condominios (expedientes, cartera, finanzas, jurídico, PQRS, mantenimiento, ambiental/agua, informes). Cliente: ZULU Servicios Integrales S.A.S.; piloto: Majagua Villa Campestre. Requisitos: `docs/requirements/especificaciones.md` (PDF original al lado).

## Stack

- Monorepo **pnpm** (Node ≥ 22). `apps/api` NestJS 11 + Prisma 6 + PostgreSQL 17 · `apps/web` React + Vite + TS · `packages/shared` tipos y constantes de dominio (roles, áreas, estados).
- **UI: Bootstrap 5.3 + React-Bootstrap + tema Sass ZULU, dashboard con barra lateral** (decisión 2026-11-09; migración completada). Seguir la skill `dashboard-bootstrap`.
- Infra local en `docker-compose.yml`: Postgres (**puerto 5433**), MinIO (S3, 9000/9001), Mailpit (SMTP 1025, bandeja http://localhost:8025).
- Identidad visual ZULU: verde bosque `#0b2e1a` + techo lima `#8cc63f` / naranja `#f08a24` (variables en `apps/web/src/estilos/_variables.scss`; lima/naranja solo decorativos). Logo vectorial provisional en `apps/web/src/componentes/Logo.tsx`.
- Pruebas: Vitest (unit en `src/**/*.spec.ts`, integración en `apps/api/test/*.int.spec.ts` contra Postgres real).

## Comandos

```bash
cp .env.example .env && pnpm install
pnpm db:up && pnpm db:migrate
docker compose exec -T postgres psql -U zulu -d zulu_admin < scripts/dev-db-roles.sql   # solo la 1ª vez
pnpm db:seed                  # datos ficticios: *@demo.test / superadmin@zulu.test, clave SEED_PASSWORD
pnpm --filter @zulu/api db:seed:demo   # propietarios, unidades, cartera y recaudos de prueba (solo local; idempotente)
pnpm dev                      # api :3000 (/api/v1) + web :5173 (proxy /api)
# si `pnpm dev` falla con ERR_PNPM_RECURSIVE_RUN_NO_SCRIPT: pnpm --parallel --filter @zulu/api --filter @zulu/web dev
pnpm typecheck && pnpm lint && pnpm test
pnpm --filter @zulu/api test:integration
docker compose up -d mailpit && pnpm test:e2e   # Playwright contra API + web en marcha (reinicia datos demo)
```

## Reglas no negociables

- **Multi-tenant con RLS**: todo dato de condominio tiene `condominio_id` + política RLS; el runtime usa el rol `zulu_app` y `prisma.withTenant()`. Ver skill `prisma-tenant-table`.
- **Auditoría append-only**, originales inmutables con SHA-256, dinero en `Decimal` y nunca se borra (reversos). Ver skill `zulu-domain`.
- Dominio, UI y mensajes en **español**; datos de prueba siempre ficticios (nunca datos reales de propietarios).
- Secretos solo en `.env` (ignorado); nunca en código ni migraciones.

## Autenticación y permisos (ya implementado)

- Guards globales en orden: Throttler → `JwtGuard` → `MfaGuard` → `CondominioGuard` → `PermisoGuard`. **Todo endpoint exige sesión** salvo `@Publico()`.
- Endpoints de negocio: `@RequierePermiso('<área>', '<acción>')` + header `X-Condominio-Id`; el servicio lee `contexto.actual().condominioId` y usa `prisma.withTenant`.
- Matriz rol→permisos en `packages/shared/src/permisos.ts` (borrador, validar con ZULU). Superadmin = `usuario.es_superadmin`; datos solo con acceso excepcional (lectura).
- Auditoría: `AuditoriaService.registrar(tx, evento)` dentro de la misma transacción; nunca incluir secretos.

## Jerarquía multiempresa (condominio → copropiedades)

- **Copropiedad** = la tabla `condominio` de siempre (unidad de aislamiento RLS, `condominio_id` en todo dato). **Condominio** = agrupador nuevo (`condominio_grupo`, global, sin RLS) que reúne varias copropiedades; `condominio.grupo_id` es opcional.
- Los permisos y roles siguen **por copropiedad** (`membresia`); el condominio solo organiza. `/auth/yo` devuelve `grupoId`/`grupoNombre` por copropiedad.
- Al iniciar sesión, administradores y quien tenga más de una copropiedad pasan por `/elegir-condominio` (lista agrupada por condominio). Con la sesión abierta no se vuelve a preguntar; se cambia desde el encabezado.
- Superadmin: `/admin/grupos` (crear/renombrar condominios) y `/admin/condominios` (copropiedades, con su condominio). API `/admin/grupos`, `PATCH /admin/condominios/:id/grupo`. Auditoría: `grupo.creado`, `grupo.renombrado`, `condominio.grupo_asignado`.

## Control de 2FA (parámetros generales, ya implementado)

- Pantalla `/admin/parametros` (solo superadmin) y API `/admin/parametros`, `PATCH /admin/parametros/mfa`, `PATCH /admin/usuarios/:id/mfa`.
- **La regla global prima** (`apps/api/src/auth/politica-mfa.ts`, `decidirMfa`): con el control global apagado nadie necesita 2FA, aunque un usuario lo tenga "Exigir siempre". Encendido, decide el ajuste individual (`usuario.mfa_politica`): `OBLIGATORIO`, `NO_REQUERIDO` o `HEREDAR` (sin ajuste: la regla por rol de siempre, `ROLES_CON_MFA` + superadmin).
- El global vive en `parametro_sistema` (clave `mfa_global`, de fábrica **encendido**; si falta, se asume encendido). Se evalúa en cada login y renovación (`AuthService.requiereMfa`); las sesiones abiertas lo toman al renovar el token (máx. 15 min).
- Cada cambio se audita (`parametros.mfa_global_cambiado`, `usuario.mfa_politica_cambiada`). Pruebas: `test/parametros-mfa.int.spec.ts`; las que cambian el global lo restauran al terminar.

## Consola de superadmin (ya implementado)

- API `/api/v1/admin/*` (`apps/api/src/admin/`): `SuperadminGuard` + MFA. Lecturas entre condominios solo con `prisma.comoSuperadmin()` (funciones `app_condominios()` / `app_membresias_todas()` que exigen `app.superadmin`); escrituras por condominio con `withTenant`.
- Crear usuario ⇒ invitación por correo (`correos.ts`, enlace 72 h). Web: `/admin/usuarios`, `/admin/condominios`.

## Finanzas: recaudos y cartera (REQ-003 y REQ-004, ya implementado)

- **Recaudos** (`apps/api/src/recaudos/`, web `/recaudos`): registro de pagos con soporte, duplicados, verificación con imputación, anulación con motivo e importación desde Excel. Estado y supuestos: `openspec/changes/req003-pagos-recaudos/`.
- **Cartera** (`apps/api/src/cartera/`, web `/cartera`): obligaciones, libro de movimientos (solo inserción), antigüedad por fecha de corte, gestiones, compromisos, ajustes con aprobación de otra persona, importación de saldos iniciales y reportes Excel/PDF. Estado y supuestos: `docs/requerimientos/REQ-004-estado-implementacion.md`.
- El saldo nunca se guarda: se calcula con `calcularSaldo` (`cartera.reglas.ts`). Solo un recaudo **verificado** crea movimiento `PAGO`; anularlo crea `REVERSO_PAGO`.
- Dinero desde texto o Excel: siempre `parsearValor` (`recaudos.reglas.ts`), que entiende el formato colombiano ("580.000"). Fechas "de hoy": `hoyEnBogota()`, nunca `new Date()` (de noche UTC ya es el día siguiente).
- Permisos del área 02: `leer` consulta · `crear` pagos, gestiones y compromisos · `editar` obligaciones y solicitud de ajustes · `aprobar` verificar/anular pagos, resolver ajustes, aprobar importaciones · `exportar` reportes.
- El API usa `packages/shared` compilado: tras cambiar la matriz de permisos, `pnpm --filter @zulu/shared build` y reiniciar el API.

## Gestión jurídica (REQ-008, implementado y desplegado el 2026-12-05)

- API `apps/api/src/juridico/`, web `/juridico` y `/juridico/:expedienteId`; área de permisos **04**. Estado: `openspec/changes/archive/2026-12-06-req008-gestion-juridica/` (spec vigente en `openspec/specs/gestion-juridica/`; brechas en `verify-report.md`).
- Expedientes con consecutivo `JUR-0001` (candado `pg_advisory_xact_lock`), abogados, asignaciones con historial, actuaciones inmutables (sin UPDATE/DELETE), compromisos con agenda y tablero, listado Excel.
- **Visibilidad**: el administrador ve todo; el resto solo lo asignado a su usuario (`asignacion_abogado.fin IS NULL`). Un asesor solo crea con una ficha de abogado activa vinculada a su usuario.
- **Documentos = REQ-006**: cada expediente crea un `expediente_digital` (área 04, confidencial). Asignar crea el `acceso_documento` del abogado y reasignar lo borra; `DocumentosService.permiso` exige ese acceso al ASESOR_JURIDICO en el área 04.
- Reglas puras (estados, transiciones, `clasificarVencimiento`) en `packages/shared/src/juridico.ts`; tras cambiarlas, `pnpm --filter @zulu/shared build`.
- Permisos: `leer` consulta · `crear` expedientes, actuaciones y compromisos · `editar` actualizar, estados y confirmar/resolver compromisos · `aprobar` directorio de abogados, asignar/reasignar y reabrir · `exportar` listado Excel.
- Cierre exige resultado; con compromisos abiertos exige `tratamientoPendientes` (los cancela). No modifica cartera.

## PQRS (REQ-009, implementado y desplegado el 2026-12-05)

- API `apps/api/src/pqrs/`, web `/pqrs` y `/pqrs/:casoId`; área de permisos **08**. Estado: `openspec/changes/archive/2026-12-06-req009-pqrs/` (spec vigente en `openspec/specs/pqrs/`; brechas en `verify-report.md`).
- Casos con consecutivo `PQRS-0001` (candado `pg_advisory_xact_lock`), `claveIdempotencia` única (reintentos no duplican), código de seguimiento de 10 caracteres del que solo se guarda el hash SHA-256 (se muestra una vez al radicar).
- **Plazos solo desde configuración aprobada** (`pqrs_plazo_config`, `aprobar`); sin ella el caso queda "Sin plazo definido". Días hábiles con festivos (`pqrs_festivo`). Reglas puras en `packages/shared/src/pqrs.ts`; tras cambiarlas, `pnpm --filter @zulu/shared build`.
- Reasignar no reinicia el plazo. Actuaciones, asignaciones y respuestas son de solo inserción. Respuesta por CORREO fallida queda `FALLIDA` y no pasa el caso a `RESPONDIDA`. Cierre exige responsable, respuesta ENVIADA/REGISTRADA y evidencia.
- Consulta pública sin sesión: `GET /publico/pqrs/:condominioId/:radicado?codigo=` (`@Throttle`, 404 genérico, sin datos personales).
- Documentos = REQ-006 (`expediente_digital` área 08). Permisos: `leer` consulta · `crear` radica · `editar` actuaciones, responder, cerrar · `aprobar` asignar, plazos, festivos, anular · `exportar` Excel.

## Contratos de proveedores (REQ-010, implementado y desplegado el 2026-12-06)

- API `apps/api/src/contratos/`, web `/contratos` y `/contratos/:contratoId`; área de permisos **03**. Estado: `openspec/changes/archive/2026-12-06-req010-contratos-proveedores/` (spec vigente en `openspec/specs/contratos/`; brechas en `verify-report.md`).
- Directorio mínimo de **proveedores** (`proveedor`, NIT único por copropiedad). Contrato con número manual único, valor `Decimal`, estados persistidos BORRADOR→VIGENTE→SUSPENDIDO→TERMINADO→ARCHIVADO; «vencido» se deriva con `estadoEfectivoContrato` (nunca se guarda).
- Activar exige un documento «Contrato firmado» con versión en el expediente digital (REQ-006, área 03) y supervisor; ahí se congela la versión 1. **Otrosí** propuesto (PENDIENTE) → aprobado crea versión n+1 (`contrato_version`, solo inserción) y regenera ocurrencias; nunca sobrescribe el histórico.
- Obligaciones recurrentes generan `contrato_ocurrencia` únicas por (obligación, fecha); registrar evidencia (`editar`) y aprobar cumplimiento (`aprobar`) son acciones separadas. Terminar con pendientes exige `excepcion` motivada.
- Alertas: `POST /contratos/alertas/procesar` (no hay cron); idempotentes por (contrato, tipo, referencia, anticipación), fallidas se reintentan, nunca renuevan. El contrato no genera pagos (finanzas es la fuente).
- Reglas puras en `packages/shared/src/contratos.ts`; tras cambiarlas, `pnpm --filter @zulu/shared build`.

## Gastos y presupuestos (REQ-011, implementado y desplegado el 2026-12-06)

- API `apps/api/src/gastos/` (`/api/v1/gastos`), web `/gastos` y `/gastos/solicitudes/:solicitudId`; área de permisos **02**. Estado: `openspec/changes/archive/2026-12-06-req011-gastos-presupuestos/` (brechas en `verify-report.md`, códigos `P-GAS-*`).
- Presupuesto por vigencia (único por copropiedad) con rubros jerárquicos (solo hojas reciben movimientos; padres consolidan). El inicial aprobado es inmutable; cambios por modificaciones (adición/reducción/traslado) aprobadas por otra persona.
- **Los saldos nunca se guardan**: vigente/pendiente/ejecutado/disponible se calculan (`gastos.reglas.ts`, `Decimal`) del libro `gasto_movimiento` (COMPROMISO, EJECUCION, REVERSO_EJECUCION, LIBERACION; solo inserción) y de las modificaciones aprobadas. `disponible = vigente − pendiente − ejecutado`.
- Solicitudes `GAS-0001` (candado `pg_advisory_xact_lock`, `claveIdempotencia`); enviar exige ≥1 soporte (REQ-006, expediente área 02). Aprobar: rol del nivel (snapshot en `niveles`), nunca el solicitante ni dos niveles la misma persona; la aprobación final reserva saldo bajo `SELECT … FOR UPDATE` del rubro. Sin niveles configurados basta una aprobación con `aprobar`.
- Ejecución parcial/total, cancelación (libera solo lo no ejecutado), reverso único con motivo, cierre de vigencia (exige conciliación cuadrada, sin pendientes y tratamiento `LIBERAR`). Mensajes: «Saldo presupuestal insuficiente», «No puede aprobar su propia solicitud», «Adjunte soporte», «El importe supera el compromiso pendiente», «Vigencia cerrada».
- Historial de movimientos por vigencia: `GET /gastos/presupuestos/:id/movimientos` y hoja «Movimientos» del Excel.
- En formularios web, leer `datosDeFormulario(form)` **antes** de lanzar la mutación (dentro del callback el formulario ya está vacío).
- Permisos: `leer` consulta · `crear` radica y envía · `editar` formula presupuesto, solicita modificaciones, ejecuta y cancela · `aprobar` aprueba presupuesto/solicitudes/modificaciones, niveles, reversos y cierre · `exportar` Excel.
- Reglas puras en `packages/shared/src/gastos.ts`; tras cambiarlas, `pnpm --filter @zulu/shared build`.

## Tareas y alertas (REQ-012, implementado y desplegado el 2026-12-06)

- API `apps/api/src/tareas/` (`/api/v1/tareas`), web `/tareas` y `/tareas/:tareaId`; área de permisos **01**. Estado: `openspec/changes/archive/2026-12-06-req012-tareas-alertas/` (brechas `P-TAR-*` en `verify-report.md`).
- Tareas `TAR-0001` (candado `pg_advisory_xact_lock`), origen+referencia únicos (integración idempotente), responsable y supervisor opcional, evidencias en `expediente_digital` área 01. **El semáforo nunca se guarda**: `calcularSemaforo` (shared) con umbral configurable (`tarea_config`, de fábrica 3 días); fecha original (`vencimiento_original`) se conserva al reprogramar.
- Historial `tarea_evento` y auditoría de solo inserción; reasignar/reprogramar/reabrir/cancelar exigen motivo. Mutaciones con `SELECT … FOR UPDATE` de la tarea (doble cierre → 201+409).
- **Permisos mixtos**: `leer` ve todas, `crear` crea tareas y series, `editar` reasigna/reprograma/cancela, `aprobar` procesa alertas y configura, `exportar` Excel. Responsable y supervisor ven y actualizan sus tareas sin permiso de área (lo valida `TareasService`, no el guard). Con validación configurada cierra el supervisor o quien tenga `aprobar`.
- Alertas (ASIGNACION, PROXIMA, VENCIMIENTO, VENCIDA, ESCALAMIENTO) únicas por (tarea, tipo, destinatario); `POST /tareas/alertas/procesar` (sin cron) envía fuera de la transacción y reintenta las fallidas. Series recurrentes: instancias únicas por (serie, fecha).
- Reglas puras en `packages/shared/src/tareas.ts`; tras cambiarlas, `pnpm --filter @zulu/shared build`.

## Mantenimiento (REQ-014, implementado el 2026-12-06)

- API `apps/api/src/mantenimiento/` (`/api/v1/mantenimiento`), web `/mantenimiento` y `/mantenimiento/ordenes/:ordenId`; área de permisos **05**. Estado: `openspec/changes/archive/2026-12-06-req014-mantenimiento/` (brechas `P-MAN-*` en `verify-report.md`).
- Activos (`mant_activo`, código único), planes recurrentes (`mant_plan`, checklist) y órdenes `OT-0001` (candado `pg_advisory_xact_lock`). Generar un plan crea una sola orden por (plan, fecha). Evidencias en `expediente_digital` área 05 con categorías «Evidencia antes/durante/después».
- **El costo real y el semáforo nunca se guardan** (suma de `mant_costo`, `semaforoOrden`); solo el estimado. `mant_costo`, `mant_evento` y `mant_revision` son de solo inserción. Reprogramar exige motivo y conserva `plazo_original`.
- Cierre: diagnóstico, trabajo realizado y checklist completo para enviar a revisión; aprobar exige evidencia antes y después (o excepción documentada por quien tiene `aprobar`) y un supervisor/aprobador **distinto del ejecutor** («No tiene permiso para aprobar»); devolver exige motivo. Mutaciones con `SELECT … FOR UPDATE` de la orden.
- Permisos mixtos: `leer` ve todas · `crear` activos, planes y órdenes · `editar` reasigna, reprograma, cancela, vincula gasto · `aprobar` cierre y alertas · `exportar` Excel. Ejecutor y supervisor ven y actualizan sus órdenes sin permiso de área.
- Reglas puras en `packages/shared/src/mantenimiento.ts`; tras cambiarlas, `pnpm --filter @zulu/shared build`.

## Informes (REQ-015, implementado el 2026-12-06)

- API `apps/api/src/informes/` (`/api/v1/informes`), web `/informes` y `/informes/:informeId`. Estado: `openspec/changes/archive/2026-12-06-req015-informes/` (brechas `P-INF-*`).
- Un `informe` (INF-0001, tipo ADMINISTRATIVO/FINANCIERO/OPERATIVO, período) tiene `informe_version` con estado BORRADOR→EN_REVISION→APROBADO→PUBLICADO→ARCHIVADO y **contenido = instantánea JSON** de las fuentes (`informes.fuentes.ts`): los módulos de origen siguen siendo la fuente oficial; nada se duplica. Un trigger impide modificar una versión publicada; corregir = nueva versión. Revisiones, exportaciones y eventos son de solo inserción.
- **Datos faltantes nunca se rellenan con cero**: fuente `SIN_DATOS`/`NO_DISPONIBLE` («Fuente no disponible»), indicador `null` («No aplica», p. ej. presupuesto en cero) y `incompleto`. Comparativo contra el período equivalente (`periodoEquivalente`); sin base no hay variación.
- Permisos por tipo (sin área propia): administrativo→01, financiero→02, operativo→05. `crear`/`editar` elaboran, `aprobar` aprueba, devuelve (motivo), publica y archiva con revisor ≠ autor, `exportar` PDF/Excel. Destinatarios de una versión publicada la leen sin permiso de área. Consulta de informes financieros y exportaciones quedan en la bitácora.
- Programación (`informe_programacion`) idempotente por (programación, período); se ejecuta con el botón (sin cron) y deja borradores.
- Reglas puras en `packages/shared/src/informes.ts`; tras cambiarlas, `pnpm --filter @zulu/shared build`.

## Reserva de zonas comunes (REQ-016, implementado el 2026-12-06)

- API `apps/api/src/reservas/` (`/api/v1/reservas`), web `/reservas` y `/reservas/:reservaId`; área de permisos **01**. Estado: `openspec/changes/archive/2026-12-06-req016-reservas/` (brechas `P-RES-*`).
- Zonas (`res_zona`, sin valores precargados), reservas `RES-0001` (candado `pg_advisory_xact_lock`, `claveIdempotencia`), bloqueos, pagos (COBRO/DEPÓSITO únicos por reserva), eventos y novedades de solo inserción, notificaciones únicas por (reserva, evento). Franjas en `timestamptz` calculadas en hora de Bogotá (`instanteLocal`, UTC−5).
- **Autorizar** bloquea la zona y luego la reserva (`FOR UPDATE`, orden fijo), rechaza cruces con reservas autorizadas y bloqueos («Franja no disponible»; franjas contiguas válidas) y exige pagos VALIDADOS («Pago pendiente de validación»). Las pendientes no garantizan disponibilidad. Reprogramar es una propuesta que deja la original vigente hasta confirmarla; los bloqueos no desplazan reservas autorizadas.
- Pagos: registrar referencia (`editar`), validar/rechazar/devolver exige `aprobar` en el área **02**; la devolución del depósito requiere soporte y reserva cerrada. Finalizar solo después del uso. Ocupación efectiva = horas autorizadas o finalizadas / horas habilitadas (sin canceladas); `null` si no hay horas.
- Permisos: `leer` consulta · `crear` radica · `editar` zonas, bloqueos, cancela, reprograma, finaliza, novedades · `aprobar` autoriza, rechaza, confirma reprogramación y recordatorios · `exportar` Excel.
- Reglas puras en `packages/shared/src/reservas.ts`; tras cambiarlas, `pnpm --filter @zulu/shared build`.

## Reglamento y cumplimiento (REQ-017, implementado el 2026-12-06)

- API `apps/api/src/reglamento/` (`/api/v1/reglamento`), web `/reglamento` y `/reglamento/casos/:casoId`; área de permisos **04**. Estado: `openspec/changes/archive/2026-12-06-req017-reglamento/` (brechas `P-REG-*`).
- Normativa versionada (`reg_norma` → `reg_norma_version` BORRADOR→APROBADA→PUBLICADA→SUPERADA → `reg_articulo`, solo inserción; un trigger impide agregar artículos fuera de borrador). Publicar supera la versión anterior sin tocar su texto. El caso se vincula al artículo cuya versión estaba vigente en la **fecha de los hechos** («Seleccione artículo y versión»).
- Casos `REG-0001` (candado `pg_advisory_xact_lock`, `claveIdempotencia`), expediente digital confidencial área 04. Una denuncia es presunto incumplimiento, nunca infracción probada. Mutaciones con `SELECT … FOR UPDATE` del caso.
- Debido proceso: decidir (salvo ARCHIVO) exige requerimiento notificado con constancia, descargos **o** término vencido y última revisión de garantías APROBADA («Falta revisión del debido proceso»). Sanción solo por CONSEJO/ASAMBLEA; comité no sanciona. Compromisos de una sanción exigen FIRME («Decisión pendiente de firmeza»). Cierre exige motivo y sin compromisos pendientes.
- Actuaciones, notificaciones, revisiones y decisiones son de solo inserción. El semáforo de compromisos se deriva. Términos en días calendario ingresados por quien notifica; no hay multas ni plazos precargados.
- Permisos: `leer` consulta · `crear` radica, actuaciones y notificaciones · `editar` normativa en borrador, recursos y compromisos · `aprobar` aprueba/publica normativa, revisa garantías, decide, resuelve recursos, firmeza y cierra · `exportar` Excel.
- Reglas puras en `packages/shared/src/reglamento.ts`; tras cambiarlas, `pnpm --filter @zulu/shared build`.

## Auditoría (REQ-023, implementada el 2026-12-11)

- API `apps/api/src/auditoria/` (`/api/v1/auditoria`), web `/auditoria`; área de permisos **01** (sin área nueva). Estado: `openspec/changes/req023-auditoria/` (brechas `P-AUD-*`).
- `AuditoriaService.registrar*` sigue igual para todos los módulos y ahora clasifica cada evento (`clasificarEvento` en `packages/shared/src/auditoria-clasificacion.ts`: módulo, tipo de operación, criticidad; las acciones nuevas deben seguir la convención `modulo.verbo_participio` o caen en «Otro»). `criticidad` opcional en el evento para forzarla.
- **La numeración y la huella SHA-256 encadenada por copropiedad las asigna el trigger `auditoria_encadenar`** (candado `pg_advisory_xact_lock`; la función SQL `auditoria_calcular_hash` sirve también para verificar). **Trigger de inmutabilidad**: ni el propietario puede UPDATE/DELETE/TRUNCATE. Las pruebas que limpian la bitácora usan `borrarAuditoria`/`manipularAuditoria` (`test/helpers/entorno.ts`: DDL con el rol propietario).
- Eventos globales de autenticación (sin `condominio_id`) los lee cada copropiedad donde el actor tiene membresía (política RLS); forman su propia cadena.
- **Nunca** guardar ni devolver credenciales: `sanitizar.ts` (claves sensibles y valores tipo JWT/Bearer); también se sanea al leer.
- Consultas sensibles: `@AuditarConsulta(accion, objetoTipo, parametro)` (interceptor global) en los detalles de cartera, recaudos y gastos; la consulta de la bitácora y su exportación se auditan (`auditoria.consultada`, `auditoria.exportada`).
- Endpoints: `GET eventos` (filtros, cursor) · `GET objetos/:tipo/:id/historial` · `GET resumen` · `GET exportar?formato=xlsx|pdf` · `GET|PUT alertas/reglas` · `POST alertas/procesar` · `GET alertas?estado` · `POST alertas/:id/atender` (nota obligatoria, una sola vez) · `POST integridad/verificar` · `GET integridad/ultima` (JSON `null` si nunca) · `GET|PUT retencion`. Alertas idempotentes por (regla, actor, ventana fija); el programador también las procesa.
- **Solo el ADMINISTRADOR** accede (`@RequiereCondominio({ roles: ['ADMINISTRADOR'] })`, opción `roles` del guard; ruta y menú web igual). Dentro de eso: `leer` consulta, historial, resumen, alertas y reglas · `exportar` informes · `aprobar` procesar/atender alertas, configurar reglas y conservación, verificar integridad. Superadmin solo con acceso excepcional. Sin rol Auditor/Revisoría Fiscal ni acceso del Consejo (P-GEN-1, P-AUD-2).
- Conservación: solo configurable (mínimo 60 meses, supuesto; por defecto 120); **no hay depuración**.
- Pruebas: `test/auditoria.int.spec.ts`; reglas puras en `packages/shared/src/auditoria-clasificacion.spec.ts`.

## Conciliación bancaria y tesorería (REQ-018, implementado el 2026-12-11)

- API `apps/api/src/tesoreria/` (`/api/v1/tesoreria`), web `/tesoreria`; área de permisos **02**, pero **solo ADMINISTRADOR y CONTADOR** (`@RequiereCondominio({ roles })`). Brechas `P-TES-*` en `docs/PENDIENTES-GENERAL.md`.
- Tablas RLS `tes_*`: `tes_cuenta` (solo últimos 4 dígitos del número), `tes_extracto` + `tes_movimiento` (solo inserción; valor con signo, huella SHA-256 única por cuenta para detectar duplicados), `tes_vinculo` (cruce con RECAUDO/GASTO/TRANSFERENCIA/MANUAL; se deshace marcándolo, nunca se borra), `tes_partida` (`PP-0001`), `tes_transferencia` (idempotente), `tes_conciliacion` (BORRADOR→EN_REVISION→APROBADA→CERRADA) y `tes_evento`.
- **El saldo nunca se guarda**: saldo banco = saldo inicial + Σ movimientos; saldo libros = banco − movimientos sin cruce activo. Importar valida el cuadre (saldo inicial + Σ = saldo final) y reporta filas con error sin rellenar. Los archivos CSV se decodifican como UTF-8 (si no, XLSX corrompe las tildes de los encabezados).
- Cruce automático solo con candidato único (`sugerirCruce`, mismo valor ±5 días; la referencia desempata). Un recaudo/egreso solo puede estar cruzado una vez. Las mutaciones serializan con `FOR UPDATE` de la **cuenta** (los movimientos no tienen UPDATE para `zulu_app`).
- Enviar exige extracto cuadrado y ningún movimiento sin cruce ni partida; aprobar exige otra persona («No puede aprobar su propia conciliación»); un trigger rechaza movimientos y transferencias en un período CERRADO («Período cerrado») y el servicio bloquea cruces, partidas e importaciones también en revisión/aprobada.
- Permisos: `leer` consulta · `crear` cuentas, extractos, cruces y partidas · `editar` transferencias, resolver partidas, enviar a revisión · `aprobar` aprobar/devolver/cerrar/reabrir y deshacer cruces · `exportar` Excel. Auditoría `tesoreria.*` (módulo TESORERIA en la clasificación).
- Pruebas: `src/tesoreria/tesoreria.reglas.spec.ts`, `test/tesoreria.int.spec.ts`, `src/paginas/Tesoreria.test.tsx`.

## Múltiples condominios (REQ-022, implementado el 2026-12-11)

- API `apps/api/src/multicondominio/` (`/api/v1/multicondominio`), web `/copropiedad` (perfil) y `/panel-copropiedades`. Brechas `P-MUL-*` en `docs/PENDIENTES-GENERAL.md`. El aislamiento ya existía (RLS, membresías, `X-Condominio-Id`); esto agrega perfil, identidad visual, estado y panel.
- `condominio` tiene `estado` (ACTIVO/INACTIVO), dirección, ciudad, representante, teléfono, correo, `color_primario`, `logo_data` (data URL ≤150 KB) y `membrete`. **Nunca se borra: se inactiva** (`PATCH /admin/condominios/:id/estado`, solo superadmin, motivo obligatorio). `CondominioGuard` responde 403 «La copropiedad está inactiva» (el superadmin sigue gestionando desde `/admin`).
- Perfil: `GET /multicondominio/perfil` (cualquier miembro) · `PATCH` solo ADMINISTRADOR; superadmin `PATCH /admin/condominios/:id/perfil`. La auditoría (`condominio.perfil_actualizado`, `condominio.inactivado`, `condominio.reactivado`) **no guarda el logo**, solo `tieneLogo`.
- Panel `GET /multicondominio/panel` (sin `X-Condominio-Id`): recorre las membresías del usuario y consulta cada copropiedad con su propio `withTenant`; cada indicador respeta `evaluarPermiso` y es `null` (se muestra «—») si no tiene acceso, nunca cero. El consolidado suma solo lo calculado; las inactivas no aportan.
- `/auth/yo` devuelve `estado`, `logoData` y `colorPrimario` por copropiedad; el encabezado oculta las inactivas y `/elegir-condominio` las muestra deshabilitadas. Las funciones `app_condominios()` y `app_membresias_de_usuario()` se ampliaron con esos campos.
- Pruebas: `test/multicondominio.int.spec.ts` y `src/paginas/Multicondominio.test.tsx`.

## Portal de propietarios (REQ-021, implementado el 2026-12-11)

- API `apps/api/src/portal/` (`/api/v1/portal` para el propietario, `/api/v1/portal-admin` para la Administración), web `/portal/*` y `/portal-admin`. Brechas `P-POR-*` en `docs/PENDIENTES-GENERAL.md`.
- Nuevo rol **`PROPIETARIO`** (sin permisos de área, matriz vacía) con membresía en la copropiedad. Todo lo que ve o hace se acota en `PortalService` a sus unidades vinculadas en `portal_acceso` (usuario + unidad + perfil PROPIETARIO/ARRENDATARIO/RESIDENTE); lo ajeno responde **404** sin revelar que existe. El perfil propietario además exige titularidad VALIDADA y vigente: al terminar la titularidad pierde esa unidad.
- Capacidades por perfil en `packages/shared/src/portal.ts` (`puedeEnPortal`; supuesto, P-POR-2). El portal **reutiliza** CarteraService (proyección explícita, sin gestiones de cobro), RecaudosService (reportar pago = recaudo PENDIENTE que verifica la Administración; no baja el saldo), PqrsService y ReservasService; no duplica reglas.
- Acceso: lo otorga el personal (`@RequierePermiso('01', …)`) en `/portal-admin` (crea el usuario si no existe y envía la invitación; solo propietario exige un titular validado). No hay autoregistro. Revocar desactiva el vínculo y, si no quedan otros, la membresía.
- **Comprobantes por mes** (`GET /portal/unidades/:id/meses`, `mesesDelPortal`): de enero al mes actual (Bogotá) más meses anteriores con cuota pendiente; nunca futuros ni fecha de pago futura. `POST /portal/pagos` es multipart, con `periodo` y archivo obligatorios (se guardan en la misma transacción, `recaudo.periodo`). Varios comprobantes por mes.
- Tablas RLS: `portal_acceso`, `portal_comunicado` (anulable, nunca se borra), `portal_visitante`. Medios de pago autorizados: `condominio.config.mediosPago` (informativos).
- El menú solo muestra a `PROPIETARIO` los ítems que listan su rol; `/` lo redirige a `/portal`. Los módulos internos responden 403 al rol.
- Demo: `PORTAL_DEMO_PASSWORD='…' pnpm --filter @zulu/api exec tsx prisma/seed-portal-demo.ts` crea «Conjunto Demo Portal (datos ficticios)» (NIT `DEMO-PORTAL-001`) con usuarios `propietario.demo@`, `arrendatario.demo@`, `residente.demo@` y `admin.demo@portal.test` (la contraseña NO está en el código). Idempotente: si existe, solo restablece las contraseñas.
- Pruebas: `test/portal.int.spec.ts` y `src/paginas/portal/Portal.test.tsx`.

## Generación de documentos (REQ-019, implementado el 2026-12-11)

- API `apps/api/src/generacion/` (`/api/v1/generacion`), web `/generacion`, `/generacion/documentos/:id`, `/generacion/plantillas/:id`; permisos por tipo de documento (`AREA_TIPO_DOCUMENTO`: 01 comunicados/circulares/certificaciones/cartas, 08 PQRS, 02 requerimiento de pago, 04 jurídico). Brechas `P-GDO-*` en `docs/PENDIENTES-GENERAL.md`.
- **Sin IA**: plantillas con variables `{{modulo.campo}}` (catálogo agrupado por módulo en `packages/shared/src/generacion-documentos.ts`) y `{{manual.nombre}}` (se piden al generar). Dato faltante o sin acceso ⇒ `[PENDIENTE: etiqueta]`, nunca se inventa; no se puede aprobar con marcas pendientes.
- Plantillas `gen_plantilla` → versiones BORRADOR→PUBLICADA→SUPERADA (trigger: texto inmutable fuera de borrador); 7 modelos editables se instalan al primer uso. Documentos `DOC-0001` (candado, `claveIdempotencia`) BORRADOR→EN_REVISION→APROBADO/ANULADO; versiones y eventos de solo inserción; aprobar exige `aprobar` y persona distinta del autor.
- Solo un documento APROBADO se exporta (PDF con pdfkit, Word con `docx`) y se envía por correo (PDF adjunto, único por documento+versión+correo; fallidos se reintentan). Cada exportación guarda su SHA-256. Firmas autorizadas administrables (`gen_firma`, imagen ≤150 KB) que se estampan solo cuando esa misma persona aprueba. La auditoría no guarda correos ni contenido.
- **Editor visual TipTap** (`apps/web/src/componentes/editor/`, carga diferida). Se sigue guardando texto plano con marcas (`# `, `## `, `- `, `1. `, `---`, `[centro]`, `[derecha]`, `[b]`, `[i]`, `[u]`), que entiende `aBloques` para la vista previa, el PDF y Word. Un formato nuevo exige tocar `aBloques`, `formato.ts`, `VistaDocumento` y `generacion.exportacion.ts`.
- Reglas puras en `packages/shared/src/generacion-documentos.ts`; tras cambiarlas, `pnpm --filter @zulu/shared build`.
- Pruebas: `test/generacion.int.spec.ts`, `generacion-documentos.spec.ts`, `src/paginas/Generacion.test.tsx`.

## Reuniones, transcripción y actas (REQ-020, implementado el 2026-12-15)

- API `apps/api/src/reuniones/` (`/api/v1/reuniones`), web `/reuniones`, `/reuniones/:reunionId` y `/reuniones/configuracion`; área de permisos **09**. Estado: `openspec/changes/req020-reuniones-actas/` (brechas `P-REU-*`).
- Reuniones `REU-0001` (candado `pg_advisory_xact_lock`, `claveIdempotencia`), expediente digital confidencial área 09, participantes con coeficiente (el quórum es `null` si falta alguno: nunca se rellena con cero). Grabaciones: exigen autorización registrada, se guardan **cifradas** en `DOCUMENTOS_STORAGE_PATH/<cop>/reuniones/…` con SHA-256 y se reproducen con soporte de rangos; alterar el archivo se detecta (400).
- **Proveedores conectables** (`reu_proveedor`, por copropiedad, pantalla `/reuniones/configuracion`, `aprobar`): TRANSCRIPCION = MANUAL | OPENAI_COMPATIBLE | SIMULADO; REDACCION = PLANTILLA | ANTHROPIC | OPENAI_COMPATIBLE. Los externos exigen clave (cifrada con `DOCUMENTOS_ENC_KEY`, nunca se devuelve ni se audita) y confirmar el tratamiento de datos (Ley 1581); endpoints solo https y no a redes internas. Sin proveedor todo funciona con texto pegado y plantillas.
- **No inventar**: lo que propone la herramienta (reglas o IA) nace `SUGERIDA`, apunta a un segmento de la transcripción (la IA que cite un segmento inexistente se descarta) y solo lo `VALIDADA` por una persona entra al acta; votaciones sin conteo quedan `[PENDIENTE: …]`. Compromisos validados → tarea (`TareasService`, origen OTRO, idempotente por compromiso).
- Segmentos de transcripción: el texto original se conserva y cada corrección queda en `reu_segmento_edicion` (solo inserción).
- Acta: `reu_acta` → `reu_acta_version` BORRADOR→EN_REVISION→APROBADA→PUBLICADA (SUPERADA/ANULADA). Aprobar/devolver exige `aprobar` y persona distinta del autor; no se aprueba con marcas `[PENDIENTE: …]`; los firmantes se definen al enviar a revisión y firman uno a uno (huella SHA-256); publicar exige todas las firmas. Un trigger impide cambiar el texto fuera de borrador y tocar una versión publicada o una firma puesta. Exporta PDF/Word con las funciones de `generacion.exportacion.ts` (solo aprobada/publicada).
- Reglas puras en `packages/shared/src/reuniones.ts`; tras cambiarlas, `pnpm --filter @zulu/shared build`. Auditoría `reunion.*` (módulo REUNIONES).
- Pruebas: `test/reuniones.int.spec.ts`, `src/reuniones/reuniones.reglas.spec.ts`, `reuniones.spec.ts` (shared), `src/paginas/Reuniones.test.tsx`.

## Scheduler de alertas (P-GEN-5, implementado el 2026-12-06)

- `apps/api/src/programador/`: intervalo en proceso, **desactivado por defecto** (`SCHEDULER_ACTIVO=true`, `SCHEDULER_INTERVALO_MIN`, en producción `ZULU_SCHEDULER_*` en `~/zuluu/.env`). Ejecuta alertas de contratos, tareas, mantenimiento, recordatorios de reservas, alertas de auditoría e informes programados por copropiedad, con `pg_try_advisory_lock` y auditoría `programador.*`.
- Enumera copropiedades con `app_programador_copropiedades()` (SECURITY DEFINER, solo con el setting `app.programador`). Sin usuario de sistema: cada acción se atribuye al destinatario o creador (P-GEN-5b).
- E2E locales: `apps/web/e2e/recorridos-modulos.spec.ts` (`pnpm test:e2e`).

## Producción

- https://cesarvargas.tech/zulu · servidor `cvargas@147.93.1.252`, carpeta `~/zuluu` (código sincronizado con rsync, sin git) · compose `docker-compose.production.yml` (servicios `db`, `migrate`, `api`, `web`; nginx del host → `127.0.0.1:8301`).
- Secretos solo en `~/zuluu/.env` del servidor (`ZULU_*`, ver `deploy/env.production.example`; SMTP Gmail con clave de aplicación).
- Desplegar: respaldo `pg_dump` en `~/backups/zulu/` → `rsync` de `apps` y `packages` (excluir node_modules, dist, .env, `._*`) y archivos raíz → `docker compose -f docker-compose.production.yml build && up -d` (migrate aplica migraciones) → verificar `/zulu/api/v1/health`.

## Respaldo y datos personales (REQ-024, desplegado 2026-12-14)

- `deploy/respaldo/` (cifrado gpg con clave pública, retención, cron, restauración de prueba); manual en `docs/manuales/REQ-024-continuidad.md`. Tras tocar un script: `bash deploy/respaldo/probar.sh`.
- API `respaldos` (solo superadmin, `/admin/respaldos`): la API no ejecuta respaldos; guarda política y solicitudes y el script del servidor las lee. `respaldo_ejecucion` es de solo lectura para `zulu_app`.
- Documentos en disco cifrados (`documentos/cifrado-archivos.ts`, `DOCUMENTOS_ENC_KEY`): leer y escribir siempre con esas funciones.
- Manual para personas: `docs/manuales/REQ-024-continuidad.md`.
- Textos legales (`/datos-personales`): editor visual de Generación con variables de la copropiedad y fechas (`packages/shared/src/datos-personales.ts`, plantillas base incluidas). Al guardar se congela el texto resuelto (`politica_final`, `autorizacion_final`); no se aprueba con datos por completar ni se admiten variables de personas.
- API `datos-personales` (área 01, Ley 1581): autorizaciones y solicitudes con RLS, sin borrado. Estado: `openspec/changes/req024-respaldo-proteccion/`.

## Web (`apps/web`)

- React 19 + React Router 7 + TanStack Query. Estilos: Bootstrap 5 + React-Bootstrap con tema Sass en `src/estilos/` (skill `dashboard-bootstrap`). Layout en `src/componentes/layout/` (AppShell, Sidebar, menú en `navegacion.ts`). Rutas en `src/rutas.tsx`; sesión en `src/sesion/` (token solo en memoria, renovación con cookie y Web Locks).
- Llamar al API siempre con `api()` de `src/api/cliente.ts` (agrega token y `X-Condominio-Id`, renueva ante 401). Endpoints donde 401 es una respuesta válida usan `renovarEn401: false`.
- Componentes base en `src/componentes/ui.tsx` sobre React-Bootstrap (`Campo`, `Boton`, `Alerta`, `Etiqueta`, `Tarjeta`) + `DialogoConfirmacion` (Modal) + `dashboard/` (`PageHeader`, `KpiCard`, `Semaforo`, `EstadoVacio`). Estados siempre con texto, no solo color.
- **Listas desplegables: siempre `Combo`** (`src/componentes/Combo.tsx`), nunca `Form.Select` ni `<select>`. Mismas propiedades y `<option>` como hijos (no insertar opciones por DOM); buscador en escritorio y pantalla completa en celular. En pruebas: `elegirOpcion` (`src/test/combo.ts`) y `elegir` (`e2e/ayudas.ts`).
- Áreas en orden: usar `AREA_CODIGOS` de `@zulu/shared`, nunca `Object.keys(AREAS)`.

## Flujo de trabajo: Spec-Driven Development

**Pendientes de todos los módulos: `docs/PENDIENTES-GENERAL.md`** (códigos `P-…`; actualizar al cerrar uno o al dejar brechas).

Cambios no triviales siguen SDD con persistencia **openspec** (`openspec/`):
`/sdd-explore` → `/sdd-propose` → `/sdd-spec` → `/sdd-design` → `/sdd-tasks` → `/sdd-apply` → `/sdd-verify` → `/sdd-archive`.
strict-tdd-mode: enabled

## Skills del proyecto (`.claude/skills/`)

- `zulu-domain` — invariantes de negocio, roles, glosario, pruebas de aceptación.
- `nest-module` — estructura y reglas para módulos del API.
- `prisma-tenant-table` — tablas, migraciones y RLS.
- `dashboard-bootstrap` — UI premium con Bootstrap 5 / React-Bootstrap: tema ZULU, layout con barra lateral, KPIs, semáforos, formularios, migración desde Tailwind.

Skills de usuario útiles: `sdd-*` (flujo), `dataviz` (gráficos y KPIs), `ui-ux-pro-max` / `better-accessibility` / `better-writing` (UI en español, accesible), `playwright-cli` (E2E), `security-review` / `code-review` (antes de PR).
