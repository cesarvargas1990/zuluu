# Tareas · REQ-015 Informes

- [x] 1.1 Reglas compartidas `packages/shared/src/informes.ts` (RN-01…RN-06) + `informes.spec.ts`
- [x] 2.1 Modelos Prisma (`Informe*`) + migración `20261206180000_req015_informes` (RLS, grants, trigger inmutabilidad)
- [x] 2.2 Fuentes e indicadores `informes.fuentes.ts` (secciones por tipo, estados de fuente, comparativo)
- [x] 2.3 API `apps/api/src/informes/` (servicio, DTO, controlador, exportación PDF/Excel, programación)
- [x] 2.4 Pruebas de integración `apps/api/test/informes.int.spec.ts` (CA-01…CA-07, concurrencia, RLS)
- [x] 3.1 Web: `/informes`, constructor, bandeja de revisión, programación, menú y pruebas (otro agente)
- [x] 4.1 Verificación (`sdd-verify`), typecheck/lint/test, `verify-report.md`, archive y despliegue