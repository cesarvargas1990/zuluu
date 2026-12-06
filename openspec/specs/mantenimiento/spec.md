# Especificación · Mantenimiento
### Requisito: Activos y planes (CA-01)
Activo con código único; plan con frecuencia válida (semanal, mensual, trimestral, anual), checklist y vigencia; generar órdenes crea una sola por (plan, fecha).
### Requisito: Órdenes (RN-01, CA-03)
Orden `OT-0001` con activo, tipo, prioridad, responsable y plazo; rechaza campos obligatorios ausentes y fechas inválidas («Fecha inválida»).
### Requisito: Calendario y reprogramación (CA-02)
Reprogramar exige motivo, conserva el plazo original y deja historial.
### Requisito: Ejecución y costos (RN-06, CA-04)
Diagnóstico, avance, checklist y líneas de costo no negativas («Costo no válido»); transiciones válidas; costo estimado y real separados; vínculo a gasto sin duplicar ejecución.
### Requisito: Evidencias y cierre (RN-05, CA-05)
Enviar a revisión exige diagnóstico, trabajo realizado y checklist completo; cerrar exige evidencia antes/después y aprobación de supervisor distinto del ejecutor («No tiene permiso para aprobar»); devolver exige motivo («Indique motivo de devolución»).
### Requisito: Reportes e integraciones (CA-06)
Filtros por activo, responsable, tipo y estado; historial por activo; Excel solo con registros visibles; conciliación con la solicitud de gasto vinculada.
### Requisito: Seguridad (CA-07)
RLS, historial y revisiones de solo inserción, concurrencia con bloqueo de fila, alertas idempotentes por (orden, tipo, destinatario) con reintento.
