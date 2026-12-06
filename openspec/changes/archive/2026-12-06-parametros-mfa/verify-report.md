# Informe de verificación · Control de 2FA (parámetros generales) (2026-12-06)

**Resultado: PASA** (sin críticos).

## Evidencia

- Reglas puras (`politica-mfa.ts`): 3 pruebas unitarias (global apagado, ajuste individual, regla por rol).
- Integración `test/parametros-mfa.int.spec.ts`: 12 pruebas con Postgres real (acceso superadmin, validación, reglas con global encendido/apagado, renovación de sesión, superadmin sujeto al global, auditoría sin ruido).
- Web `AdminParametros.test.tsx`: 6 pruebas (menú restringido, control global, ajuste por usuario, confirmación al apagar).
- Migración `20261118120000_parametros_mfa` (`parametro_sistema`, `usuario.mfa_politica`).

## Criterios de aceptación

| Requisito | Cobertura | Prueba |
|---|---|---|
| Solo el superadministrador | Cumple | 403 para administradora; 401 sin sesión; menú web oculto a asistente |
| La regla global prima | Cumple | global apagado libera a todos; encendido respeta OBLIGATORIO/NO_REQUERIDO/HEREDAR; texto «Sin efecto» en web |
| Aplicación y trazabilidad | Cumple | refresh aplica cambio sin reloguear; eventos `parametros.mfa_global_cambiado` y `usuario.mfa_politica_cambiada`; sin evento al guardar el mismo valor |

## Brechas (ninguna técnica crítica)

- Sin prueba E2E autenticada en producción del flujo completo (cubierto por integración + web con servidor falso).
- Sin notificación por correo al cambiar la política (fuera de alcance).