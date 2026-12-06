# Tareas: Control de 2FA (parámetros generales)

## 1. Base de datos

- [x] 1.1 Migración `20261118120000_parametros_mfa`: enum `PoliticaMfaUsuario`, columna `usuario.mfa_politica`, tabla `parametro_sistema` con `mfa_global` = true
- [x] 1.2 Grants `zulu_app` en `parametro_sistema`

## 2. Reglas y API

- [x] 2.1 `decidirMfa` en `auth/politica-mfa.ts` + pruebas unitarias
- [x] 2.2 `ParametrosService` (lectura global, cambio con auditoría idempotente)
- [x] 2.3 Endpoints en `AdminController`: `GET /admin/parametros`, `PATCH /admin/parametros/mfa`, `PATCH /admin/usuarios/:id/mfa`
- [x] 2.4 Integrar en `AuthService.requiereMfa` (login + refresh)
- [x] 2.5 Pruebas de integración `test/parametros-mfa.int.spec.ts`

## 3. Web

- [x] 3.1 Página `/admin/parametros` con control global, tabla de usuarios y mensajes de motivo
- [x] 3.2 Entrada en menú solo para superadmin
- [x] 3.3 Pruebas `AdminParametros.test.tsx`

## 4. Verificación

- [x] 4.1 `pnpm typecheck && pnpm lint && pnpm test` e integración MFA
- [x] 4.2 `/sdd-verify` y archivo del cambio