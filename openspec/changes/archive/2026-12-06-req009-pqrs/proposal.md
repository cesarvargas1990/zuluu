# Propuesta REQ-009 · PQRS (TT-37)

## Intención
Registrar, asignar, responder y cerrar peticiones, quejas, reclamos y sugerencias (PQRS) de los residentes con trazabilidad completa, plazos visibles y evidencia de respuesta.

## Alcance
- Radicación con consecutivo `PQRS-0001` por copropiedad, código de seguimiento para el solicitante e idempotencia (sin duplicados por doble envío).
- Asignación y reasignación de responsable sin reiniciar el plazo; historial inmutable.
- Plazos solo desde configuración aprobada (tipo → días); sin configuración el caso queda "Sin plazo definido" (nunca se inventa un término legal). Días hábiles con festivos configurables.
- Respuestas versionadas; si el envío por correo falla, queda registrada como FALLIDA y el caso no se marca respondido.
- Cierre exige respuesta enviada/registrada, evidencia de comunicación y responsable.
- Consulta pública del estado por radicado + código (límite de intentos, respuesta genérica).
- Tablero (semáforo de vencimiento) y listado Excel.

## Fuera de alcance
Formulario público de radicación sin sesión, adjuntos propios (se reutiliza REQ-006: `expediente_digital` área 08), integración con WhatsApp.

## Enfoque
Mismo patrón que REQ-008: módulo `pqrs`, tablas con RLS, reglas puras en `packages/shared/src/pqrs.ts`, auditoría en la misma transacción, UI en `/pqrs`. Área de permisos **08**.

## Riesgos y reversión
Migración solo agrega objetos nuevos; reversión: no desplegar la web/API anterior ni borrar datos (las tablas quedan sin uso). Matriz de permisos y plazos son borrador a validar con ZULU.
