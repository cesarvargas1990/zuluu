# Especificación · Tareas y alertas
### Requisito: Creación y validación (RN-01, CA-01)
Tarea con título, responsable activo de la copropiedad, prioridad, inicio y fecha límite; inicio posterior al vencimiento → «Fecha límite inválida». Identificador `TAR-0001`, origen y referencia únicos por copropiedad (idempotente).
### Requisito: Reasignar y reprogramar (RN-03, CA-02)
Exige motivo («Indique motivo del cambio»), conserva vencimiento original y deja evento con valores previos y nuevos. Bloquear exige motivo y no suspende el vencimiento.
### Requisito: Semáforo y alertas (RN-02, RN-05, CA-03)
Rojo (hoy > límite), amarillo (0..umbral días), verde (> umbral), azul (finalizada), gris (cancelada); zona America/Bogota. Alertas sin duplicados por tarea, tipo y destinatario; fallidas se reintentan; escalamiento al supervisor tras los días de mora configurados.
### Requisito: Seguimiento y cierre (RN-04, CA-04)
Avance 0–100; cierre exige 100 %, evidencia cuando aplica («Evidencia requerida») y permiso («No tiene permiso para cerrar»); reapertura con motivo.
### Requisito: Calendario y recurrencias (RN-06, CA-05)
Series con clave única (serie, fecha); generar es idempotente; el calendario muestra instancias; las tareas enlazan al registro de origen.
### Requisito: Reportes (CA-06)
Filtros por responsable, origen, estado y fechas; Excel solo con registros visibles para el usuario; cierre oportuno = finalizadas con cierre ≤ vencimiento original.
### Requisito: Seguridad (CA-07)
RLS por copropiedad, historial y alertas auditables, eventos de solo inserción, concurrencia con bloqueo de fila.
