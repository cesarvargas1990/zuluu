import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  AREA_TIPO_DOCUMENTO, CATALOGO_VARIABLES, ETIQUETA_TIPO_DOCUMENTO, MODELOS_PLANTILLA, TIPOS_DOCUMENTO, VARIABLES_POR_CLAVE, codigoDocumento, codigoPqrs, extraerVariables, marcasPendientes, renderizar,
  transicionDocumento, variablesDesconocidas, type AccionDocumento, type Accion, type AreaCodigo, type EstadoDocumento, type TipoDocumento,
} from '@zulu/shared';
import { createHash } from 'node:crypto';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { Mailer } from '../auth/mailer';
import { evaluarPermiso } from '../autorizacion/evaluar-permiso';
import { calcularSaldo } from '../cartera/cartera.reglas';
import { contexto } from '../contexto/contexto-solicitud';
import { PrismaService } from '../prisma/prisma.service';
import { hoyEnBogota } from '../recaudos/recaudos.reglas';
import { imagenDeDataUrl, generarPdf, generarWord, type DatosExportacion } from './generacion.exportacion';
import type { ActualizarBorrador, CrearDocumento, CrearPlantilla, EditarDocumento, EnviarDto, FirmaDto, FiltrosDocumentos } from './generacion.dto';

type Tx = Prisma.TransactionClient;
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const COP = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });
const dinero = (d: Prisma.Decimal | number | string) => COP.format(Number(d)).replace(/\s/g, '');
const iso = (d: Date) => d.toISOString().slice(0, 10);
/** 2026-12-11 → «11 de diciembre de 2026». */
export const fechaLarga = (d: Date | string) => {
  const [a, m, dia] = (typeof d === 'string' ? d : iso(d)).slice(0, 10).split('-').map(Number);
  return `${dia} de ${MESES[(m ?? 1) - 1]} de ${a}`;
};
const fechaCorta = (d: Date) => { const [a, m, dia] = iso(d).split('-'); return `${dia}/${m}/${a}`; };
const legible = (t: string) => { const x = t.toLowerCase().replace(/_/g, ' '); return x.charAt(0).toUpperCase() + x.slice(1); };
const esDuplicado = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';
const TAM_FIRMA = 150_000;

const ctx = () => {
  const c = contexto.actual();
  if (!c.condominioId || !c.usuarioId) throw new ForbiddenException();
  return { condominioId: c.condominioId, usuarioId: c.usuarioId, roles: c.roles ?? [], membresiaIds: c.membresiaIds ?? [] };
};

@Injectable()
export class GeneracionService {
  constructor(private readonly prisma: PrismaService, private readonly auditoria: AuditoriaService, private readonly mailer: Mailer) {}

  // ───────────────────────────── Utilidades ─────────────────────────────

  private async puede(tx: Tx, area: AreaCodigo, accion: Accion) {
    const { roles, membresiaIds } = ctx();
    const permisos = await tx.permiso.findMany({ where: { membresiaId: { in: membresiaIds }, revocadoEn: null }, select: { area: true, accion: true, efecto: true, expedienteId: true } });
    return evaluarPermiso({ roles, permisos, area, accion }).permitido;
  }

  private async exigir(tx: Tx, area: AreaCodigo, accion: Accion, mensaje = 'No tiene permiso para esta operación.') {
    if (!(await this.puede(tx, area, accion))) throw new ForbiddenException(mensaje);
  }

  private async areasLegibles(tx: Tx): Promise<Set<TipoDocumento>> {
    const r = new Set<TipoDocumento>();
    const porArea = new Map<AreaCodigo, boolean>();
    for (const t of TIPOS_DOCUMENTO) {
      const a = AREA_TIPO_DOCUMENTO[t];
      if (!porArea.has(a)) porArea.set(a, await this.puede(tx, a, 'leer'));
      if (porArea.get(a)) r.add(t);
    }
    return r;
  }

  private async bitacora(tx: Tx, accion: string, objetoTipo: string, objetoId: string, despues: Record<string, unknown> = {}) {
    const { condominioId } = ctx();
    await this.auditoria.registrar(tx, { accion: `generacion.${accion}`, objetoTipo, objetoId, condominioId, despues });
  }

  private async evento(tx: Tx, documentoId: string, accion: string, motivo?: string) {
    const { condominioId, usuarioId } = ctx();
    await tx.genEvento.create({ data: { condominioId, documentoId, accion, actorId: usuarioId, motivo: motivo ?? null } });
  }

  private async nombres(tx: Tx, ids: (string | null | undefined)[]) {
    const lista = [...new Set(ids.filter((x): x is string => !!x))];
    const us = lista.length ? await tx.usuario.findMany({ where: { id: { in: lista } }, select: { id: true, nombre: true } }) : [];
    return new Map(us.map((u) => [u.id, u.nombre]));
  }

  // ───────────────────────────── Variables ─────────────────────────────

  catalogo() { return CATALOGO_VARIABLES; }

  /** Valores de las variables que usa la plantilla, solo de lo que el usuario puede ver. Lo que no hay queda sin valor (nunca se inventa). */
  private async resolverValores(tx: Tx, claves: string[], ids: Pick<CrearDocumento, 'unidadId' | 'propietarioId' | 'pqrsCasoId' | 'expedienteJuridicoId' | 'proveedorId' | 'contratoId'>, manuales: Record<string, string>) {
    const { condominioId, usuarioId } = ctx();
    const valores: Record<string, string> = {};
    const motivos: Record<string, string> = {};
    const hoy = hoyEnBogota();
    const sinDato = (grupo: string[], m: string) => grupo.forEach((c) => { motivos[c] = m; });
    for (const [k, val] of Object.entries(manuales)) if (val.trim()) valores[`manual.${k}`] = val.trim();
    const deModulo = (modulo: string) => claves.filter((c) => VARIABLES_POR_CLAVE.get(c)?.modulo === modulo);
    const permitido = async (grupo: string[]) => {
      const area = VARIABLES_POR_CLAVE.get(grupo[0] ?? '')?.area;
      if (area && !(await this.puede(tx, area, 'leer'))) { sinDato(grupo, 'Sin permiso para consultar esta información'); return false; }
      return true;
    };

    const cop = await tx.condominio.findUnique({ where: { id: condominioId }, select: { razonSocial: true, nit: true, direccion: true, ciudad: true, representanteLegal: true, telefono: true, correoContacto: true } });
    const poner = (clave: string, valor: string | null | undefined) => { if (valor && valor.trim()) valores[clave] = valor.trim(); else if (claves.includes(clave)) motivos[clave] = 'El dato no está registrado'; };
    poner('copropiedad.nombre', cop?.razonSocial); poner('copropiedad.nit', cop?.nit); poner('copropiedad.direccion', cop?.direccion); poner('copropiedad.ciudad', cop?.ciudad);
    poner('copropiedad.representante', cop?.representanteLegal); poner('copropiedad.telefono', cop?.telefono); poner('copropiedad.correo', cop?.correoContacto);
    valores['general.fecha_hoy'] = fechaLarga(hoy);
    if (cop?.ciudad) valores['general.ciudad_fecha'] = `${cop.ciudad}, ${fechaLarga(hoy)}`; else motivos['general.ciudad_fecha'] = 'Falta la ciudad en el perfil de la copropiedad';
    if (claves.includes('general.autor')) poner('general.autor', (await tx.usuario.findUnique({ where: { id: usuarioId }, select: { nombre: true } }))?.nombre);

    const prop = deModulo('PROPIETARIO');
    if (prop.length && (await permitido(prop))) {
      if (!ids.propietarioId) sinDato(prop, 'Seleccione el propietario');
      else {
        const p = await tx.propietario.findFirst({ where: { condominioId, id: ids.propietarioId } });
        if (!p) throw new NotFoundException('No se encontró el propietario.');
        poner('propietario.nombre', p.nombre); poner('propietario.documento_tipo', p.tipoDocumento); poner('propietario.correo', p.correo); poner('propietario.direccion', p.direccion);
        poner('propietario.documento', p.numeroDocumento ? `****${p.numeroDocumento.slice(-4)}` : null);
      }
    }
    const uni = [...deModulo('UNIDAD'), ...deModulo('CARTERA')];
    let unidad: { id: string; codigo: string; coeficiente: Prisma.Decimal | null; cuotaMensual: Prisma.Decimal | null; matriculaInmobiliaria: string | null } | null = null;
    if (uni.length) {
      if (!ids.unidadId) sinDato(uni, 'Seleccione la unidad');
      else {
        unidad = await tx.unidadPrivada.findFirst({ where: { condominioId, id: ids.unidadId } });
        if (!unidad) throw new NotFoundException('No se encontró la unidad.');
      }
    }
    const un = deModulo('UNIDAD');
    if (un.length && unidad && (await permitido(un))) {
      poner('unidad.codigo', unidad.codigo);
      poner('unidad.coeficiente', unidad.coeficiente?.toString().replace('.', ','));
      poner('unidad.cuota_mensual', unidad.cuotaMensual ? dinero(unidad.cuotaMensual) : null);
      poner('unidad.matricula', unidad.matriculaInmobiliaria);
    }
    const car = deModulo('CARTERA');
    if (car.length && unidad && (await permitido(car))) {
      const obligaciones = await tx.obligacion.findMany({ where: { condominioId, unidadId: unidad.id }, include: { movimientos: { where: { fecha: { lte: new Date(hoy) } }, select: { tipo: true, valor: true } } }, orderBy: [{ fechaVencimiento: 'asc' }, { numero: 'asc' }] });
      const calc = obligaciones.map((o) => ({ o, s: calcularSaldo(o.movimientos, iso(o.fechaVencimiento), hoy) }));
      const conSaldo = calc.filter((x) => x.s.saldo.gt(0));
      const vencidas = conSaldo.filter((x) => x.s.vencida);
      const suma = (xs: typeof calc) => xs.reduce((a, x) => a.plus(x.s.saldo), new Prisma.Decimal(0));
      valores['cartera.saldo_total'] = dinero(suma(conSaldo));
      valores['cartera.saldo_vencido'] = dinero(suma(vencidas));
      valores['cartera.obligaciones_vencidas'] = String(vencidas.length);
      valores['cartera.mora_maxima_dias'] = String(vencidas.reduce((a, x) => Math.max(a, x.s.diasMora), 0));
      valores['cartera.fecha_corte'] = fechaLarga(hoy);
      if (vencidas.length) valores['cartera.detalle'] = vencidas.map((x) => `- OBL-${String(x.o.numero).padStart(5, '0')} · ${legible(x.o.concepto)} ${x.o.periodo} · vence ${fechaCorta(x.o.fechaVencimiento)} · ${dinero(x.s.saldo)}`).join('\n');
      else motivos['cartera.detalle'] = 'La unidad no tiene obligaciones vencidas';
    }
    const pq = deModulo('PQRS');
    if (pq.length && (await permitido(pq))) {
      if (!ids.pqrsCasoId) sinDato(pq, 'Seleccione la PQRS');
      else {
        const c = await tx.pqrsCaso.findFirst({ where: { condominioId, id: ids.pqrsCasoId } });
        if (!c) throw new NotFoundException('No se encontró la PQRS.');
        poner('pqrs.radicado', codigoPqrs(c.numero)); poner('pqrs.tipo', legible(c.tipo)); poner('pqrs.asunto', c.asunto); poner('pqrs.fecha_radicacion', fechaLarga(c.fechaRadicacion));
        poner('pqrs.solicitante', c.solicitanteNombre);
        if (c.fechaVencimiento) valores['pqrs.fecha_vencimiento'] = fechaLarga(c.fechaVencimiento); else motivos['pqrs.fecha_vencimiento'] = 'Sin plazo definido (no hay configuración de plazos aprobada)';
      }
    }
    const ju = deModulo('JURIDICO');
    if (ju.length && (await permitido(ju))) {
      if (!ids.expedienteJuridicoId) sinDato(ju, 'Seleccione el expediente jurídico');
      else {
        const e = await tx.expedienteJuridico.findFirst({ where: { condominioId, id: ids.expedienteJuridicoId } });
        if (!e) throw new NotFoundException('No se encontró el expediente jurídico.');
        poner('juridico.expediente', `JUR-${String(e.numero).padStart(4, '0')}`); poner('juridico.asunto', e.asunto); poner('juridico.estado', legible(e.estado));
        poner('juridico.autoridad', e.autoridad); poner('juridico.radicado', e.radicado); poner('juridico.fecha_apertura', fechaLarga(e.fechaApertura));
      }
    }
    const pv = deModulo('PROVEEDOR');
    if (pv.length && (await permitido(pv))) {
      if (!ids.proveedorId) sinDato(pv, 'Seleccione el proveedor');
      else {
        const p = await tx.proveedor.findFirst({ where: { condominioId, id: ids.proveedorId } });
        if (!p) throw new NotFoundException('No se encontró el proveedor.');
        poner('proveedor.nombre', p.nombre); poner('proveedor.nit', p.nit); poner('proveedor.correo', p.correo);
      }
    }
    const co = deModulo('CONTRATO');
    if (co.length && (await permitido(co))) {
      if (!ids.contratoId) sinDato(co, 'Seleccione el contrato');
      else {
        const c = await tx.contrato.findFirst({ where: { condominioId, id: ids.contratoId } });
        if (!c) throw new NotFoundException('No se encontró el contrato.');
        poner('contrato.numero', c.numero); poner('contrato.objeto', c.objeto); poner('contrato.valor', dinero(c.valor)); poner('contrato.fecha_inicio', fechaLarga(c.fechaInicio)); poner('contrato.fecha_fin', fechaLarga(c.fechaFin));
      }
    }
    return { valores, motivos };
  }

  // ───────────────────────────── Plantillas ─────────────────────────────

  private resumenPlantilla(p: Prisma.GenPlantillaGetPayload<{ include: { versiones: true } }>) {
    const publicada = p.versiones.find((v) => v.estado === 'PUBLICADA');
    const borrador = p.versiones.find((v) => v.estado === 'BORRADOR');
    return {
      id: p.id, codigo: p.codigo, nombre: p.nombre, tipo: p.tipo, tipoEtiqueta: ETIQUETA_TIPO_DOCUMENTO[p.tipo as TipoDocumento], descripcion: p.descripcion, origen: p.origen, activa: p.activa,
      versionPublicada: publicada?.numero ?? null, tieneBorrador: !!borrador, versiones: p.versiones.length,
    };
  }

  /** Instala los modelos la primera vez (idempotente por código). Quedan publicados, editables y marcados como modelo sin validación jurídica. */
  private async instalarModelos(tx: Tx) {
    const { condominioId, usuarioId } = ctx();
    let creados = 0;
    for (const m of MODELOS_PLANTILLA) {
      if (!(await this.puede(tx, AREA_TIPO_DOCUMENTO[m.tipo], 'crear'))) continue;
      if (await tx.genPlantilla.findFirst({ where: { condominioId, codigo: m.codigo }, select: { id: true } })) continue;
      const p = await tx.genPlantilla.create({ data: { condominioId, codigo: m.codigo, nombre: m.nombre, tipo: m.tipo, descripcion: `${m.descripcion} Modelo editable sin validación jurídica.`, origen: 'MODELO', creadoPor: usuarioId } });
      await tx.genPlantillaVersion.create({ data: { condominioId, plantillaId: p.id, numero: 1, asunto: m.asunto, contenido: m.contenido, estado: 'PUBLICADA', creadoPor: usuarioId, publicadaPor: null, publicadaEn: new Date() } });
      creados++;
    }
    if (creados) await this.bitacora(tx, 'modelos_instalados', 'gen_plantilla', condominioId, { cantidad: creados });
  }

  async listarPlantillas(tipo?: TipoDocumento) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const legibles = await this.areasLegibles(tx);
      if (!legibles.size) throw new ForbiddenException('No tiene permiso para esta operación.');
      if ((await tx.genPlantilla.count({ where: { condominioId, origen: 'MODELO' } })) < MODELOS_PLANTILLA.length) await this.instalarModelos(tx);
      const lista = await tx.genPlantilla.findMany({ where: { condominioId, ...(tipo ? { tipo } : {}) }, include: { versiones: true }, orderBy: [{ tipo: 'asc' }, { nombre: 'asc' }] });
      return lista.filter((p) => legibles.has(p.tipo as TipoDocumento)).map((p) => this.resumenPlantilla(p));
    });
  }

  async detallePlantilla(id: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const p = await tx.genPlantilla.findFirst({ where: { condominioId, id }, include: { versiones: { orderBy: { numero: 'desc' } } } });
      if (!p) throw new NotFoundException('No se encontró la plantilla.');
      await this.exigir(tx, AREA_TIPO_DOCUMENTO[p.tipo as TipoDocumento], 'leer');
      const nombres = await this.nombres(tx, p.versiones.flatMap((v) => [v.creadoPor, v.publicadaPor]));
      return {
        ...this.resumenPlantilla(p),
        versiones: p.versiones.map((v) => ({ id: v.id, numero: v.numero, estado: v.estado, asunto: v.asunto, contenido: v.contenido, creadoPor: nombres.get(v.creadoPor) ?? null, publicadaPor: v.publicadaPor ? (nombres.get(v.publicadaPor) ?? null) : null, publicadaEn: v.publicadaEn, creadoEn: v.createdAt, variables: extraerVariables(`${v.asunto}\n${v.contenido}`) })),
      };
    });
  }

  private validarTexto(asunto: string, contenido: string) {
    const desconocidas = variablesDesconocidas(`${asunto}\n${contenido}`);
    if (desconocidas.length) throw new ConflictException(`Variable no reconocida: ${desconocidas.join(', ')}. Use las del catálogo o «manual.nombre».`);
  }

  async crearPlantilla(dto: CrearPlantilla) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      await this.exigir(tx, AREA_TIPO_DOCUMENTO[dto.tipo], 'editar');
      this.validarTexto(dto.asunto, dto.contenido);
      const codigo = (dto.codigo ?? `PL-${dto.nombre.normalize('NFD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').toUpperCase().slice(0, 28)}`).slice(0, 40);
      try {
        const p = await tx.genPlantilla.create({ data: { condominioId, codigo, nombre: dto.nombre, tipo: dto.tipo, descripcion: dto.descripcion ?? null, creadoPor: usuarioId } });
        await tx.genPlantillaVersion.create({ data: { condominioId, plantillaId: p.id, numero: 1, asunto: dto.asunto, contenido: dto.contenido, creadoPor: usuarioId } });
        await this.bitacora(tx, 'plantilla_creada', 'gen_plantilla', p.id, { codigo, tipo: dto.tipo });
        return { id: p.id };
      } catch (e) {
        if (esDuplicado(e)) throw new ConflictException('Ya existe una plantilla con ese código.');
        throw e;
      }
    });
  }

  private async plantillaEditable(tx: Tx, id: string, accion: Accion) {
    const { condominioId } = ctx();
    const p = await tx.genPlantilla.findFirst({ where: { condominioId, id } });
    if (!p) throw new NotFoundException('No se encontró la plantilla.');
    await this.exigir(tx, AREA_TIPO_DOCUMENTO[p.tipo as TipoDocumento], accion);
    return p;
  }

  async guardarBorrador(id: string, dto: ActualizarBorrador) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const p = await this.plantillaEditable(tx, id, 'editar');
      this.validarTexto(dto.asunto, dto.contenido);
      const b = await tx.genPlantillaVersion.findFirst({ where: { condominioId, plantillaId: id, estado: 'BORRADOR' } });
      if (!b) throw new ConflictException('No hay una versión en borrador. Cree una nueva versión para editar.');
      await tx.genPlantillaVersion.update({ where: { condominioId_id: { condominioId, id: b.id } }, data: { asunto: dto.asunto, contenido: dto.contenido } });
      if (dto.nombre !== undefined || dto.descripcion !== undefined) await tx.genPlantilla.update({ where: { condominioId_id: { condominioId, id } }, data: { nombre: dto.nombre, descripcion: dto.descripcion } });
      await this.bitacora(tx, 'plantilla_actualizada', 'gen_plantilla', p.id, { version: b.numero });
      return { id, version: b.numero };
    });
  }

  async nuevaVersion(id: string) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const p = await this.plantillaEditable(tx, id, 'editar');
      const todas = await tx.genPlantillaVersion.findMany({ where: { condominioId, plantillaId: id }, orderBy: { numero: 'desc' } });
      if (todas.some((v) => v.estado === 'BORRADOR')) throw new ConflictException('Ya existe una versión en borrador.');
      const base = todas[0];
      if (!base) throw new ConflictException('La plantilla no tiene versiones.');
      const v = await tx.genPlantillaVersion.create({ data: { condominioId, plantillaId: id, numero: base.numero + 1, asunto: base.asunto, contenido: base.contenido, creadoPor: usuarioId } });
      await this.bitacora(tx, 'plantilla_version_creada', 'gen_plantilla', p.id, { version: v.numero });
      return { id, version: v.numero };
    });
  }

  async publicarPlantilla(id: string) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const p = await this.plantillaEditable(tx, id, 'aprobar');
      const b = await tx.genPlantillaVersion.findFirst({ where: { condominioId, plantillaId: id, estado: 'BORRADOR' } });
      if (!b) throw new ConflictException('No hay una versión en borrador para publicar.');
      this.validarTexto(b.asunto, b.contenido);
      await tx.genPlantillaVersion.updateMany({ where: { condominioId, plantillaId: id, estado: 'PUBLICADA' }, data: { estado: 'SUPERADA' } });
      await tx.genPlantillaVersion.update({ where: { condominioId_id: { condominioId, id: b.id } }, data: { estado: 'PUBLICADA', publicadaPor: usuarioId, publicadaEn: new Date() } });
      await this.bitacora(tx, 'plantilla_publicada', 'gen_plantilla', p.id, { version: b.numero });
      return { id, version: b.numero };
    });
  }

  async activarPlantilla(id: string, activa: boolean) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const p = await this.plantillaEditable(tx, id, 'editar');
      await tx.genPlantilla.update({ where: { condominioId_id: { condominioId, id } }, data: { activa } });
      await this.bitacora(tx, activa ? 'plantilla_activada' : 'plantilla_desactivada', 'gen_plantilla', p.id);
      return { id, activa };
    });
  }

  // ───────────────────────────── Firmas ─────────────────────────────

  async listarFirmas() {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      await this.exigir(tx, '01', 'leer');
      const f = await tx.genFirma.findMany({ where: { condominioId }, orderBy: [{ activa: 'desc' }, { createdAt: 'desc' }] });
      const nombres = await this.nombres(tx, f.map((x) => x.usuarioId));
      return f.map((x) => ({ id: x.id, usuarioId: x.usuarioId, usuario: nombres.get(x.usuarioId) ?? null, nombre: x.nombre, cargo: x.cargo, activa: x.activa, creadoEn: x.createdAt }));
    });
  }

  async imagenFirma(id: string) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const f = await tx.genFirma.findFirst({ where: { condominioId, id } });
      if (!f) throw new NotFoundException('No se encontró la firma.');
      if (f.usuarioId !== usuarioId) await this.exigir(tx, '01', 'aprobar');
      return { imagen: f.imagenData };
    });
  }

  async registrarFirma(dto: FirmaDto) {
    const { condominioId, usuarioId } = ctx();
    const img = imagenDeDataUrl(dto.imagen);
    if (!img) throw new BadRequestException('La firma debe ser una imagen PNG o JPEG válida.');
    if (dto.imagen.length > TAM_FIRMA) throw new BadRequestException('La imagen de la firma supera 150 KB.');
    return this.prisma.withTenant(condominioId, async (tx) => {
      await this.exigir(tx, '01', 'aprobar');
      const miembro = await tx.membresia.findFirst({ where: { condominioId, usuarioId: dto.usuarioId, activo: true }, select: { id: true } });
      if (!miembro) throw new NotFoundException('La persona no pertenece a esta copropiedad.');
      await tx.genFirma.updateMany({ where: { condominioId, usuarioId: dto.usuarioId, activa: true }, data: { activa: false } });
      const f = await tx.genFirma.create({ data: { condominioId, usuarioId: dto.usuarioId, nombre: dto.nombre, cargo: dto.cargo, imagenData: dto.imagen, creadoPor: usuarioId } });
      await this.bitacora(tx, 'firma_registrada', 'gen_firma', f.id, { usuarioId: dto.usuarioId, cargo: dto.cargo });
      return { id: f.id };
    });
  }

  async inactivarFirma(id: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      await this.exigir(tx, '01', 'aprobar');
      const f = await tx.genFirma.findFirst({ where: { condominioId, id } });
      if (!f) throw new NotFoundException('No se encontró la firma.');
      await tx.genFirma.update({ where: { condominioId_id: { condominioId, id } }, data: { activa: false } });
      await this.bitacora(tx, 'firma_inactivada', 'gen_firma', id);
      return { id };
    });
  }

  // ───────────────────────────── Documentos ─────────────────────────────

  private async cargarDocumento(tx: Tx, id: string, bloquear = false) {
    const { condominioId } = ctx();
    if (bloquear) await tx.$queryRaw`SELECT id FROM gen_documento WHERE id = ${id}::uuid AND condominio_id = ${condominioId}::uuid FOR UPDATE`;
    const d = await tx.genDocumento.findFirst({ where: { condominioId, id }, include: { versiones: { orderBy: { numero: 'desc' } } } });
    if (!d) throw new NotFoundException('No se encontró el documento.');
    return d;
  }
  private area = (tipo: string) => AREA_TIPO_DOCUMENTO[tipo as TipoDocumento];

  async crearDocumento(dto: CrearDocumento) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      if (dto.claveIdempotencia) {
        const previo = await tx.genDocumento.findFirst({ where: { condominioId, claveIdempotencia: dto.claveIdempotencia }, select: { id: true, codigo: true } });
        if (previo) return { ...previo, repetido: true };
      }
      const p = await tx.genPlantilla.findFirst({ where: { condominioId, id: dto.plantillaId }, include: { versiones: { where: { estado: 'PUBLICADA' } } } });
      if (!p) throw new NotFoundException('No se encontró la plantilla.');
      await this.exigir(tx, this.area(p.tipo), 'crear');
      if (!p.activa) throw new ConflictException('La plantilla está desactivada.');
      const v = p.versiones[0];
      if (!v) throw new ConflictException('La plantilla no tiene una versión publicada.');
      const claves = extraerVariables(`${v.asunto}\n${v.contenido}`);
      const { valores, motivos } = await this.resolverValores(tx, claves, dto, dto.manuales);
      const asunto = renderizar(v.asunto, valores, motivos);
      const cuerpo = renderizar(v.contenido, valores, motivos);
      const pendientes = [...new Map([...asunto.pendientes, ...cuerpo.pendientes].map((x) => [x.clave, x])).values()];
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`gen_documento:${condominioId}`}, 0))`;
      const max = await tx.genDocumento.aggregate({ where: { condominioId }, _max: { consecutivo: true } });
      const consecutivo = (max._max.consecutivo ?? 0) + 1;
      const codigo = codigoDocumento(consecutivo);
      const titulo = dto.titulo ?? `${p.nombre}${valores['unidad.codigo'] ? ` · ${valores['unidad.codigo']}` : ''}`;
      try {
        const d = await tx.genDocumento.create({ data: {
          condominioId, consecutivo, codigo, tipo: p.tipo, titulo: titulo.slice(0, 240), plantillaVersionId: v.id, unidadId: dto.unidadId ?? null, propietarioId: dto.propietarioId ?? null, pqrsCasoId: dto.pqrsCasoId ?? null,
          expedienteJuridicoId: dto.expedienteJuridicoId ?? null, proveedorId: dto.proveedorId ?? null, contratoId: dto.contratoId ?? null, manuales: dto.manuales, claveIdempotencia: dto.claveIdempotencia ?? null, creadoPor: usuarioId,
        } });
        await tx.genDocumentoVersion.create({ data: { condominioId, documentoId: d.id, numero: 1, asunto: asunto.texto, contenido: cuerpo.texto, origen: 'GENERADA', pendientes: pendientes as unknown as Prisma.InputJsonValue, autorId: usuarioId } });
        await this.evento(tx, d.id, 'GENERADO');
        await this.bitacora(tx, 'documento_generado', 'gen_documento', d.id, { codigo, tipo: p.tipo, plantilla: p.codigo, pendientes: pendientes.length });
        return { id: d.id, codigo, pendientes: pendientes.length, repetido: false };
      } catch (e) {
        if (esDuplicado(e)) throw new ConflictException('El documento ya fue generado.');
        throw e;
      }
    });
  }

  async listarDocumentos(f: FiltrosDocumentos) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const legibles = await this.areasLegibles(tx);
      if (!legibles.size) throw new ForbiddenException('No tiene permiso para esta operación.');
      const lista = await tx.genDocumento.findMany({
        where: {
          condominioId, tipo: f.tipo ? { in: legibles.has(f.tipo) ? [f.tipo] : [] } : { in: [...legibles] }, ...(f.estado ? { estado: f.estado } : {}), ...(f.unidadId ? { unidadId: f.unidadId } : {}),
          ...(f.buscar ? { OR: [{ codigo: { contains: f.buscar, mode: 'insensitive' } }, { titulo: { contains: f.buscar, mode: 'insensitive' } }] } : {}),
        },
        include: { versiones: { select: { numero: true, pendientes: true }, orderBy: { numero: 'desc' }, take: 1 } }, orderBy: { consecutivo: 'desc' }, take: 300,
      });
      const nombres = await this.nombres(tx, lista.map((d) => d.creadoPor));
      return lista.map((d) => ({ id: d.id, codigo: d.codigo, titulo: d.titulo, tipo: d.tipo, tipoEtiqueta: ETIQUETA_TIPO_DOCUMENTO[d.tipo as TipoDocumento], estado: d.estado, version: d.versiones[0]?.numero ?? 1, creadoPor: nombres.get(d.creadoPor) ?? null, creadoEn: d.createdAt, aprobadoEn: d.aprobadoEn }));
    });
  }

  async detalleDocumento(id: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const d = await this.cargarDocumento(tx, id);
      await this.exigir(tx, this.area(d.tipo), 'leer');
      const [eventos, exportaciones, envios] = await Promise.all([
        tx.genEvento.findMany({ where: { condominioId, documentoId: id }, orderBy: { createdAt: 'asc' } }),
        tx.genExportacion.findMany({ where: { condominioId, documentoId: id }, orderBy: { createdAt: 'asc' } }),
        tx.genEnvio.findMany({ where: { condominioId, documentoId: id }, orderBy: { createdAt: 'asc' } }),
      ]);
      const nombres = await this.nombres(tx, [d.creadoPor, d.aprobadoPor, ...d.versiones.map((v) => v.autorId), ...eventos.map((e) => e.actorId), ...exportaciones.map((e) => e.usuarioId), ...envios.map((e) => e.enviadoPor)]);
      const actual = d.versiones[0]!;
      return {
        id: d.id, codigo: d.codigo, titulo: d.titulo, tipo: d.tipo, tipoEtiqueta: ETIQUETA_TIPO_DOCUMENTO[d.tipo as TipoDocumento], estado: d.estado, version: actual.numero, asunto: actual.asunto, contenido: actual.contenido,
        pendientes: marcasPendientes(`${actual.asunto}\n${actual.contenido}`), creadoPor: nombres.get(d.creadoPor) ?? null, creadoPorId: d.creadoPor, aprobadoPor: d.aprobadoPor ? (nombres.get(d.aprobadoPor) ?? null) : null, aprobadoEn: d.aprobadoEn, versionAprobada: d.versionAprobada,
        firmado: !!d.firmaId, motivoDecision: d.motivoDecision,
        versiones: d.versiones.map((v) => ({ numero: v.numero, origen: v.origen, autor: nombres.get(v.autorId) ?? null, creadoEn: v.createdAt, asunto: v.asunto, contenido: v.contenido })),
        eventos: eventos.map((e) => ({ id: e.id, accion: e.accion, actor: nombres.get(e.actorId) ?? null, motivo: e.motivo, creadoEn: e.createdAt })),
        exportaciones: exportaciones.map((e) => ({ id: e.id, version: e.version, formato: e.formato, sha256: e.sha256, usuario: nombres.get(e.usuarioId) ?? null, creadoEn: e.createdAt })),
        envios: envios.map((e) => ({ id: e.id, version: e.version, destinatario: e.destinatarioNombre ?? e.destinatarioCorreo, correo: e.destinatarioCorreo, estado: e.estado, error: e.error, enviadoEn: e.enviadoEn })),
      };
    });
  }

  async editarDocumento(id: string, dto: EditarDocumento) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const d = await this.cargarDocumento(tx, id, true);
      await this.exigir(tx, this.area(d.tipo), 'editar');
      if (d.estado !== 'BORRADOR') throw new ConflictException('Solo se edita un documento en borrador. Devuélvalo primero si está en revisión.');
      const actual = d.versiones[0]!;
      if (actual.asunto === dto.asunto && actual.contenido === dto.contenido && (!dto.titulo || dto.titulo === d.titulo)) return { id, version: actual.numero, sinCambios: true };
      const pendientes = marcasPendientes(`${dto.asunto}\n${dto.contenido}`).map((etiqueta) => ({ etiqueta }));
      const v = await tx.genDocumentoVersion.create({ data: { condominioId, documentoId: id, numero: actual.numero + 1, asunto: dto.asunto, contenido: dto.contenido, origen: 'EDICION', pendientes, autorId: usuarioId } });
      if (dto.titulo) await tx.genDocumento.update({ where: { condominioId_id: { condominioId, id } }, data: { titulo: dto.titulo } });
      await this.evento(tx, id, 'EDITADO');
      await this.bitacora(tx, 'documento_editado', 'gen_documento', id, { version: v.numero, pendientes: pendientes.length });
      return { id, version: v.numero, sinCambios: false };
    });
  }

  async decidir(id: string, accion: AccionDocumento, opciones: { motivo?: string; firmar?: boolean } = {}) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const d = await this.cargarDocumento(tx, id, true);
      const area = this.area(d.tipo);
      await this.exigir(tx, area, accion === 'enviar' ? 'editar' : 'aprobar');
      const nuevo = transicionDocumento(d.estado as EstadoDocumento, accion);
      if (!nuevo) throw new ConflictException(`No se puede ${accion} un documento en estado ${d.estado}.`);
      if ((accion === 'devolver' || accion === 'anular') && (!opciones.motivo || opciones.motivo.trim().length < 3)) throw new BadRequestException('Indique el motivo');
      const actual = d.versiones[0]!;
      const datos: Prisma.GenDocumentoUncheckedUpdateInput = { estado: nuevo };
      if (accion === 'aprobar') {
        if (d.creadoPor === usuarioId || actual.autorId === usuarioId) throw new ForbiddenException('No puede aprobar un documento que usted elaboró');
        const pend = marcasPendientes(`${actual.asunto}\n${actual.contenido}`);
        if (pend.length) throw new ConflictException(`Hay datos pendientes de verificar: ${pend.join(', ')}`);
        const firma = opciones.firmar === false ? null : await tx.genFirma.findFirst({ where: { condominioId, usuarioId, activa: true }, select: { id: true } });
        Object.assign(datos, { aprobadoPor: usuarioId, aprobadoEn: new Date(), versionAprobada: actual.numero, firmaId: firma?.id ?? null, motivoDecision: null });
      }
      if (accion === 'devolver' || accion === 'anular') datos.motivoDecision = opciones.motivo;
      await tx.genDocumento.update({ where: { condominioId_id: { condominioId, id } }, data: datos });
      const etiquetas: Record<AccionDocumento, string> = { enviar: 'ENVIADO_A_REVISION', aprobar: 'APROBADO', devolver: 'DEVUELTO', anular: 'ANULADO' };
      await this.evento(tx, id, etiquetas[accion], opciones.motivo);
      const verbos: Record<AccionDocumento, string> = { enviar: 'revision_solicitada', aprobar: 'aprobado', devolver: 'devuelto', anular: 'anulado' };
      await this.bitacora(tx, `documento_${verbos[accion]}`, 'gen_documento', id, { codigo: d.codigo, version: actual.numero, motivo: opciones.motivo });
      return { id, estado: nuevo };
    });
  }

  // ───────────────────────────── Exportación y envío ─────────────────────────────

  private async armarExportacion(tx: Tx, id: string) {
    const { condominioId } = ctx();
    const d = await this.cargarDocumento(tx, id);
    await this.exigir(tx, this.area(d.tipo), 'exportar');
    if (d.estado !== 'APROBADO' || !d.versionAprobada || !d.aprobadoEn) throw new ConflictException('Solo se exporta un documento aprobado.');
    const v = d.versiones.find((x) => x.numero === d.versionAprobada);
    if (!v) throw new ConflictException('No se encontró la versión aprobada.');
    const cop = await tx.condominio.findUniqueOrThrow({ where: { id: condominioId }, select: { razonSocial: true, nit: true, membrete: true, colorPrimario: true, logoData: true } });
    const aprobador = (await this.nombres(tx, [d.aprobadoPor])).get(d.aprobadoPor ?? '') ?? 'Aprobador';
    const f = d.firmaId ? await tx.genFirma.findFirst({ where: { condominioId, id: d.firmaId } }) : null;
    const imagen = f ? imagenDeDataUrl(f.imagenData) : null;
    const datos: DatosExportacion = {
      codigo: d.codigo, titulo: d.titulo, version: v.numero,
      copropiedad: { nombre: cop.razonSocial, nit: cop.nit, membrete: cop.membrete, color: cop.colorPrimario, logo: imagenDeDataUrl(cop.logoData) },
      contenido: v.contenido, aprobadoPor: aprobador, aprobadoEn: `${fechaCorta(d.aprobadoEn)}`, firma: f && imagen ? { ...imagen, nombre: f.nombre, cargo: f.cargo } : null,
    };
    return { d, datos, version: v.numero, asunto: v.asunto };
  }

  async exportar(id: string, formato: 'PDF' | 'WORD') {
    const { condominioId, usuarioId } = ctx();
    const { datos, version, d } = await this.prisma.withTenant(condominioId, (tx) => this.armarExportacion(tx, id));
    const archivo = formato === 'PDF' ? await generarPdf(datos) : await generarWord(datos);
    const sha256 = createHash('sha256').update(archivo).digest('hex');
    await this.prisma.withTenant(condominioId, async (tx) => {
      await tx.genExportacion.create({ data: { condominioId, documentoId: id, version, formato, sha256, usuarioId } });
      await this.evento(tx, id, `EXPORTADO_${formato}`);
      await this.bitacora(tx, 'documento_exportado', 'gen_documento', id, { codigo: d.codigo, version, formato, sha256 });
    });
    return { archivo, nombre: `${d.codigo}.${formato === 'PDF' ? 'pdf' : 'docx'}`, mime: formato === 'PDF' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
  }

  async enviar(id: string, dto: EnviarDto) {
    const { condominioId, usuarioId } = ctx();
    if (!dto.todosPropietarios && !dto.propietarioIds.length && !dto.correos.length) throw new BadRequestException('Seleccione al menos un destinatario.');
    const preparado = await this.prisma.withTenant(condominioId, async (tx) => {
      const x = await this.armarExportacion(tx, id);
      await this.exigir(tx, this.area(x.d.tipo), 'aprobar', 'Solo quien tiene permiso de aprobación distribuye documentos.');
      const destinos = new Map<string, { correo: string; nombre: string | null; propietarioId: string | null }>();
      const propietarios = await tx.propietario.findMany({ where: { condominioId, activo: true, ...(dto.todosPropietarios ? {} : { id: { in: dto.propietarioIds } }) }, select: { id: true, nombre: true, correo: true } });
      const sinCorreo: string[] = [];
      for (const p of propietarios) {
        if (p.correo) destinos.set(p.correo.toLowerCase(), { correo: p.correo, nombre: p.nombre, propietarioId: p.id }); else sinCorreo.push(p.nombre);
      }
      for (const c of dto.correos) if (!destinos.has(c.toLowerCase())) destinos.set(c.toLowerCase(), { correo: c, nombre: null, propietarioId: null });
      if (destinos.size === 0) throw new ConflictException('Ningún destinatario tiene correo registrado.');
      if (destinos.size > 500) throw new BadRequestException('Máximo 500 destinatarios por envío.');
      const previos = await tx.genEnvio.findMany({ where: { condominioId, documentoId: id, version: x.version }, select: { id: true, destinatarioCorreo: true, estado: true } });
      const porCorreo = new Map(previos.map((p) => [p.destinatarioCorreo.toLowerCase(), p]));
      const porEnviar: { envioId: string; correo: string; nombre: string | null }[] = [];
      let yaEnviados = 0;
      for (const [clave, dst] of destinos) {
        const previo = porCorreo.get(clave);
        if (previo?.estado === 'ENVIADO') { yaEnviados++; continue; }
        const e = previo ?? (await tx.genEnvio.create({ data: { condominioId, documentoId: id, version: x.version, propietarioId: dst.propietarioId, destinatarioNombre: dst.nombre, destinatarioCorreo: dst.correo, enviadoPor: usuarioId } }));
        porEnviar.push({ envioId: e.id, correo: dst.correo, nombre: dst.nombre });
      }
      await this.evento(tx, id, 'DISTRIBUCION_SOLICITADA');
      await this.bitacora(tx, 'documento_distribuido', 'gen_documento', id, { codigo: x.d.codigo, destinatarios: porEnviar.length, omitidos: yaEnviados, sinCorreo: sinCorreo.length });
      return { ...x, porEnviar, yaEnviados, sinCorreo };
    });
    const pdf = await generarPdf(preparado.datos);
    const cuerpo = `${dto.mensaje ? `${dto.mensaje}\n\n` : ''}Se adjunta el documento ${preparado.d.codigo}: ${preparado.d.titulo}.`;
    let enviados = 0, fallidos = 0;
    for (const dst of preparado.porEnviar) {
      let error: string | null = null;
      try {
        await this.mailer.enviar({ para: dst.correo, asunto: preparado.asunto.slice(0, 200), texto: cuerpo, adjuntos: [{ nombre: `${preparado.d.codigo}.pdf`, mimeType: 'application/pdf', contenido: pdf }] });
        enviados++;
      } catch (e) { fallidos++; error = (e instanceof Error ? e.message : 'Error de envío').slice(0, 300); }
      await this.prisma.withTenant(condominioId, (tx) => tx.genEnvio.update({ where: { id: dst.envioId }, data: { estado: error ? 'FALLIDO' : 'ENVIADO', error, enviadoEn: error ? null : new Date() } }));
    }
    await this.prisma.withTenant(condominioId, async (tx) => {
      await tx.genExportacion.create({ data: { condominioId, documentoId: id, version: preparado.version, formato: 'PDF', sha256: createHash('sha256').update(pdf).digest('hex'), usuarioId } });
      await this.evento(tx, id, 'DISTRIBUIDO');
    });
    return { enviados, fallidos, yaEnviados: preparado.yaEnviados, sinCorreo: preparado.sinCorreo };
  }
}
