# ZULU ADMIN · Pendientes generales por módulo

Documento macro. Corte: **2026-12-06**. Se actualiza cuando se cierra un pendiente (tachar con fecha) o cuando un cambio nuevo deja brechas. Cada ítem tiene un código estable (`P-…`) para citarlo en tareas de TodoTask.

**Cómo leerlo:** *Implementado* = código y pruebas locales completos. *Desplegado* = en https://cesarvargas.tech/zulu. *Aceptado* = validado por ZULU / piloto Majagua (ningún módulo está aceptado todavía). Los cambios archivados están en `openspec/changes/archive/` y sus especificaciones vigentes en `openspec/specs/`.

## 0. Estado de un vistazo

| Módulo | TodoTask | Implementado | Desplegado | Aceptado | SDD |
|---|---|---|---|---|---|
| Acceso, roles, permisos, usuarios, membresías, 2FA | — | Sí | Sí | Parcial (matriz en borrador) | **Archivado 2026-12-06** (parametros-mfa) |
| REQ-003 Recaudos | — | Sí | Sí | No | **Archivado 2026-12-06** |
| REQ-004 Cartera | — | Sí | Sí | No | Activo (4.3, 4.4 abiertas) |
| REQ-005 Cuentas de cobro | TT-27 En proceso | Sí | Sí | No | Activo |
| REQ-006 Gestión documental | TT-28 Finalizada* | Sí | Sí | No | Activo (3.1–3.5 abiertas) |
| REQ-007 Ambiental y aguas | — | Sí | Sí | No | Activo (3.2–3.5 abiertas) |
| REQ-008 Jurídica | TT-35 En proceso | Sí | Sí (2026-12-05) | No | **Archivado 2026-12-06** |
| REQ-009 PQRS | TT-37 Finalizada* | Sí | Sí (2026-12-05) | No | **Archivado 2026-12-06** |
| REQ-010 Contratos de proveedores | TT-38 Finalizada* | Sí | Sí (2026-12-06) | No | **Archivado 2026-12-06** |
| REQ-012 Tareas y alertas | TT-41 Finalizada* | Sí (2026-12-06) | **Sí (2026-12-06)** | No | **Archivado 2026-12-06** |
| REQ-014 Mantenimiento | TT-42 Finalizada* | Sí (2026-12-06) | **Sí (2026-12-06)** | No | **Archivado 2026-12-06** |
| REQ-015 Informes | TT-43 Finalizada* | Sí (2026-12-06) | **Sí (2026-12-06)** | No | **Archivado 2026-12-06** |
| REQ-016 Reservas | TT-44 Finalizada* | Sí (2026-12-06) | **Sí (2026-12-06)** | No | **Archivado 2026-12-06** |
| REQ-011 Gastos y presupuestos | TT-39 Finalizada* | Sí (2026-12-06) | **Sí (2026-12-06)** | No | **Archivado 2026-12-06** |
| REQ-023 Auditoría | TT-51 | API Sí (2026-12-11); web en curso | No | No | Activo (`openspec/changes/req023-auditoria/`) |

\* «Finalizada» en TodoTask se marcó por decisión del usuario sin aceptación de ZULU en producción.

## 1. Transversales (afectan a varios módulos)

| Código | Pendiente | Detalle / acción |
|---|---|---|
| P-GEN-1 | Matriz de permisos en borrador | `packages/shared/src/permisos.ts` debe validarse con ZULU, en particular: Consejo sin áreas 03/04/08 (solo 06), asesor jurídico solo 03/04 (+02 lectura), rol Auditor inexistente (REQ-008/010 lo mencionan), ASISTENTE sin `aprobar`. |
| P-GEN-2 | Rama sin integrar | `cesarvargas1990/tareas` está 8 commits por delante de `main` y subida a origin; no hay PR ni fusión. Producción se despliega por rsync desde esta rama. Decidir PR/merge. |
| P-GEN-3 | Recorridos autenticados | Hechos en LOCAL con Playwright (`apps/web/e2e/recorridos-modulos.spec.ts`, 8/8): PQRS, contratos, jurídico, reservas y reglamento como administrador y aislamiento con otra copropiedad. Corrigieron 4 defectos web (PQRS asignar enviaba `{}`; reservas enviaba números como texto; reglamento: botones sin `submit` y unidad vacía al radicar). Sigue pendiente el recorrido en producción (requiere que ZULU o el usuario entre con su sesión). |
| P-GEN-4 | Pruebas E2E (Playwright) | Sin E2E de cartera, jurídico, PQRS ni contratos. Solo existen administrador/asistente/mfa/superadmin. |
| P-GEN-5 | Scheduler de alertas | Implementado en proceso y desactivado por defecto; cubre contratos, tareas, mantenimiento, recordatorios de reservas y programaciones de informes con aislamiento por copropiedad y candado entre réplicas. Las notificaciones siguen usando el correo existente; no se añadió WhatsApp ni alertas automáticas para jurídico/PQRS, que no tienen proceso de envío idempotente. |
| P-GEN-5b | Programaciones de informes sin permiso vigente | El scheduler ejecuta cada programación bajo su creador y conserva la comprobación de `09/aprobar`. Si el creador ya no tiene membresía activa o ese permiso, se registra el fallo y no se ejecuta; definir una delegación auditable solo si el negocio la requiere, sin ampliar permisos por defecto. |
| P-GEN-6 | Política de retención documental | Sin definir (REQ-006 §11, REQ-008 §11, REQ-010 §11). |
| P-GEN-7 | Despliegue manual | `.github/` (workflow) sin seguimiento en git y sin secretos en Actions (`ZULU_HOST`, `ZULU_SSH_USER`, `ZULU_SSH_KEY`, `ZULU_KNOWN_HOSTS`). El despliegue es rsync + compose a mano. |
| P-GEN-8 | Auditoría con hueco | Un cambio de clave hecho directo en BD (2026-11-19) no dejó evento de auditoría; esa persona debería cambiarla con «Olvidé mi contraseña». |
| P-GEN-9 | Archivos solo en el servidor | Documentos en almacenamiento local del servidor (decisión del usuario). Sin copia externa ni prueba de restauración (ver P-DOC-3). |
| ~~**P-GEN-10**~~ | *(cerrado 2026-12-06)* | Hooks de sesión en `sesion/useSesion.ts`; `SesionProvider.tsx` solo exporta el componente. |
| P-GEN-11 | Integración finanzas↔módulos | Contratos no se vinculan a pagos/cuentas por pagar/presupuesto (no existe ese vínculo en finanzas); jurídico solo referencia cartera en lectura. |
| P-GEN-12 | Reglas de dominio a confirmar con ZULU | Plazos legales de PQRS, anticipaciones de alerta de contratos (60/30/15/7), categorías documentales, reglas de renovación y liquidación, garantías exigibles. **Ningún término legal está precargado a propósito.** |

## 2. Por módulo

### Acceso, usuarios y 2FA — *archivado* (`archive/2026-12-06-parametros-mfa`)
- ~~**P-ACC-1**~~ *(cerrado 2026-12-06: `archive/2026-12-06-parametros-mfa/verify-report.md`)* — antes: `parametros-mfa` sin proposal/design/tasks ni archivo.
- **P-ACC-2** REQ-002 propietarios: importación real de propietarios y `POST /unidades` tras el arreglo del 500 (`Prisma.Decimal` en auditoría) no se reverificaron en producción.

### REQ-003 Recaudos — *archivado* (`archive/2026-12-06-req003-pagos-recaudos/verify-report.md`)
- ~~**P-REC-1**~~ *(cerrado 2026-12-06: 30 pruebas de integración + 42 unitarias en verde; verify y archivo completados)* — antes: sin `verify-report.md` ni archivo.
- **P-REC-2** Validación de ZULU (flujo de verificación/anulación, importación Excel).

### REQ-004 Cartera (`docs/requerimientos/REQ-004-estado-implementacion.md`)
- ~~**P-CAR-1**~~ *(cerrado 2026-12-06: `apps/web/e2e/recorridos-finanzas.spec.ts` recorre propietario, obligación, pago verificado, saldo y gestión; corrigió que Cartera mostrara el saldo anterior tras verificar un pago)*
- **P-CAR-2** Tarea 4.4: validar con ZULU los 6 supuestos: aprobación de ajustes por otra persona, **intereses de mora no calculados** (RN-11), orden de imputación, **saldo a favor no aplicable a una obligación** (hoy por ajuste crédito), conceptos/periodicidad, corte histórico.

### REQ-005 Cuentas de cobro (TT-27, sigue «En proceso»)
- ~~**P-COB-1**~~ *(cerrado 2026-12-06: `test/cuentas-cobro.int.spec.ts`)* — antes: Sin pruebas automáticas (incumple `strict-tdd-mode`): faltan aislamiento entre copropiedades, consecutivo concurrente, duplicados y anulación.
- ~~**P-COB-2**~~ *(cerrado 2026-12-06)* `ENVIADO` se muestra cuando SMTP acepta; debería decir «Aceptado por el servidor de correo» (`cuentas-cobro.service.ts` ~552).
- ~~**P-COB-3**~~ *(cerrado 2026-12-06: la búsqueda del historial se filtra en el API)* Filtros de historial solo en el navegador (el API `listar()` no filtra); «Aprobar y emitir» e «Historial» muestran la misma tabla.
- **P-COB-4** *(2026-12-06: etiquetas corregidas y acciones sin quedar tapadas)* Sigue sin aprobación/emisión en lote (el requerimiento no la pide).
- ~~**P-COB-5**~~ *(cerrado 2026-12-06 en local: periodo, borrador, aprobación, emisión, PDF, envío y anulación)*. Corrigió: la pantalla mostraba lotes y cifras inventadas «demo», y «Registrar envío» decía que no enviaba el correo cuando sí lo envía.

### REQ-006 Gestión documental (`openspec/changes/req006-gestion-documental/tasks.md`)
- **P-DOC-1** 3.1 aceptación funcional/permisos/RLS en entorno desplegado; 3.5 comprobación autenticada.
- **P-DOC-2** 3.2 verificar aislamiento entre dos condominios y perfiles restringidos.
- **P-DOC-3** 3.3 probar restauración completa de metadatos + binarios en entorno aislado.
- **P-DOC-4** 3.4 validación de Gerencia ZULU y aceptación del piloto Majagua.
- **P-DOC-5** Diferidos: OCR y búsqueda avanzada. La comparación de versiones (HU-05) solo muestra metadatos y conteo de líneas del texto extraído, sin diff de contenido.
- **P-DOC-6** Combos de Responsable/Propietario/Unidad desplegados sin confirmar con sesión autenticada que listan las opciones de la copropiedad.

### REQ-007 Ambiental y aguas
- ~~**P-AMB-1**~~ *(cerrado 2026-12-06: `test/ambiental.int.spec.ts`, 3 pruebas de RLS, roles, adjuntos, plazos y expedientes)* — antes: 3.2 No hay pruebas de integración propias (RLS, roles, adjuntos, plazos, separación de seis expedientes): es la brecha técnica más importante del módulo.
- **P-AMB-2** 3.3 demostrar flujos de aceptación en entorno de prueba; 3.5 verificar flujo autenticado y archivos en producción. *(2026-12-06: flujo recorrido en local; corrigió un error 500 que impedía reabrir un expediente después de editar su ficha. Falta producción.)*
- **P-AMB-3** 3.4 aprobación de Gerencia ZULU y validación de antecedentes por administración/asesoría (referencias del piloto marcadas «por verificar»).

### REQ-008 Gestión jurídica — *archivado* (`archive/2026-12-06-req008-gestion-juridica`)
- **P-JUR-1** Recorrido autenticado en producción (interfaz solo probada con servidor falso) y E2E apertura–cierre.
- **P-JUR-2** Validación de ZULU: roles/Consejo, alertas, cierre; aceptación del piloto → cerrar TT-35.
- **P-JUR-3** Brechas del verify-report: *(RLS directo con `zulu_app` cerrado 2026-12-06: `test/juridico-rls.int.spec.ts`)*; el asesor con `leer` ve el directorio de abogados (con identificación); alertas solo en app, anticipación fija de 7 días; Consejo sin área 04; sin rol Auditor; retención sin definir.

### REQ-009 PQRS — *archivado* (`archive/2026-12-06-req009-pqrs`)
- **P-PQRS-1** Recorrido autenticado en producción (radicar, asignar, responder con correo real, cerrar, consulta pública).
- **P-PQRS-2** ZULU debe aprobar plazos por tipo y festivos (no hay valores precargados), la matriz (asignar/plazos/festivos/anular solo con `aprobar`) y la redacción de mensajes.
- **P-PQRS-3** Sin formulario público de radicación, sin adjuntos propios (solo enlace al expediente digital área 08), sin aviso automático de vencimientos por correo, código de seguimiento no recuperable (solo hash).

### REQ-010 Contratos de proveedores — *archivado* (`archive/2026-12-06-req010-contratos-proveedores`)
- **P-CON-1** Recorrido autenticado en producción: crear proveedor y contrato, subir «Contrato firmado» en `/documentos`, activar, obligaciones recurrentes, otrosí, terminar con excepción.
- **P-CON-2** Validación de ZULU: anticipaciones, categorías, aprobaciones, reglas de renovación/liquidación, garantías exigibles.
- **P-CON-3** Brechas: alertas por botón (sin cron ni escalamiento); sin vínculo contrato↔pagos (CA-06 solo cubre valores y cumplimiento del contrato); Consejo/Auditor sin acceso al área 03; directorio de proveedores mínimo (sin categorías, documentos fiscales ni evaluación de proveedores); sin retención; subir la póliza/garantía como archivo se hace aparte en documentos.

### REQ-011 Gastos y presupuestos — *implementado y desplegado 2026-12-06* (`openspec/changes/archive/2026-12-06-req011-gastos-presupuestos/verify-report.md`)
- **P-GAS-1** ZULU debe definir la matriz de niveles (montos, rubros, aprobadores). Sin ella basta una aprobación con `aprobar`; el Consejo no tiene área 02 y no puede aprobar en el sistema.
- **P-GAS-2** Base contable de ejecución (causación vs. pago) sin definir; sin vínculo a pagos/cuentas por pagar; fondos restringidos, impuestos y anticipos no modelados.
- **P-GAS-3** Alertas 80 %/95 % solo en el tablero (sin correo/cron; ver P-GEN-5).
- **P-GAS-4** Modificaciones presupuestales sin documento de soporte versionado propio.
- **P-GAS-5** Cierre solo con tratamiento «liberar»; sin arrastre a la siguiente vigencia ni versiones de presupuesto.
- **P-GAS-6** Sin rol Auditor ni recorrido autenticado en producción. Recorrido E2E local completo desde 2026-12-06 (`apps/web/e2e/recorridos-gastos.spec.ts`, atendiendo TT-40): corrigió el alta de rubros, modificaciones y ejecuciones (enviaban el formulario vacío; igual la serie de Tareas), la creación de una segunda vigencia, y la carga de documentos sin fecha (REQ-006, afectaba a todos los módulos); añadió proveedor/contrato en la solicitud, columna «Inicial» e historial de movimientos (pantalla y Excel).

### REQ-012 Tareas y alertas (`openspec/changes/archive/2026-12-06-req012-tareas-alertas/verify-report.md`)
- **P-TAR-1** ZULU debe validar permisos, umbrales (3 días / escalamiento 1 día), canales, recordatorios y si el cierre exige validación; días calendario, no hábiles.
- **P-TAR-2** Alertas solo por correo y botón «Procesar alertas»; sin cron, WhatsApp ni bandeja de notificaciones (ver P-GEN-5).
- **P-TAR-3** Los módulos jurídico, PQRS, contratos y gastos aún no crean tareas por su cuenta (existe la creación idempotente por origen+referencia).
- **P-TAR-4** Sin rol Auditor; Consejo no ve tareas ajenas; calendario como lista por día; sin recorrido autenticado en producción ni E2E.

### REQ-014 Mantenimiento (`openspec/changes/archive/2026-12-06-req014-mantenimiento/verify-report.md`)
- **P-MAN-1** ZULU debe validar la matriz (área 05: Operaciones crea y edita; solo el administrador aprueba), el umbral del semáforo (3 días), la lista de evidencias obligatorias (antes y después) y quién puede documentar una excepción de cierre.
- **P-MAN-2** Sin usuario externo de proveedor (el proveedor es un dato de la orden; no ve ni actualiza órdenes) ni inventario de repuestos.
- **P-MAN-3** El vínculo con gastos (REQ-011) y contratos (REQ-010) es solo una referencia: no concilia el costo real contra la ejecución presupuestal ni genera la solicitud de gasto.
- **P-MAN-4** Alertas solo por correo y botón «Procesar alertas» (ver P-GEN-5); sin cron ni WhatsApp. Calendario como lista por día. Sin QR/código de barras por activo.
- **P-MAN-5** Sin rol Auditor; sin recorrido autenticado en producción ni E2E; la carga de fotos usa el flujo de documentos genérico (REQ-006), sin vista previa ni compresión.

### REQ-015 Informes (`openspec/changes/archive/2026-12-06-req015-informes/verify-report.md`)
- **P-INF-1** ZULU debe confirmar el catálogo de indicadores, fuentes contables y criterios de corte, periodicidad, destinatarios, formatos institucionales, matriz de aprobación y política de conservación (§12 del requerimiento).
- **P-INF-2** Permisos propuestos por tipo (administrativo→área 01, financiero→02, operativo→05; aprobar exige `aprobar` en esa área y revisor ≠ autor): un informe operativo o administrativo escrito por el administrador solo lo aprueba otra persona con `aprobar`, hoy ninguna. Sin rol Auditor ni Consejo con área propia (los destinatarios lo ven al publicarse).
- **P-INF-3** Programación solo por botón «Ejecutar programaciones» (sin cron; ver P-GEN-5); los informes programados quedan en borrador. Sin gráficos (indicadores en tablas), PDF sin identidad institucional, sin comparativo en vista de Excel por sección.
- **P-INF-4** Las secciones cubren cartera, recaudo, causación, gastos, presupuesto, PQRS, contratos, jurídico (solo agregados), tareas, documentos y mantenimiento; no incluyen contabilidad general, novedades ni seguridad. Ejecución presupuestal global (sin desglose por rubro).
- **P-INF-5** Sin recorrido autenticado en producción ni E2E; el informe es una instantánea: no se recalcula al cambiar los módulos de origen (se crea una nueva versión).

### REQ-016 Reserva de zonas comunes (`openspec/changes/archive/2026-12-06-req016-reservas/verify-report.md`)
- **P-RES-1** ZULU debe confirmar zonas reservables, horarios, aforos, tarifas, depósitos, anticipación, reglas de cancelación, restricciones, responsables, canales de notificación y retención (§12). Los valores de las pruebas son ficticios; ninguna zona viene precargada.
- **P-RES-2** No hay portal de residentes ni rol Portería: la administración radica en nombre de la unidad o el propietario y todo el área 01 se consulta con `leer` (la disponibilidad solo muestra franjas y códigos). Falta restringir por inmueble y un rol de portería con la lista de reservas autorizadas del día.
- **P-RES-3** Pagos y depósitos son referencias: no generan cobro en cartera ni conciliación con recaudos; no se restringe por mora (RN-06 exige política validada). Soportes como texto/referencia, sin carga de archivo propia (usar el expediente digital de la reserva, área 01).
- **P-RES-4** Recordatorios por botón (sin cron; ver P-GEN-5); solo correo. Reprogramar es una propuesta que confirma quien tiene `aprobar`; los bloqueos no desplazan reservas autorizadas (se cancelan o reprograman antes). Sin reservas recurrentes ni lista de espera.
- **P-RES-5** Sin rol Auditor, sin recorrido autenticado en producción ni E2E; el vínculo bloqueo↔orden de mantenimiento es una referencia (no bloquea automáticamente al programar mantenimiento).

### REQ-017 Reglamento y cumplimiento (`openspec/changes/archive/2026-12-06-req017-reglamento/verify-report.md`)
- **P-REG-1** Asesoría jurídica debe validar el procedimiento: competencia (sanción solo del consejo o la asamblea; el comité solo asesora), términos de descargos y recurso (se ingresan por quien notifica, sin valores precargados), efectos de la firmeza y la propia redacción de las garantías. No hay multas, sanciones ni plazos precargados.
- **P-REG-2** Términos en días calendario (sin días hábiles ni festivos; ver P-PQRS-festivos). Sin cálculo automático de caducidad ni prescripción.
- **P-REG-3** Sin portal de residentes ni rol Auditor: la administración radica a nombre del denunciante; todo el área 04 se consulta con `leer`. Falta restringir por caso y reservar la identidad del denunciante.
- **P-REG-4** Sanciones económicas no generan cobro en cartera ni restringen el uso de bienes comunes; los compromisos no crean tareas automáticas (indicador visual por semáforo). Reincidencia solo por referencia manual a un caso firme (misma unidad y artículo, verificada por el servicio).
- **P-REG-5** Evidencias y constancias son texto/referencias; las pruebas se cargan al expediente digital del caso (área 04, confidencial). Sin recorrido autenticado en producción ni E2E.

### REQ-023 Auditoría (`openspec/changes/req023-auditoria/verify-report.md`)
- **P-AUD-1** El mínimo de conservación (60 meses; 120 por defecto) es un supuesto: asesoría jurídica de ZULU debe fijarlo (Ley 675/2001, Ley 1581/2012). La política solo se configura e informa; **no hay depuración** (la inmutabilidad lo impide a propósito). Depurar o archivar requiere un procedimiento aprobado fuera de la aplicación (p. ej. particiones).
- **P-AUD-2** No existe rol Auditor/Revisoría Fiscal (P-GEN-1). Por decisión del 2026-12-11 la bitácora completa (consulta, exportación, alertas, integridad y retención) **solo la ve el ADMINISTRADOR** (`@RequiereCondominio({ roles: ['ADMINISTRADOR'] })` en `AuditoriaController`; el superadmin solo con acceso excepcional de lectura). Asistente, Contador y Consejo reciben 403. Falta definir con ZULU el rol Auditor/Revisoría Fiscal y el acceso del Consejo (el requisito los menciona «según sus permisos»).
- **P-AUD-3** La cadena SHA-256 y el trigger detectan alteraciones, eliminaciones y truncados respecto de la última verificación, pero quien administre la base de datos (DDL) podría desactivar el trigger y recalcular toda la cadena. Falta un anclaje externo (envío periódico de la última huella, almacenamiento WORM/object lock o firma).
- **P-AUD-4** Consultas auditadas: bitácora, detalle de obligación, estado de cuenta, recaudo y solicitud de gasto, más lo que ya registraban documentos, jurídico e informes. Los listados no se auditan (volumen) y otros detalles sensibles (PQRS, contratos, reglamento, propietarios) no registran consulta todavía; usar `@AuditarConsulta`.
- **P-AUD-5** Alertas: ventanas fijas (no deslizantes); «movimiento inusual» = anulaciones/reversos financieros reiterados (no hay detección por monto ni horario); sin notificación por correo; se procesan por botón o con el programador (desactivado por defecto, P-GEN-5).
- **P-AUD-6** Los eventos de autenticación no pertenecen a una copropiedad: se muestran a todas las copropiedades donde el usuario tiene membresía (incluida su IP). Validar el aviso de privacidad (Ley 1581). Un intento fallido con un correo inexistente solo queda en la cadena global (no es visible en la web).
- **P-AUD-7** La numeración y la huella toman un candado por copropiedad hasta el commit: una transacción larga que audite (p. ej. importaciones) serializa a las demás de esa copropiedad y, en teoría, podría provocar interbloqueos si se audita antes de bloquear otras filas. Medido: 100.000 inserciones ≈ 3 s.
- **P-AUD-8** El histórico previo a REQ-023 se numeró y encadenó en la migración (génesis) con una clasificación aproximada; la huella lo certifica desde esa fecha, no antes. La clasificación se basa en la convención de nombres de las acciones (`modulo.verbo_participio`): una acción nueva sin prefijo conocido cae en «Otro» (ajustar `auditoria-clasificacion.ts`).
- **P-AUD-9** Exportación limitada a los 20.000 eventos más recientes del filtro; sin firma del informe ni sellado de tiempo.
- **P-AUD-10** Sin recorrido E2E ni verificación en producción; sin aceptación de ZULU.

### REQ-022 · Administración de múltiples condominios (implementado el 2026-12-11)

- **P-MUL-1** Ya existían aislamiento RLS, membresías múltiples, roles y permisos por copropiedad, cambio de copropiedad sin cerrar sesión, agrupador y consola de superadmin; REQ-022 agrega perfil, identidad visual, inactivación y panel consolidado.
- **P-MUL-2** El logo y el membrete se guardan y se muestran en el encabezado y el panel, pero **aún no se aplican a los PDF/Excel e informes** de cada módulo (requiere tocar cada generador).
- **P-MUL-3** El panel consolidado solo trae 4 indicadores operativos (unidades, PQRS abiertas, tareas vencidas, órdenes abiertas). Los **informes financieros consolidados** entre copropiedades no existen: hoy cada informe (REQ-015) es de una copropiedad. Definir con ZULU qué usuario los ve y con qué cifras (independencia contable).
- **P-MUL-4** Inactivar solo lo hace el superadmin (no el administrador de la copropiedad) y bloquea a todos sus usuarios con «La copropiedad está inactiva»; los procesos automáticos del programador siguen enumerando copropiedades inactivas (revisar si deben omitirlas).
- **P-MUL-5** Parámetros de negocio «por copropiedad» (cuotas, intereses, calendarios, horarios, plantillas, flujos de aprobación) viven en cada módulo, no en una pantalla única; no hay un tablero central de parametrización.
- **P-MUL-6** Alta de copropiedad pide solo razón social, NIT y condominio; el resto de datos (dirección, representante, contacto) se completan luego en el perfil. Sin «estructura organizacional» propia más allá de roles/membresías.
- **P-MUL-7** Sin recorrido E2E del perfil/panel; sin aceptación de ZULU ni aviso de privacidad (Ley 1581) para el consolidado.

### REQ-018 · Conciliación bancaria y tesorería (implementado el 2026-12-11)

- **P-TES-1** **Acceso**: solo ADMINISTRADOR y CONTADOR (área 02) por segregación de funciones; el ASISTENTE (que registra pagos) no ve la tesorería. Validar con ZULU si el Consejo o la Revisoría Fiscal deben consultar en solo lectura.
- **P-TES-2** **Libros**: la contabilidad no existe como módulo. «Saldo según libros» = saldo inicial + movimientos bancarios conciliados con recaudos verificados, egresos ejecutados (REQ-011) o cruces manuales explicados. Cuando haya contabilidad se debe cruzar contra sus asientos.
- **P-TES-3** **Cruce automático**: solo con un único candidato (mismo valor, ±5 días; la referencia desempata). Los recaudos no guardan cuenta destino; no hay forma de acotar por cuenta. Cruces 1 a 1 (sin pagos agrupados ni parciales).
- **P-TES-4** **Formato de extracto**: columnas Fecha, Descripción, Referencia opcional y Valor (o Débito/Crédito), máx. 5.000 filas, el primer hoja. No hay plantillas por banco ni lectura de PDF/OFX; el mapeo de columnas es por nombre.
- **P-TES-5** **Cierre**: reabrir un período cerrado exige motivo y `aprobar` (queda en la bitácora). No se exige que quien cierra sea distinto de quien aprueba. Validar con ZULU la política de reapertura.
- **P-TES-6** **Transferencias**: se registran como intención entre cuentas propias; cada lado se cruza contra su movimiento bancario. No se valida que el saldo alcance.
- **P-TES-7** **Disponibilidad**: saldo total de cuentas activas − gastos comprometidos aún no ejecutados (REQ-011); no considera pagos programados ni fondos de reserva restringidos.
- **P-TES-8** No hay PDF de la conciliación (solo Excel de tesorería) ni envío automático de alertas por partidas envejecidas.

### REQ-019 · Generación de documentos (P-GDO-*)

- **P-GDO-1** Sin IA: el motor es plantillas + variables; solo hay corrección ortográfica del navegador. La interfaz queda lista para conectar un generador externo más adelante.
- **P-GDO-2** Los modelos precargados (comunicado, circular, certificación, carta, respuesta PQRS, requerimiento de pago, notificación jurídica) no tienen validación jurídica; ZULU debe revisarlos.
- **P-GDO-3** La imagen de la firma se guarda en base de datos (PNG/JPEG ≤150 KB); evaluar almacenamiento de objetos (MinIO).
- **P-GDO-4** Los archivos PDF/Word se regeneran al descargar (se guarda la huella SHA-256, no el archivo).
- **P-GDO-5** Quien tiene `aprobar` puede publicar plantillas aunque las haya redactado (sin segregación).
- **P-GDO-6** El envío masivo por correo es secuencial y sin cola; listas muy grandes pueden tardar.

### REQ-021 · Portal de propietarios (implementado el 2026-12-11)

- **P-POR-1** **Registro**: no hay autoregistro. La Administración da el acceso (`/portal-admin`) y la persona recibe una invitación por correo para definir su contraseña (decisión de seguridad: un registro abierto permitiría reclamar unidades ajenas). Validar con ZULU si desean autoregistro con verificación de documento.
- **P-POR-2** Capacidades por perfil son un **supuesto** (`packages/shared/src/portal.ts`): propietario y arrendatario ven cuenta y reportan pagos; el residente solo PQRS, reservas, visitantes y comunicados. Confirmar con ZULU, y si el arrendatario debe ver cartera (privacidad del propietario, Ley 1581).
- **P-POR-3** **Sin pasarela de pagos**: solo se reportan consignaciones/transferencias con comprobante (verifica la Administración en Recaudos) y se muestran los medios autorizados como texto. Integrar una pasarela exige proveedor, contrato y llaves.
- **P-POR-4** **Notificaciones**: las «novedades» se calculan al abrir el portal (vencimientos, respuestas PQRS, decisión de reservas, comunicados de 30 días). No hay correo ni push propios del portal ni marca de leído.
- **P-POR-5** **Documentos y certificados**: el portal no descarga documentos del expediente digital (REQ-006) ni genera certificados (paz y salvo). El estado de cuenta se imprime desde el navegador; no hay PDF oficial por unidad ni comprobante de pago descargable.
- **P-POR-6** Visitantes: solo se registra la autorización; no hay módulo de portería ni consulta para vigilancia ni notificación de llegada.
- **P-POR-7** Comunicados: no hay segmentación (todos los usuarios del portal los ven), adjuntos ni acuse de lectura. Las «actas autorizadas» y el reglamento no se publican aún en el portal.
- **P-POR-8** Un usuario con más de una copropiedad entra por el selector; si es propietario en una y personal en otra, el menú cambia con la copropiedad activa. El rol `PROPIETARIO` no tiene permisos de área: todo se acota en `PortalService`.
- **P-POR-9** Copropiedad demo para ver el portal: `apps/api/prisma/seed-portal-demo.ts` (ficticia, contraseña por variable de entorno). Sin recorrido E2E del portal ni aceptación de ZULU.

### REQ-024 · Respaldo y protección de datos (implementado y desplegado el 2026-12-14)

Manual: `docs/manuales/REQ-024-continuidad.md`.

- **P-RESP-1** Copia fuera del servidor: ya se configura en la web (correo o S3); **falta llenarla**.
- **P-RESP-8** Clave con frase de paso: falta que el responsable ejecute `deploy/respaldo/crear-clave.sh` en el servidor.
- **P-RESP-2** Cifrados los documentos en disco; los adjuntos guardados en la base no tienen cifrado propio.
- **P-RESP-3** La recuperación por copropiedad repone lo borrado; no revierte datos modificados.
- **P-RESP-4** Monitor externo: se configura en la web; **falta crear el chequeo**. Sin alertas de incidentes de seguridad.
- **P-RESP-5** El superadmin puede apagar el 2FA global (decisión del usuario), contrario al criterio del REQ.
- **P-RESP-6** Datos personales: borrador de política y autorización en la app; falta que ZULU lo apruebe; los plazos no descuentan festivos.
- **P-RESP-7** S3 y Drive probados solo con programas simulados; el ZIP adjunto de TT-52 no se pudo descargar ni contrastar.

### REQ-020 · Reuniones, transcripciones y actas (implementado el 2026-12-15; `openspec/changes/req020-reuniones-actas/`)

- **P-REU-1** El rol CONSEJO no tiene permisos en el área 09 (matriz borrador): no ve reuniones ni actas. Decidir si lee actas publicadas.
- **P-REU-2** Transcripción con servicio compatible con OpenAI y redacción con Claude/OpenAI **no se probaron con claves reales** (solo con respuestas simuladas). Sin identificación automática de interlocutores salvo la que devuelva el servicio; se corrige a mano. Un servicio como el de OpenAI limita el audio a 25 MB (el sistema admite 100 MB).
- **P-REU-3** La transcripción corre en el proceso del API: si el servidor se reinicia a mitad, queda «Procesando» y hay que volver a lanzarla. Transcripciones y prompts de más de ~180 000 caracteres no se trocean.
- **P-REU-4** La firma del acta es una confirmación dentro del sistema con huella SHA-256 (no es firma electrónica certificada, Ley 527); la exportación lista las firmas sin imagen.
- **P-REU-5** La autorización de grabación se declara en la reunión (casilla y nota) y por participante; no hay captura de consentimiento individual con evidencia. Sin política de retención de grabaciones.
- **P-REU-6** El quórum se calcula solo por coeficientes; no hay mayorías calificadas ni votos ponderados.
- **P-REU-7** Las actas publicadas no se muestran en el portal de propietarios (ver P-POR-7).
- **P-REU-8** Los compromisos validados crean tareas con categoría «Administrativa» y prioridad «Media» fijas.
- **P-REU-9** Las claves de proveedores se guardan cifradas con `DOCUMENTOS_ENC_KEY`; si esa clave se pierde hay que volver a ingresarlas.

## 3. Orden sugerido para cerrar deuda

1. **P-GEN-3** recorridos autenticados + segundo condominio (desbloquea 5 aceptaciones).
2. **P-AMB-1** y **P-COB-1**: pruebas faltantes de los dos módulos sin cobertura.
3. Reunión de validación con ZULU con una sola lista: P-GEN-1, P-GEN-12, P-CAR-2, P-JUR-2, P-PQRS-2, P-CON-2, P-AMB-3, P-DOC-4.
4. **P-GEN-5** scheduler de alertas (una sola solución para jurídico, contratos y PQRS).
5. **P-GEN-2** PR a `main`; **P-GEN-7** CI/CD.
6. Archivar (`/sdd-archive`) REQ-004/005/006/007 cuando cierren sus tareas abiertas (REQ-003 y `parametros-mfa` archivados 2026-12-06).
