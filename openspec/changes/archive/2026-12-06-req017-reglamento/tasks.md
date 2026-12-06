# Tareas · REQ-017 Reglamento y cumplimiento

- [x] 1.1 Reglas compartidas `packages/shared/src/reglamento.ts` (RN-01…RN-06, mensajes del sistema) + `reglamento.spec.ts`
- [x] 2.1 Modelos Prisma (`reg_*`) + migración con RLS, grants, trigger `reg_articulo_solo_borrador` y advisory lock para `REG-0001`
- [x] 2.2 API `apps/api/src/reglamento/` (normativa, casos, notificaciones, revisiones, decisiones, recursos, compromisos, exportación Excel)
- [x] 2.3 Pruebas de integración `apps/api/test/reglamento.int.spec.ts` (CA-01…CA-07, competencia, firmeza, concurrencia, RLS)
- [x] 3.1 Web: `/reglamento`, biblioteca normativa, bandeja de casos, expediente, decisiones/recursos, compromisos, menú y pruebas
- [x] 4.1 Verificación (`sdd-verify`), typecheck/lint/test, `verify-report.md`, archive y despliegue