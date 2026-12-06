# Diseño · Control de 2FA (parámetros generales)

## Modelo

| Artefacto | Contenido |
|---|---|
| `parametro_sistema` | Par clave/valor JSON; `mfa_global` booleano, `actualizado_por`, sin RLS (global) |
| `usuario.mfa_politica` | Enum `PoliticaMfaUsuario`: `HEREDAR`, `OBLIGATORIO`, `NO_REQUERIDO` |
| `decidirMfa` | Entrada: `global`, `politica`, `esSuperadmin`, `roles[]` → `{ requerido, motivo }` |

## Regla de decisión

```text
si global = false → no requerido (GLOBAL_APAGADO)
si politica = OBLIGATORIO → requerido (USUARIO_OBLIGATORIO)
si politica = NO_REQUERIDO → no requerido (USUARIO_EXENTO)
si superadmin o rol ∈ ROLES_CON_MFA → requerido (ROL)
si no → no requerido (NINGUNO)
```

## API

- `ParametrosService`: lectura y cambio del global con auditoría en la misma transacción; omite evento si el valor no cambia.
- `AdminService.cambiarMfaUsuario`: actualiza `mfa_politica` y audita.
- Guards: `SuperadminGuard` + MFA en rutas `/admin/parametros*`.
- `AuthService.requiereMfa`: combina `mfaGlobal()` + política del usuario + roles al emitir token y en refresh.

## Web

`/admin/parametros` (`AdminParametros.tsx`): interruptor global con confirmación al apagar, tabla de usuarios con selector de política y texto del motivo efectivo («Sin efecto: el control general está apagado» cuando aplica). Menú visible solo para superadmin.

## Pruebas

- Unitarias: `politica-mfa.spec.ts` (matriz global/individua/rol).
- Integración: `test/parametros-mfa.int.spec.ts` (acceso, reglas, renovación, auditoría).
- Web: `AdminParametros.test.tsx` (6 pruebas con servidor falso).