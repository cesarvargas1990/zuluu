# Informe de verificación · REQ-008 Gestión jurídica

Fecha: 2026-12-05 · Alcance: local (sin desplegar). Veredicto: **cumple la especificación en API y web; pendiente despliegue y validación de ZULU.**

## Evidencia ejecutada

| Verificación | Resultado |
|---|---|
| `pnpm typecheck` (shared, api, web) | sin errores |
| `pnpm lint` | 0 errores (4 advertencias previas de `apps/web`, no de este cambio) |
| `pnpm test` (unitarias) | shared 19, api 96, web 87: todas pasan |
| `test:integration` (Postgres real, RLS) | 167 pasan, 15 son de `juridico.int.spec.ts` |
| Build de producción API (`nest build`) y web (`ZULU_BASE_PATH=/zulu/`) | correctos |
| Prueba de mutación | quitar el ajuste de `DocumentosService` hace fallar 2 pruebas (la reasignación y los documentos) |

## Cobertura por requisito

| Requisito de la spec | Evidencia |
|---|---|
| Expedientes y consecutivo (CA-01) | `juridico.int.spec.ts`: código JUR-NNNN, estado ABIERTO, expediente digital área 04 confidencial vinculado, filtros (texto, código, tipo), 5 altas simultáneas sin repetir, validaciones 400/404 |
| Abogados y asignaciones (CA-02) | identificación única (409), usuario sin membresía (404), inactivo no asignable (409), reasignación con historial y retiro de acceso, también a `/documentos` (403) |
| Actuaciones inmutables (CA-03) | orden cronológico con autor, fecha, tipo y radicado; tipos del sistema rechazados (400); sin rutas PATCH/DELETE (404) |
| Estados y cierre (CA-06) | transiciones, motivo obligatorio, resultado obligatorio, bloqueo por pendientes, tratamiento que cancela, reapertura solo con `aprobar`; unitarias en `juridico.spec.ts` |
| Agenda y vencimientos (CA-04) | vencidas y próximas, `dias` configurable, confirmación, cumplir/cancelar exige evidencia (400), resuelto no se reabre (409) |
| Documentos (CA-05) | carga, versión y descarga sobre el expediente digital; asesor no asignado y contadora reciben 403 |
| Cartera de solo lectura (CA-06) | detalle con número, concepto, periodo y valor; el cierre no cambia movimientos ni valor |
| Permisos y visibilidad | contadora 403 en todas las rutas; asesor solo ve lo asignado (listado, detalle, agenda, tablero, Excel) |
| Aislamiento (CA-07) | otra copropiedad: 404 en detalle, actuaciones y asignación; listados, agenda, abogados y tablero vacíos; encabezado ajeno 404 |
| Auditoría | siete eventos verificados con actor y condominio, más el de exportación |
| Tablero y reportes | conteos por estado, tipo y abogado solo de lo visible; Excel con las mismas filas |
| Web | pruebas con servidor falso: control de acceso por rol, agenda con texto, filtros, alta, detalle con autor y cartera, cierre con tratamiento |

## Brechas y supuestos (no bloquean la entrega local)

1. **Interfaz sin recorrido manual en navegador.** Se probó con Testing Library y un servidor falso, no con el sistema completo; falta el recorrido autenticado.
2. **Sin prueba E2E (Playwright)** del flujo apertura–cierre; el flujo completo está cubierto en API.
3. **RLS de las tablas nuevas** verificada por la API (copropiedad ajena no ve nada) y por la migración (`ENABLE` + `FORCE` + política), sin un caso directo con `zulu_app` como en `tenant-isolation.int.spec.ts`.
4. **Directorio de abogados**: el asesor con `leer` puede listarlo (incluye identificación). A validar con ZULU si debe limitarse.
5. **Alertas**: solo agenda y tablero dentro de la aplicación; sin correo. Anticipación fija por consulta (7 días).
6. **Consejo** sin acceso al área 04 (matriz sin cambios) y **rol Auditor** inexistente: decisiones del §12 por validar.
7. **Política de retención documental** (§11) sin definir.
8. El documento fuente es una propuesta: falta validación funcional de administración y asesor jurídico.

## Pendiente para cerrar el cambio

- Despliegue a producción y comprobación autenticada (requiere autorización; migración nueva `20261205200000_req008_gestion_juridica`).
- Validación de ZULU y aceptación del piloto.
- Archivar el cambio (`/sdd-archive`) cuando se acepte.
