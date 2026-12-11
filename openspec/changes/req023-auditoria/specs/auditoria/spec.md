# Especificación · Auditoría (REQ-023)

## Requisito: eventos clasificados y trazables
Cada evento guarda módulo, tipo de operación, criticidad (INFORMATIVO, BAJO, MEDIO, ALTO, CRITICO), actor, IP, fecha, copropiedad y, si aplica, valores antes/después sin credenciales.

- **Escenario: login exitoso** — Dado un usuario miembro de la copropiedad A, cuando inicia sesión, entonces `GET /auditoria/eventos?tipoOperacion=ACCESO` de A lo muestra (módulo AUTENTICACION, criticidad INFORMATIVO, con IP y huella).
- **Escenario: intento fallido** — Cinco contraseñas erróneas generan eventos ACCESO_FALLIDO que no contienen la contraseña.
- **Escenario: 403** — Un usuario sin permiso genera un evento ACCESO_NO_AUTORIZADO (módulo SEGURIDAD, criticidad ALTO).
- **Escenario: consulta sensible** — Consultar el detalle de un recaudo, una obligación, un estado de cuenta o una solicitud de gasto deja un evento CONSULTA con el identificador; si la consulta falla no se registra.
- **Escenario: secretos** — Claves como `password`, `token`, `secreto`, `contraseña`, `authorization`, `cookie`, `apiKey`, `totp` y valores con forma de JWT o `Bearer …` nunca se guardan ni se devuelven.

## Requisito: bitácora no alterable
- **Escenario: propietario de la tabla** — `UPDATE`, `DELETE` y `TRUNCATE` sobre `auditoria` fallan con «La bitácora de auditoría es de solo inserción», también con el rol propietario.
- **Escenario: rol de aplicación** — `zulu_app` solo tiene `SELECT, INSERT`.
- **Escenario: API** — No existe endpoint que modifique o elimine eventos (404).

## Requisito: aislamiento por copropiedad
- **Escenario: otra copropiedad** — El administrador de B no ve eventos, alertas, reglas ni retención de A; una alerta de A responde 404 al intentar atenderla desde B.
- **Escenario: superadmin** — Sin acceso excepcional vigente recibe 403.
- **Escenario: permisos** — `leer` (área 01) consulta; sin `exportar` no descarga; sin `aprobar` no atiende alertas, no verifica ni configura. El rol CONSEJO (sin área 01) no consulta.

## Requisito: consulta con filtros e historial
- **Escenario: filtros** — Por usuario, módulo, tipo, criticidad, objeto, texto y fechas (AAAA-MM-DD en hora de Bogotá, inclusivas). Valores inválidos responden 400.
- **Escenario: paginación** — Por cursor (`id` descendente), sin repetir ni omitir; `total` acotado a 10.001.
- **Escenario: historial** — `GET /objetos/:objetoTipo/:objetoId/historial` devuelve en orden cronológico las acciones sobre un registro con antes y después, sin cruzar copropiedades.
- **Escenario: resumen** — Totales por criticidad y módulo, accesos fallidos, alertas abiertas y última verificación de integridad (por defecto, últimos 30 días).

## Requisito: integridad verificable
- **Escenario: cadena** — Cada fila de una copropiedad tiene `seq` consecutivo, `hash_previo` igual al hash anterior (génesis: 64 ceros) y `hash` SHA-256 de sus campos canónicos.
- **Escenario: verificación correcta** — `POST /integridad/verificar` recorre la cadena, guarda el resultado (solo inserción) y deja un evento.
- **Escenario: contenido alterado** — Si alguien con acceso al esquema modifica un registro, `ok=false` y `primerRotoId` apunta a ese registro.
- **Escenario: registro eliminado o cola truncada** — Se detecta por la ruptura del encadenado, o por la verificación anterior que ancla el último `seq` y su huella («Faltan registros respecto de la verificación anterior»).

## Requisito: alertas configurables
- **Escenario: reglas** — Cinco reglas con valores de fábrica; `PUT /alertas/reglas` valida umbral (1–100.000) y ventana (1 min–7 días) y audita antes/después.
- **Escenario: idempotencia** — Procesar dos veces el mismo patrón crea una sola alerta (clave regla + actor + ventana fija).
- **Escenario: atención** — Atender o descartar exige nota, registra quién y cuándo, se hace una sola vez (409 si ya fue atendida) y queda auditado.
- **Escenario: programador** — Con `SCHEDULER_ACTIVO=true` el ciclo procesa también las alertas de auditoría por copropiedad.

## Requisito: exportación
- **Escenario: Excel y PDF** — `GET /exportar?formato=xlsx|pdf` con los mismos filtros (máx. 20.000 registros recientes); formato inválido responde 400; la exportación registra `auditoria.exportada` (EXPORTACION) con filtros y cantidad.

## Requisito: conservación
- **Escenario: política** — Valor inicial 120 meses; no puede ser menor que el mínimo (60) ni mayor que 600; el cambio queda auditado. No se implementa depuración.
