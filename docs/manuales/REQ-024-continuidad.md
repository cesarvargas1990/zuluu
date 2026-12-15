# Respaldo, recuperación y protección de datos (REQ-024)

Objetivos (§10): **RPO 24 h** (máxima información que se puede perder) y **RTO 8 h** (tiempo máximo para recuperar).
Todo corre en el servidor (`cvargas@147.93.1.252`, carpeta `~/zuluu`). No hay tareas en equipos personales.

## Cómo funciona
1. Cada 15 minutos el servidor mira si toca respaldar (por defecto cada 24 h) o si alguien pidió uno desde la web.
2. Guarda base de datos, documentos y configuración **cifrados** en `~/backups/zulu/cifrados/<fecha UTC>/`.
3. Copia cada respaldo en `~/backups/zulu-copia/` y, si se configuraron, lo envía por **correo** o a **S3**.
4. Avisa al **monitor externo** (si se configuró) y la API escribe al superadministrador si algo falla.

Se conservan 7 diarios, 4 semanales, 12 mensuales y todo lo de los dos últimos días (configurable en la web).

## Qué hacer una sola vez

### 1. Clave con frase de paso (usted, desde una terminal)
```sh
ssh -t cvargas@147.93.1.252 'bash zuluu/deploy/respaldo/crear-clave.sh'
```
Pide dos veces una **frase de paso** (la inventa usted; guárdela en un gestor de claves) y luego un correo para guardar la
segunda copia de la clave. Esa copia va protegida con la misma frase: el correo solo, sin la frase, no sirve.
También queda en `~/zulu-clave-respaldo-PROTEGIDA.asc`.

**Sin la frase de paso nadie puede recuperar los respaldos, ni nosotros.**
Los respaldos anteriores a este paso se abren con la clave que está en el llavero GPG del Mac de Cesar.

### 2. Copia fuera del servidor y monitor (web, superadmin)
*Administración ZULU > Respaldos > Copias fuera del servidor y vigilancia.* Todo es opcional:

| Campo | Qué es | Qué necesita |
|---|---|---|
| Correo | Recibe cada copia cifrada como adjunto (Gmail sirve) | Nada más: usa el correo que ya envía el sistema. Máximo 20 MB |
| Destino S3 | `s3://bucket/carpeta` (AWS, Backblaze, R2…) | Credenciales en el servidor: `~/.aws/credentials` |
| Monitor externo | Dirección que el servidor llama para decir "sigo vivo" | Crear un chequeo gratuito (p. ej. healthchecks.io, periodo 30 min) y pegar su URL |

Con **correo o S3** hay copia fuera del servidor (3-2-1). Mientras estén vacíos, **no la hay**.

### 3. Textos legales (web, administrador)
*Datos personales > Política y autorización.* Hay un **borrador** con la razón social y el NIT de la copropiedad.
ZULU y su asesoría deben completar lo marcado `[completar]`, escribir un número de versión y quién lo aprobó.
Cada cambio crea una versión nueva. No es un concepto jurídico.

## Recuperar lo borrado de UNA copropiedad
Desde el servidor, un solo comando; pregunta fecha, copropiedad y frase de paso:

```sh
ssh -t cvargas@147.93.1.252 'bash zuluu/deploy/respaldo/restaurar-copropiedad.sh'            # solo muestra qué falta
ssh -t cvargas@147.93.1.252 'bash zuluu/deploy/respaldo/restaurar-copropiedad.sh ultimo <NIT> --aplicar'
```

- Recupera **filas y archivos que ya no existen**. No sobrescribe, no borra, no toca otras copropiedades ni la auditoría.
- Antes de aplicar hace un respaldo del estado actual, pide confirmación y deja registro en la auditoría.
- Si algo choca con datos nuevos, no aplica **nada** y lo informa.
- Datos *modificados* por error no se revierten: se corrigen en la aplicación (en cartera, con reversos).

## Probar que los respaldos sirven (mensual)
```sh
ssh -t cvargas@147.93.1.252 'bash zuluu/deploy/respaldo/restaurar-prueba.sh ~/backups/zulu/cifrados/<fecha>'
```
Restaura en una base desechable, verifica los documentos, mide el tiempo y lo anota en el panel.

## Restauración total (requiere autorización; reemplaza datos)
1. Avisar a los usuarios y respaldar el estado actual, aunque esté dañado.
2. En el servidor: `export GNUPGHOME=~/.zulu-gnupg GPG_TTY=$(tty)` y descifrar con `gpg -d` los tres `.gpg`.
   En un servidor nuevo, importar antes la segunda copia de la clave: `gpg --import zulu-clave-respaldo-PROTEGIDA.asc`.
3. `docker compose -f docker-compose.production.yml stop api web`
4. `... up -d db` y `... exec -T db pg_restore --clean --if-exists --exit-on-error -U zulu_owner -d zulu_admin < base.dump`.
   En un servidor nuevo, `.env` sale de `configuracion.tar.gz` y el rol `zulu_app` lo crea `deploy/01-app-role.sh`.
5. `... run --rm -T api tar -xzf - -C /var/lib/zulu/documentos < documentos.tar.gz`
6. `... up -d`, verificar `/zulu/api/v1/health`, revisar una ficha y un documento, y borrar los archivos descifrados.

## Otros escenarios
| Situación | Qué hacer |
|---|---|
| Copia alterada | Las huellas fallan: usar otra copia (carpeta, correo o S3). |
| Sospecha de intrusión | Aislar, no borrar evidencia, rotar claves de `.env`, correo y S3, restaurar de una copia externa anterior y evaluar el reporte a la SIC (Ley 1581). |

## Cifrado de documentos
Los archivos de expedientes se guardan cifrados (AES-256-GCM) con `ZULU_DOCUMENTOS_ENC_KEY` del `.env`, que viaja
cifrada dentro de cada respaldo. **No cambiarla ni perderla.** Los adjuntos que se guardan dentro de la base (soportes de
pago, documentos de propietarios, anexos ambientales) no tienen cifrado propio; sí van cifrados en los respaldos.

## Límites
- El superadministrador puede apagar el 2FA global (decisión vigente).
- Los plazos de solicitudes de titulares no descuentan festivos.
- S3 y Drive se han probado con programas simulados.
