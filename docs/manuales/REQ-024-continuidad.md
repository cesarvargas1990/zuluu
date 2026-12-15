# Contingencia y recuperación ante desastres (REQ-024)

Objetivos (§10): **RPO 24 h** (máxima información que se puede perder) y **RTO 8 h** (tiempo máximo para recuperar).

## Estrategia 3-2-1
1. Datos en producción (volúmenes Docker).
2. Copia cifrada en el servidor: `~/backups/zulu/cifrados/<fecha UTC>/`.
3. Segunda copia cifrada: carpeta `~/backups/zulu-copia/` del mismo servidor. **La copia fuera del servidor sigue pendiente** (otra máquina, S3 o Drive).

Se conservan 7 diarios, 4 semanales, 12 mensuales y todo lo de los dos últimos días (configurable en *Administración ZULU > Respaldos*).

## Estado de la instalación (2026-12-14)
- El servidor tiene solo la clave **pública** (`~/.config/zulu-respaldo-publica.asc`) y ejecuta `programado.sh` por cron cada 15 minutos.
- La clave **privada** está en el llavero GPG del Mac de Cesar (`Respaldos ZULU <respaldos@zulu.test>`), **sin frase de paso**. **Si se pierde, los respaldos cifrados no se pueden recuperar.**
- No hay tareas en equipos personales. Cada respaldo se duplica en `~/backups/zulu-copia/` (`~/.config/zulu-respaldo.env`). Comparte disco con los originales: **no cumple 3-2-1**.

Pendiente recomendado, desde el Mac: poner frase de paso y guardar una copia de la clave fuera del equipo.

```sh
gpg --passwd respaldos@zulu.test
gpg --armor --export-secret-keys respaldos@zulu.test > zulu-respaldo-PRIVADA.asc   # USB o gestor de claves; luego borrar el archivo
```

## Activar la copia externa
Para otra máquina basta con `ZULU_CARPETA_DESTINO=usuario@host:ruta` (llave SSH sin contraseña desde el servidor); allí la retención no se aplica sola.
En el servidor: instalar y configurar `aws` (S3 compatible) o `rclone` (Drive) y ejecutar `bash deploy/respaldo/configurar.sh`. En S3 active versionado y *Object Lock* y use credenciales que no puedan borrar. `traer-copias.sh` queda como alternativa manual.

## Reinstalar en otro servidor
Copiar la clave pública a `~/.config/`, ejecutar `bash deploy/respaldo/configurar.sh` y pegar en `crontab -e` la línea que muestra.

## Prueba de restauración (mensual)
En un equipo con Docker y la clave privada (descargue antes la carpeta del respaldo por SSH):

```sh
ZULU_SERVIDOR=cvargas@147.93.1.252 bash deploy/respaldo/restaurar-prueba.sh ~/backups/zulu-externo/<fecha>
```

Verifica huellas, restaura en un PostgreSQL desechable, comprueba los documentos, mide el tiempo y anota el resultado en el panel.

## Escenarios
| Situación | Qué hacer |
|---|---|
| Borrado accidental o datos dañados en **una** copropiedad | `restaurar-prueba.sh <copia anterior> --condominio <UUID> --salida <carpeta>`; comparar los CSV con producción y corregir con operaciones de la aplicación (reversos), nunca sobrescribiendo auditoría ni cartera. |
| Base dañada | Restauración total (abajo). |
| Servidor perdido | Servidor nuevo con Docker, código del repositorio, `configuracion.tar.gz` (trae `.env`) y restauración total. |
| Copia alterada | Las huellas fallan: usar la anterior o la copia externa. |
| Sospecha de intrusión | Aislar el servidor, no borrar evidencia, rotar `.env` y claves SMTP/S3, restaurar desde la copia externa anterior al incidente y evaluar el reporte a la SIC (Ley 1581). |

## Restauración total (requiere autorización; reemplaza datos)
1. Avisar a los usuarios y respaldar el estado actual, aunque esté dañado.
2. En su equipo: descifrar `base.dump.gpg`, `documentos.tar.gz.gpg` y `configuracion.tar.gz.gpg` con `gpg -d` y copiarlos al servidor.
3. En el servidor: `docker compose -f docker-compose.production.yml stop api web`.
4. `... up -d db` y `... exec -T db pg_restore --clean --if-exists --exit-on-error -U zulu_owner -d zulu_admin < base.dump`. En un servidor nuevo el rol `zulu_app` lo crea `deploy/01-app-role.sh`.
5. Extraer los documentos en el volumen: `... run --rm -T api tar -xzf - -C /var/lib/zulu/documentos < documentos.tar.gz`.
6. `... up -d`, verificar `/zulu/api/v1/health`, ingresar y revisar una ficha y un documento.
7. Borrar los archivos descifrados y registrar el incidente (quién, cuándo, motivo, resultado).

## Límites conocidos
- La base activa y los documentos no se cifran en reposo por la aplicación (depende del disco del servidor).
- Las alertas por correo las envía la API: si el servidor entero cae, no hay aviso (falta un monitor externo).
- Sin copia externa configurada, perder el servidor es perder también los respaldos.
- El superadministrador puede apagar el 2FA global (decisión vigente).
- Los plazos de solicitudes de titulares no descuentan festivos colombianos.
