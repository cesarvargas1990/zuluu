# Tareas REQ-008

## 0. Definición
- [x] 0.1 Leer documento y mockup; revisar REQ-006/007, permisos y cartera.
- [x] 0.2 Proposal, spec, design y tasks.

## 1. Compartido y reglas (TDD)
- [x] 1.1 `packages/shared/src/juridico.ts`: tipos, estados, transiciones, clasificación de vencimiento + `juridico.spec.ts`.

## 2. Persistencia y seguridad
- [x] 2.1 Modelos y enums Prisma; migración con GRANT mínimos y RLS.
- [x] 2.2 Ajuste de `DocumentosService.permiso` (ASESOR_JURIDICO en área 04 exige acceso compartido) + prueba.

## 3. API (pruebas de integración primero)
- [x] 3.1 Abogados (CRUD, identificación única).
- [x] 3.2 Expedientes: consecutivo, filtros, detalle, visibilidad por asignación, expediente digital vinculado.
- [x] 3.3 Asignaciones/reasignación con acceso documental.
- [x] 3.4 Actuaciones inmutables y cambios de estado (cierre, pendientes, reapertura).
- [x] 3.5 Obligaciones, confirmación, agenda y evidencia de cumplimiento.
- [x] 3.6 Referencia a cartera de solo lectura.
- [x] 3.7 Tablero y listado Excel.
- [x] 3.8 Auditoría y aislamiento entre copropiedades.

## 4. Web
- [x] 4.1 Cliente API, ruta y menú.
- [x] 4.2 Página `/juridico` (tablero, agenda, expedientes, abogados).
- [x] 4.3 Página `/juridico/:id` (pestañas) con documentos reutilizando REQ-006.
- [x] 4.4 Pruebas web.

## 5. Verificación y entrega
- [x] 5.1 Typecheck, lint, unit e integración completos.
- [x] 5.2 `verify-report.md` contra la spec.
- [x] 5.3 Despliegue a producción (2026-12-05, respaldo 20261205T222136Z); la comprobación autenticada quedó como pendiente P-JUR-1 en `docs/PENDIENTES-GENERAL.md`.
- [ ] 5.4 Validación de ZULU (roles/Consejo, alertas, cierre) y aceptación del piloto → traspasada a `docs/PENDIENTES-GENERAL.md` (P-JUR-2).
