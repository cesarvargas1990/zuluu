import { z } from 'zod';

const fecha = z.iso.date({ error: 'Fecha inválida' });
const periodo = z.string({ error: 'Período inválido' }).regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Período inválido (AAAA-MM)');
const motivo = z.string({ error: 'Indique el motivo' }).trim().min(3, 'Indique el motivo').max(1000);
const dinero = z.union([z.string(), z.number()]);

export const crearCuentaDto = z.object({
  codigo: z.string().trim().min(2).max(30),
  nombre: z.string().trim().min(3).max(120),
  banco: z.string().trim().max(120).optional(),
  tipo: z.enum(['CORRIENTE', 'AHORROS', 'CAJA']),
  ultimosDigitos: z.string().regex(/^\d{4}$/, 'Indique solo los últimos 4 dígitos').optional(),
  saldoInicial: dinero.default(0),
  fechaSaldoInicial: fecha,
}).strict();
export const actualizarCuentaDto = z.object({
  nombre: z.string().trim().min(3).max(120).optional(),
  banco: z.string().trim().max(120).optional(),
  activa: z.boolean().optional(),
}).strict();

export const importarExtractoDto = z.object({
  periodo,
  saldoInicial: dinero,
  saldoFinal: dinero,
});

export const filtrosMovimientosDto = z.object({
  cuentaId: z.uuid().optional(),
  estado: z.enum(['CONCILIADO', 'CON_PARTIDA', 'PENDIENTE']).optional(),
  periodo: periodo.optional(),
});

export const vincularDto = z.object({
  tipoOrigen: z.enum(['RECAUDO', 'GASTO', 'TRANSFERENCIA', 'MANUAL']),
  origenId: z.uuid().optional(),
  nota: z.string().trim().max(500).optional(),
}).strict();
export const deshacerDto = z.object({ motivo }).strict();
export const autoDto = z.object({ cuentaId: z.uuid(), periodo }).strict();

export const crearPartidaDto = z.object({
  cuentaId: z.uuid(),
  movimientoId: z.uuid().optional(),
  tipo: z.enum(['DIFERENCIA', 'DEPOSITO_NO_IDENTIFICADO', 'MOVIMIENTO_SIN_CONCILIAR', 'OTRA']),
  descripcion: z.string().trim().min(3).max(500),
  valor: dinero.optional(),
  fecha: fecha.optional(),
}).strict();
export const resolverPartidaDto = z.object({ resolucion: motivo }).strict();
export const filtrosPartidasDto = z.object({ cuentaId: z.uuid().optional(), estado: z.enum(['ABIERTA', 'RESUELTA']).optional() });

export const crearTransferenciaDto = z.object({
  cuentaOrigenId: z.uuid({ error: 'Seleccione la cuenta de origen' }),
  cuentaDestinoId: z.uuid({ error: 'Seleccione la cuenta de destino' }),
  valor: dinero,
  fecha,
  referencia: z.string().trim().max(80).optional(),
  motivo: z.string().trim().max(500).optional(),
  claveIdempotencia: z.string().trim().min(8).max(80).optional(),
}).strict();

export const abrirConciliacionDto = z.object({ cuentaId: z.uuid(), periodo }).strict();
export const decisionConciliacionDto = z.object({ motivo: motivo.optional() }).strict();
export const rangoDto = z.object({ desde: fecha.optional(), hasta: fecha.optional(), cuentaId: z.uuid().optional() });

export type CrearCuenta = z.infer<typeof crearCuentaDto>;
export type ActualizarCuenta = z.infer<typeof actualizarCuentaDto>;
export type Vincular = z.infer<typeof vincularDto>;
export type CrearPartida = z.infer<typeof crearPartidaDto>;
export type CrearTransferencia = z.infer<typeof crearTransferenciaDto>;
export type FiltrosMovimientos = z.infer<typeof filtrosMovimientosDto>;
