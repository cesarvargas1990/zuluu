# Contingencia y recuperación ante desastres (REQ-024)

Objetivos (§10): **RPO 24 h** (máxima información que se puede perder) y **RTO 8 h** (tiempo máximo para recuperar).

## Estrategia 3-2-1
1. Datos en producción (volúmenes Docker).
2. Copia cifrada en el servidor: `~/backups/zulu/cifrados/<fecha UTC>/`.
3. Copia externa cifrada: su equipo (`traer-copias.sh`); opcional S3 o Drive.

Se conservan 7 diarios, 4 semanales, 12 mensuales y todo lo de los dos últimos días (configurable en *Administración ZULU > Respaldos*).

## Puesta en marcha (una vez)
En **su equipo**, cree el par de claves (use una frase de paso) y exporte solo la pública:

```sh
gpg --quick-generate-key 'Respaldos ZULU <respaldos@zulu.test>' rsa4096 encrypt never
gpg --armor --export respaldos@zulu.test > zulu-respaldo-publica.asc
gpg --armor --export-secret-keys respaldos@zulu.test > zulu-respaldo-PRIVADA.asc   # USB o gestor de claves, fuera del servidor
scp zulu-respaldo-publica.asc cvargas@147.93.1.252:.config/
```

**Sin la clave privada y su frase los respaldos no se pueden recuperar.** Entregue una segunda copia a ZULU.

En el **servidor** (con la carpeta `deploy/` sincronizada y la migración aplicada):

```sh
cd ~/zuluu
bash deploy/respaldo/configurar.sh        # pregunta destinos y muestra la línea de cron
bash deploy/respaldo/respaldar.sh --motivo "Primera copia"
crontab -e                                # pegue la línea indicada
```

En **su equipo**, al menos una vez al día (pregunta los datos la primera vez):

```sh
bash deploy/respaldo/traer-copias.sh
```

Para S3: `aws configure` en el servidor; para proteger contra borrado, active versionado y *Object Lock* en el bucket y use credenciales que no puedan borrar. Para Drive: `rclone config`.

## Prueba de restauración (mensual)
En su equipo, con Docker y la clave privada:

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
- La copia en su equipo depende de que ejecute `traer-copias.sh`; el panel no sabe si lo hizo.
- El superadministrador puede apagar el 2FA global (decisión vigente).
- Los plazos de solicitudes de titulares no descuentan festivos colombianos.
