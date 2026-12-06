# Revisión de cierre · TodoTask ZULU

**Corte:** 2026-12-06 · **Alcance:** solo lectura de código y documentación (sin navegador ni producción).  
**Fuentes:** `CLAUDE.md`, `docs/PENDIENTES-GENERAL.md`, `docs/requirements/especificaciones.md`, `docs/requerimientos/`, `openspec/specs/**`, `openspec/changes/**`, `apps/api/test/*.int.spec.ts`.

**Criterio usado:** «Finalizada» aquí significa que el REQ está implementado, probado en local de forma creíble y sin brecha técnica abierta que impida usar el módulo. La aceptación de ZULU / piloto Majagua y los E2E de Playwright se registran como pendientes explícitos; no bloquean el código, pero sí bloquean un cierre estricto de negocio.

---

## Resumen ejecutivo

| TodoTask | REQ | Recomendación |
|---|---|---|
| TT-22 | REQ-002 Propietarios | **NO CERRAR** |
| TT-23 | REQ-003 Recaudos | **CERRAR** (entrega técnica; ver P-REC-2) |
| TT-24 | REQ-004 Cartera | **NO CERRAR** |
| TT-27 | REQ-005 Cuentas de cobro | **NO CERRAR** |
| TT-29 | REQ-007 Ambiental y aguas | **NO CERRAR** |
| TT-35 | REQ-008 Jurídico | **NO CERRAR** |
| TT-36 | REQ-008 (bloqueada) | **DUPLICADA** |

---

## Detalle por tarea

### TT-22 · REQ-002 Propietarios y unidades

| Aspecto | Detalle |
|---|---|
| **Qué cubre el REQ** | Directorio de propietarios (natural/jurídica), unidades privadas (villa/lote, coeficiente, cuota), titularidades con ciclo de validación (`PENDIENTE_VALIDAR` → `VALIDADO`/`OBSERVADO`), documentos por propietario, historial/auditoría e importación masiva desde Excel con previsualización y aprobación por otra persona. Área de permisos **01**. |
| **Implementado y probado** | API completa en `apps/api/src/propietarios/` (CRUD propietarios, unidades, titularidades, documentos, flujo de importación). Web en `apps/web/src/paginas/Propietarios.tsx` y `apps/web/src/api/propietarios.ts`; ruta `/propietarios` en `apps/web/src/rutas.tsx`. Integración: `apps/api/test/propietarios-importacion.int.spec.ts` (4 pruebas: previsualización, permisos asistente/admin, aislamiento B no aprueba importación de A, idempotencia, plantilla). Datos demo en `pnpm db:seed:demo`. |
| **Brechas abiertas** | **P-ACC-2** — `POST /unidades` e importación real no reverificados en producción tras arreglo del 500 (`Prisma.Decimal` en auditoría). Sin pruebas de integración para CRUD manual (crear/editar propietario, unidad, titularidad, cerrar/revisar). Sin pruebas web de `Propietarios.tsx`. Sin cambio SDD archivado ni `verify-report.md` para REQ-002. Sin E2E (P-GEN-4). |
| **Recomendación** | **NO CERRAR** — Falta verificación post-fix en producción (P-ACC-2) y cobertura automática del CRUD fuera del flujo de importación. |

---

### TT-23 · REQ-003 Pagos y recaudos

| Aspecto | Detalle |
|---|---|
| **Qué cubre el REQ** | Registro de pagos con soporte y SHA-256, duplicados con confirmación, bandeja por identificar, verificación/imputación/anulación sin borrado, importación Excel, exportación, permisos área **02**, integración con cartera al verificar. |
| **Implementado y probado** | API `apps/api/src/recaudos/`; reglas `apps/api/src/recaudos/recaudos.reglas.ts` + `recaudos.reglas.spec.ts` (42 unitarias). Integración `apps/api/test/recaudos.int.spec.ts` (30 pruebas, CA-01 a CA-09, aislamiento A/B). Web `/recaudos` + `apps/web/src/paginas/Recaudos.test.tsx`. Spec vigente `openspec/specs/recaudos/spec.md`. SDD **archivado** 2026-12-06 (`openspec/changes/archive/2026-12-06-req003-pagos-recaudos/`); `verify-report.md` → **PASA con advertencias**. Desplegado en producción (`CLAUDE.md`, `PENDIENTES-GENERAL.md`). |
| **Brechas abiertas** | **P-REC-2** — Validación de ZULU (flujo verificar/anular, importación Excel, supuestos de negocio). Sin E2E Playwright del módulo (P-GEN-4). Soportes en bytea (diseño acordado). Imputación manual sin orden automático. |
| **Recomendación** | **CERRAR** como entrega técnica (mismo criterio que TT-37/38/41 marcadas «Finalizada*» en `PENDIENTES-GENERAL.md`). La aceptación de negocio sigue en **P-REC-2** y debe tratarse aparte, no como bloqueo de código. |

---

### TT-24 · REQ-004 Gestión de cartera

| Aspecto | Detalle |
|---|---|
| **Qué cubre el REQ** | Obligaciones y libro de movimientos (solo inserción), saldos calculados, antigüedad por fecha de corte, gestiones/compromisos, ajustes con cuatro ojos, importación de saldos iniciales, generación de cuotas, reportes Excel/PDF, integración REQ-003. Área **02**. |
| **Implementado y probado** | API `apps/api/src/cartera/` (`cartera.reglas.ts` + `cartera.reglas.spec.ts`). Integración `apps/api/test/cartera.int.spec.ts` (CA-01 a CA-10, permisos, aislamiento, importación, recaudos). Web `/cartera` + `apps/web/src/paginas/Cartera.test.tsx`. Estado documentado en `docs/requerimientos/REQ-004-estado-implementacion.md`. Cambio SDD activo `openspec/changes/req004-cartera/` (tareas 1–3 y 4.1–4.2 hechas). Desplegado en producción. |
| **Brechas abiertas** | **P-CAR-1** — Tarea 4.3: E2E Playwright no ejecutados (`openspec/changes/req004-cartera/tasks.md` §4.3 abierta). **P-CAR-2** — Tarea 4.4 / 6 supuestos RN sin validar con ZULU: intereses de mora no calculados (RN-11), saldo a favor no aplicable a obligación (solo ajuste crédito), orden de imputación, conceptos/periodicidad, corte histórico. SDD no archivado. |
| **Recomendación** | **NO CERRAR** — Quedan tareas SDD abiertas (4.3, 4.4) y supuestos de negocio sin validar (P-CAR-2), incluido un criterio funcional explícito (aplicación de saldo a favor) no implementado. |

---

### TT-27 · REQ-005 Cuentas de cobro

| Aspecto | Detalle |
|---|---|
| **Qué cubre el REQ** | Periodos y conceptos, borradores individual/masivo desde cartera REQ-004, revisión, aprobación, emisión PDF con consecutivo, envío por correo, anulación e historial. Snapshots inmutables; no alteran obligaciones. Área **02**. Flujo CU-02 en `especificaciones.md` §10.C. |
| **Implementado y probado** | API `apps/api/src/cuentas-cobro/`. Integración `apps/api/test/cuentas-cobro.int.spec.ts` (6 pruebas: RLS, duplicados, filtros API, consecutivo concurrente, permisos aprobar/emitir/anular, estado ENVIADO vs FALLIDO). Web `/cuentas-cobro` + `apps/web/src/paginas/CuentasCobro.test.tsx`. Propuesta y diseño en `openspec/changes/req005-cuentas-cobro/`. Desplegado (`PENDIENTES-GENERAL.md`). *Nota:* `PENDIENTES-GENERAL.md` §0 aún dice «sin pruebas automáticas»; es desactualizado — `P-COB-1` cerrado 2026-12-06. |
| **Brechas abiertas** | **P-COB-4** — UX: selector con estado crudo, botón Anular tapado en pantallas anchas, sin aprobación/emisión en lote. **P-COB-5** — Sin verificar flujo real PDF + aprobar/emitir/anular con datos demo (consecutivos persistentes). SDD activo sin archivo ni `verify-report.md`. Sin E2E. |
| **Recomendación** | **NO CERRAR** — Brechas funcionales/UX (P-COB-4) y verificación manual del flujo completo (P-COB-5) siguen abiertas; además falta cerrar ciclo SDD (verify + archive). |

---

### TT-29 · REQ-007 Gestión ambiental y aguas

| Aspecto | Detalle |
|---|---|
| **Qué cubre el REQ** | Seis expedientes hídricos independientes (AG-001…AG-006), actuaciones, obligaciones con plazos validados por humano, documentos originales, relaciones entre procesos, movimientos financieros sin duplicar contabilidad, informes PDF. Módulo M08 / área **06**. Casos piloto CU-04, CU-05 en `especificaciones.md`. |
| **Implementado y probado** | API `apps/api/src/ambiental/`. Web `apps/web/src/paginas/Ambiental.tsx`, ruta `/ambiental`. Integración `apps/api/test/ambiental.int.spec.ts` (3 pruebas: seis expedientes por copropiedad, permisos por rol, actuaciones/plazos/adjuntos y auditoría). Propuesta/diseño `openspec/changes/req007-ambiental/`. Desplegado (`PENDIENTES-GENERAL.md`). **P-AMB-1** cerrado 2026-12-06. |
| **Brechas abiertas** | **P-AMB-2** — Demostración de flujos de aceptación en entorno de prueba y recorrido autenticado en producción (`tasks.md` §3.3, §3.5 abiertas; el archivo SDD no refleja aún el cierre de §3.2 tras `ambiental.int.spec.ts`). **P-AMB-3** — Aprobación Gerencia ZULU y validación de antecedentes del piloto. Sin pruebas web automatizadas de `Ambiental.tsx`. Sin E2E. Sin archivo SDD. |
| **Recomendación** | **NO CERRAR** — Falta aceptación funcional (P-AMB-2, P-AMB-3) y cierre del ciclo SDD; el requerimiento fuente sigue en borrador pendiente de Gerencia (`proposal.md` §Aprobación). |

---

### TT-35 · REQ-008 Gestión jurídica

| Aspecto | Detalle |
|---|---|
| **Qué cubre el REQ** | Expedientes `JUR-0001`, directorio de abogados, asignaciones con historial, actuaciones inmutables, estados/cierre/reapertura, compromisos y agenda, documentos vía REQ-006 área 04, referencia cartera solo lectura, tablero y Excel. Área **04**. |
| **Implementado y probado** | API `apps/api/src/juridico/`; reglas `packages/shared/src/juridico.ts`. Integración `apps/api/test/juridico.int.spec.ts` (15 pruebas, CA-01 a CA-07) + `apps/api/test/juridico-rls.int.spec.ts` (RLS directo `zulu_app`, P-JUR-3 parcial). Web `/juridico` + `apps/web/src/paginas/Juridico.test.tsx`. Spec `openspec/specs/gestion-juridica/spec.md`. SDD **archivado** 2026-12-06; `verify-report.md` cumple spec en local. Desplegado 2026-12-05. `archive-report.md` dice explícitamente: *«TT-35 queda En proceso hasta la aceptación de ZULU»*. |
| **Brechas abiertas** | **P-JUR-1** — Recorrido autenticado en producción; sin E2E apertura–cierre. **P-JUR-2** — Validación ZULU (roles/Consejo, alertas, cierre) → criterio explícito para cerrar TT-35. **P-JUR-3** — Asesor con `leer` ve directorio de abogados; alertas solo en app (7 días fijos); Consejo sin área 04; sin rol Auditor; retención sin definir. Tarea SDD 5.4 abierta. |
| **Recomendación** | **NO CERRAR** — El propio informe de archivo y P-JUR-2 condicionan el cierre a aceptación de ZULU; quedan brechas de producto documentadas. |

---

### TT-36 · REQ-008 (estado «Bloqueada»)

| Aspecto | Detalle |
|---|---|
| **Qué cubre el REQ** | Mismo alcance que TT-35 (REQ-008 gestión jurídica). No hay segundo módulo ni spec distinta en el repositorio. |
| **Implementado y probado** | Idéntico a TT-35 (véase fila anterior). |
| **Brechas abiertas** | Las mismas P-JUR-1, P-JUR-2, P-JUR-3. |
| **Recomendación** | **DUPLICADA** — Cerrar o retirar TT-36 y seguir el seguimiento en TT-35. El estado «Bloqueada» encaja con la dependencia de validación ZULU (P-JUR-2), no con un trabajo de implementación separado. |

---

## Lista priorizada · qué falta para poder cerrar las que no

Orden sugerido para desbloquear cierres estrictos (además de marcar **DUPLICADA** TT-36):

1. **TT-22 (REQ-002)** — Reverificar en producción importación y `POST /unidades` (**P-ACC-2**); añadir `propietarios.int.spec.ts` con CRUD, titularidades y aislamiento RLS; opcional `Propietarios.test.tsx`; luego verify/archive SDD si se crea el cambio.
2. **TT-24 (REQ-004)** — Ejecutar E2E Playwright (**P-CAR-1** / tarea 4.3); reunión ZULU para los 6 supuestos (**P-CAR-2** / tarea 4.4), en especial saldo a favor aplicable; `/sdd-archive` de `req004-cartera`.
3. **TT-27 (REQ-005)** — Verificar flujo completo en local con datos demo (**P-COB-5**); corregir UX (**P-COB-4**: lote, layout, etiquetas); redactar `verify-report.md` y archivar `req005-cuentas-cobro`.
4. **TT-29 (REQ-007)** — Recorrido autenticado producción (**P-AMB-2**); aprobación Gerencia y antecedentes (**P-AMB-3**); actualizar `tasks.md` §3.2 como hecha; pruebas web + verify/archive.
5. **TT-35 (REQ-008)** — Recorrido autenticado (**P-JUR-1**); sesión de aceptación ZULU (**P-JUR-2**); resolver o documentar brechas P-JUR-3 (directorio abogados, alertas/cron P-GEN-5, matriz Consejo P-GEN-1).
6. **Transversal (afecta varias)** — **P-GEN-3** recorridos autenticados en producción; **P-GEN-4** E2E por módulo; **P-GEN-1** matriz de permisos validada con ZULU.

**TT-23** puede cerrarse ya en TodoTask como entrega técnica; solo queda **P-REC-2** (aceptación ZULU) en el registro de pendientes de negocio.

---

## Notas de consistencia en documentación

- `docs/PENDIENTES-GENERAL.md` §0 fila REQ-005: actualizar «sin pruebas automáticas» → sí (`cuentas-cobro.int.spec.ts`).
- `openspec/changes/req007-ambiental/tasks.md` §3.2: marcar hecha (existe `ambiental.int.spec.ts` desde 2026-12-06).
- Ningún módulo de esta revisión tiene **Aceptado** por ZULU/piloto; varios «Finalizada*» en TodoTask fueron decisión de usuario sin aceptación formal (`PENDIENTES-GENERAL.md` nota al pie §0).