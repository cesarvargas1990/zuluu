# REQ-024 · Respaldo y protección de datos (TT-000052)

## Intención
Respaldos cifrados y verificables, recuperación probada, panel con alertas y gestión de datos personales (Ley 1581). Spec §10 (RPO 24 h / RTO 8 h).

## Alcance
- Scripts de servidor: cifrado con clave pública, retención 7/4/12, verificación, programación, copia externa (equipo propio por SSH; S3 y Drive configurables).
- Restauración de prueba en contenedor aislado, con extracción por copropiedad.
- API/web: panel de respaldos (superadmin), autorizaciones y solicitudes de titulares (área 01).
- Procedimientos de contingencia.

## Fuera de alcance / brechas aceptadas
- El superadmin puede apagar el 2FA global (decisión del usuario 2026-12-14: se deja como está).
- Cifrado en reposo de documentos y base activa (requiere cifrado de disco o cambio de almacenamiento).
- Reinserción automática en producción de datos de una copropiedad.
- Alertas de incidentes de seguridad distintos a respaldo; monitoreo externo si el servidor cae.
- Textos legales (los aprueba ZULU). El ZIP adjunto de la tarea no se pudo descargar.

## Módulos
api (`respaldos`, `datos-personales`), web, `deploy/`. Sin cambios en `shared`.

## Reversión
Migración aditiva; quitar el cron y los módulos deja el sistema como antes. `deploy/backup-zulu.sh` no cambia.
