# Propuesta · REQ-011 Gastos y presupuestos (TT-39)

## Intención
Controlar los recursos de cada copropiedad por vigencia y rubro, desde la formulación hasta la ejecución, evitando gastos sin autorización y doble contabilización. Fuente: `REQ-011_ZULU_Gastos_Presupuestos_TodoTask.docx` + maqueta HTML (en `~/Documents/zuluu/REQ-011_ZULU_Mockup_Gastos_Presupuestos/`).

## Alcance (11.01–11.07)
Presupuesto por vigencia con rubros jerárquicos (solo las hojas reciben movimientos) · solicitudes de gasto con soportes (REQ-006, área 02) · niveles de autorización por monto/rubro sin autoaprobación y reserva atómica de saldo · compromisos, ejecución parcial/total, cancelación y reversos · adiciones, reducciones y traslados con aprobación · tablero, conciliación, cierre de vigencia y Excel · permisos, auditoría y pruebas de concurrencia.

## Decisiones (supuestos a validar con ZULU; ver verify-report)
- Área de permisos **02** (Finanzas). `leer` consulta · `crear` radica solicitudes · `editar` formula presupuesto, solicita modificaciones, registra ejecución y cancela · `aprobar` aprueba presupuesto, decide solicitudes/modificaciones, configura niveles, reversa y cierra · `exportar` Excel.
- El dinero nunca se guarda como saldo: vigente/comprometido/ejecutado/disponible se **calculan** del libro de movimientos (`gasto_movimiento`, solo inserción) y de las modificaciones aprobadas.
- Matriz de niveles: sin niveles configurados basta una aprobación de quien tenga `aprobar` (marcado como supuesto). Con niveles, aprueban en orden quienes tengan el rol del nivel; nadie aprueba su propia solicitud ni dos niveles de la misma.
- Pago ≠ ejecución: el contrato de datos solo registra ejecución (con referencia externa e idempotencia); no hay pagos aquí.
- Alertas 80 %/95 % (propuesta) se muestran en el tablero; sin envío automático.

## Fuera de alcance
Fondos restringidos, impuestos, anticipos, base contable definitiva, vínculo automático a pagos/cuentas por pagar, scheduler de alertas (ver `docs/PENDIENTES-GENERAL.md`, P-GAS-*).
