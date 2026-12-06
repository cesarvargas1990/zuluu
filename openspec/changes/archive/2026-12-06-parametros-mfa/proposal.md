# Propuesta: Control de 2FA (parámetros generales)

## Intención

Permitir al superadministrador ZULU encender o apagar la verificación en dos pasos a nivel global y ajustar la exigencia por persona, sin contradecir la política corporativa. La regla global debe primar: con el control apagado nadie necesita 2FA; encendido, cada usuario puede forzar, eximirse o heredar la regla por rol.

## Alcance

### Incluido

- Tabla global `parametro_sistema` (clave `mfa_global`, de fábrica encendido).
- Campo `mfa_politica` en `usuario` (`HEREDAR`, `OBLIGATORIO`, `NO_REQUERIDO`).
- Función pura `decidirMfa` en `apps/api/src/auth/politica-mfa.ts`.
- Endpoints superadmin: `GET /admin/parametros`, `PATCH /admin/parametros/mfa`, `PATCH /admin/usuarios/:id/mfa`.
- Pantalla `/admin/parametros` con control global, tabla de usuarios y leyenda de motivo en texto.
- Evaluación en login y renovación de sesión (`AuthService.requiereMfa`); sesiones abiertas adoptan el cambio al renovar (máx. 15 min).
- Auditoría: `parametros.mfa_global_cambiado`, `usuario.mfa_politica_cambiada` (sin evento si el valor no cambia).

### Excluido

- Cambiar la lista de roles que exigen 2FA por defecto (`ROLES_CON_MFA`); eso sigue en la matriz de autenticación.
- 2FA por condominio o por membresía.
- Notificación por correo al cambiar la política.

## Módulos afectados

`apps/api/src/parametros/`, `apps/api/src/admin/`, `apps/api/src/auth/`, `apps/web/src/paginas/admin/AdminParametros.tsx`, migración `20261118120000_parametros_mfa`.

## Supuestos

| # | Decisión implementada |
|---|---|
| 1 | Solo el superadministrador consulta o cambia parámetros generales. |
| 2 | El superadministrador también queda sujeto al control global (confirmación al apagarlo). |
| 3 | De fábrica el control global está encendido; si falta el parámetro se asume encendido. |
| 4 | La pantalla muestra el motivo efectivo (`GLOBAL_APAGADO`, `USUARIO_OBLIGATORIO`, etc.). |

## Criterios de éxito

- [ ] Con global apagado, nadie necesita 2FA aunque tenga «Exigir siempre».
- [ ] Con global encendido, los tres ajustes individuales funcionan y la regla por rol se conserva con `HEREDAR`.
- [ ] La renovación de sesión aplica el cambio sin reloguear.
- [ ] Cada cambio queda auditado; guardar el mismo valor no genera evento.
- [ ] Administradora recibe 403 y no ve el menú.