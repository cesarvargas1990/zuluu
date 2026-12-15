# Diseño

- El host ejecuta `deploy/respaldo/*.sh` (cron cada 15 min). La API no tiene acceso a Docker: guarda política y solicitudes en la base y el script las lee.
- Tablas globales sin RLS, solo superadmin por API: `respaldo_ejecucion` (zulu_app solo SELECT; la escribe el script), `solicitud_respaldo` (SELECT, INSERT); política en `parametro_sistema`.
- Tablas por copropiedad con RLS forzada y sin DELETE: `autorizacion_datos`, `solicitud_titular`.
- Auditoría: `respaldo.politica_cambiada`, `respaldo.solicitado`, `respaldo.ejecutado`, `datos.autorizacion_registrada`, `datos.autorizacion_revocada`, `datos.solicitud_registrada`, `datos.solicitud_actualizada`.
- `gpg --recipient-file`: cifra sin importar llaves en el servidor.
