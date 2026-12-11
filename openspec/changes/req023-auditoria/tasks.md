# Tareas · REQ-023 Auditoría

- [x] 1. Contrato compartido (`packages/shared/src/auditoria.ts`) y reglas puras (`auditoria-clasificacion.ts`: `clasificarEvento`, `resumenEvento`, reglas de alerta por defecto, validación, constantes de retención) con pruebas.
- [x] 2. Migración `20261211100000_req023_auditoria`: columnas de clasificación y huella, relleno del histórico, trigger de encadenado, trigger de inmutabilidad, política RLS de lectura de eventos globales de autenticación, tablas `auditoria_alerta`, `auditoria_regla`, `auditoria_verificacion`, `auditoria_retencion` con RLS forzada y privilegios mínimos.
- [x] 3. `AuditoriaService`: clasificación al registrar (compatibilidad total con `registrar*`), criticidad opcional; `sanitizar` ampliado (+ prueba).
- [x] 4. API `/auditoria`: eventos, historial por objeto, resumen, exportación xlsx/pdf, alertas (listar, procesar, atender, reglas), integridad (verificar, última), retención.
- [x] 5. `@AuditarConsulta` + interceptor global; aplicado a detalle de obligación, estado de cuenta, recaudo y solicitud de gasto.
- [x] 6. Enganche opcional al programador (`auditoria.alertas`).
- [x] 7. Pruebas de integración `test/auditoria.int.spec.ts` (31) y ajuste de los helpers/pruebas que limpiaban la bitácora (`borrarAuditoria`).
- [x] 8. Documentación (CLAUDE.md, `docs/PENDIENTES-GENERAL.md`, `verify-report.md`).
- [ ] 9. (Agente B) Pantalla web `/auditoria` contra el contrato.
- [ ] 10. Despliegue y validación con ZULU (mínimo de conservación, rol Auditor).
