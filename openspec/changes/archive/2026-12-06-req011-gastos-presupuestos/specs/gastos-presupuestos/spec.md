# Especificación · Gastos y presupuestos

### Requisito: Presupuesto y rubros (RN-01, CA-01)
- Una copropiedad tiene un presupuesto por vigencia (año). Rubros con código único por presupuesto y jerarquía sin ciclos (el padre se fija al crear). Solo las hojas reciben presupuesto inicial y movimientos; los padres consolidan sin duplicar.
- Escenario: crear rubro con código repetido → 409. Crear hijo bajo un rubro con valor inicial → 409. Consolidado del padre = suma de hojas.
- El presupuesto aprobado es inmutable (rubros e iniciales no cambian); solo se modifica con adiciones/reducciones/traslados.

### Requisito: Solicitudes (RN-04, CA-02)
- Exige rubro hoja, concepto, importe > 0, responsable y, al enviar, al menos un soporte en el expediente digital (REQ-006). Consecutivo `GAS-0001`, idempotencia por clave. Proveedor y contrato opcionales y consistentes entre sí.

### Requisito: Autorización (RN-03, RN-04, CA-03)
- Quien aprueba debe tener `aprobar`, el rol del nivel y no ser el solicitante. La pendiente no reserva; la aprobación final reserva atómicamente (bloqueo de rubro) y falla con «Saldo presupuestal insuficiente». El rechazo exige motivo. Dos aprobaciones concurrentes no exceden el disponible.

### Requisito: Ejecución (RN-05, RN-06, CA-04)
- Disponible = vigente − compromiso pendiente − ejecutado neto. Ejecución parcial mueve del pendiente al ejecutado. Importe > pendiente → «El importe supera el compromiso pendiente». Cancelar libera solo lo no ejecutado. Reverso de ejecución (motivo, `aprobar`) conserva historial y no se repite. Claves de idempotencia evitan doble descuento.

### Requisito: Modificaciones (RN-02, CA-05)
- Adición, reducción y traslado se solicitan (`editar`) y las decide otra persona con `aprobar`. Vigente = inicial + adiciones − reducciones ± traslados. No se reduce por debajo de compromisos + ejecución; el traslado conserva el total.

### Requisito: Tablero, reportes y cierre (CA-06)
- Tablero con totales, % de uso y alerta por rubro; conciliación (consolidado = suma de movimientos); Excel con permiso `exportar`. Cerrar la vigencia exige sin solicitudes pendientes, conciliación cuadrada y tratamiento de compromisos abiertos (`LIBERAR`); luego «Vigencia cerrada» bloquea movimientos.

### Requisito: Seguridad (CA-07)
- RLS por copropiedad, movimientos y autorizaciones solo inserción, auditoría de cada acción, permisos validados en servidor.
