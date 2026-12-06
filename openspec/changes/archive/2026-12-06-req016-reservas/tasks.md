# Tareas · REQ-016 Reserva de zonas comunes

- [x] 1.1 Reglas compartidas `packages/shared/src/reservas.ts` (RN-01…RN-06) + `reservas.spec.ts`
- [x] 2.1 Modelos Prisma (`res_*`) + migración con RLS, grants y advisory lock para `RES-0001`
- [x] 2.2 API `apps/api/src/reservas/` (zonas, reservas, bloqueos, pagos, notificaciones, exportación Excel)
- [x] 2.3 Pruebas de integración `apps/api/test/reservas.int.spec.ts` (CA-01…CA-07, concurrencia, RLS)
- [x] 3.1 Web: `/reservas`, calendario, bandeja de autorizaciones, bloqueos, pagos, menú y pruebas
- [x] 4.1 Verificación (`sdd-verify`), typecheck/lint/test, `verify-report.md`, archive y despliegue