import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  evaluarTransicionInforme, periodoEquivalente, SECCIONES_INFORME, validarPeriodo, variacion,
  type Accion, type AreaCodigo, type EstadoInforme, type TipoInforme,
} from '@zulu/shared';
import * as XLSX from 'xlsx';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { Mailer } from '../auth/mailer';
import { evaluarPermiso } from '../autorizacion/evaluar-permiso';
import { reporteAPdf, type Reporte } from '../cartera/cartera.reportes';
import { contexto } from '../contexto/contexto-solicitud';
import { PrismaService } from '../prisma/prisma.service';
import { hoyEnBogota } from '../recaudos/recaudos.reglas';
import type { CrearProgramacion, Editar, Generar } from './informes.dto';
import { consultarSeccion, type Consulta, type Fuente, type Indicador, type Seccion } from './informes.fuentes';

type Tx = Prisma.TransactionClient;
type FilaVersion = Prisma.InformeVersionGetPayload<object>;
/** Área cuyo permiso gobierna cada tipo de informe (segregación por contenido). */
const AREA_TIPO: Record<TipoInforme, AreaCodigo> = { ADMINISTRATIVO: '01', FINANCIERO: '02', OPERATIVO: '05' };
const fechaDb = (s: string) => new Date(`${s}T12:00:00.000Z`);
const iso = (d: Date | null | undefined) => d?.toISOString().slice(0, 10) ?? null;
const esDuplicado = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

export interface Contenido {
  periodo: { inicio: string; fin: string };
  corte: string;
  generadoEn: string;
  secciones: Seccion[];
  fuentes: Fuente[];
  comparativo: { periodo: { inicio: string; fin: string }; indicadores: Record<string, { anterior: number | string | null; variacion: number | null }> };
  incompleto: boolean;
}

const ctx = () => {
  const c = contexto.actual();
  if (!c.condominioId || !c.usuarioId) throw new ForbiddenException();
  return { condominioId: c.condominioId, usuarioId: c.usuarioId, roles: c.roles ?? [], membresiaIds: c.membresiaIds ?? [] };
};
const numero = (v: Indicador['valor']) => (v === null || v === undefined ? null : Number(v));

@Injectable()
export class InformesService {
  constructor(private readonly prisma: PrismaService, private readonly auditoria: AuditoriaService, private readonly mailer: Mailer) {}

  // ───────────────────────────── Permisos y utilidades ─────────────────────────────

  private async puede(tx: Tx, area: AreaCodigo, accion: Accion) {
    const { roles, membresiaIds } = ctx();
    const permisos = await tx.permiso.findMany({ where: { membresiaId: { in: membresiaIds }, revocadoEn: null }, select: { area: true, accion: true, efecto: true, expedienteId: true } });
    return evaluarPermiso({ roles, permisos, area, accion }).permitido;
  }

  private async exigir(tx: Tx, tipo: TipoInforme, accion: Accion, mensaje: string) {
    if (!(await this.puede(tx, AREA_TIPO[tipo], accion))) throw new ForbiddenException(mensaje);
  }

  private async nombres(tx: Tx, ids: (string | null | undefined)[]) {
    const lista = [...new Set(ids.filter((x): x is string => !!x))];
    const filas = lista.length ? await tx.usuario.findMany({ where: { id: { in: lista } }, select: { id: true, nombre: true } }) : [];
    return new Map(filas.map((u) => [u.id, u.nombre]));
  }

  private async validarDestinatarios(tx: Tx, ids: string[]) {
    const { condominioId } = ctx();
    if (!ids.length) return;
    const n = await tx.membresia.findMany({ where: { condominioId, usuarioId: { in: ids }, activo: true, usuario: { activo: true } }, select: { usuarioId: true } });
    if (new Set(n.map((m) => m.usuarioId)).size !== new Set(ids).size) throw new NotFoundException('Algún destinatario no tiene membresía activa en esta copropiedad.');
  }

  private validarSecciones(tipo: TipoInforme, secciones?: string[]) {
    const validas = SECCIONES_INFORME[tipo];
    const elegidas = secciones?.length ? [...new Set(secciones)] : [...validas];
    if (elegidas.some((s) => !validas.includes(s))) throw new ConflictException('Sección no disponible para este tipo de informe.');
    return elegidas;
  }

  private validarPeriodo(inicio: string, fin: string, corte: string) {
    const v = validarPeriodo({ inicio, fin, corte });
    if (!v.ok) throw new ConflictException('Período inválido');
  }

  private async evento(tx: Tx, informeId: string, accion: string, extra: { anterior?: object; nuevo?: object; motivo?: string } = {}) {
    const { condominioId, usuarioId } = ctx();
    await tx.informeEvento.create({ data: { condominioId, informeId, actorId: usuarioId, accion, anterior: extra.anterior, nuevo: extra.nuevo, motivo: extra.motivo ?? null } });
    await this.auditoria.registrar(tx, { accion: `informe.${accion.toLowerCase()}`, objetoTipo: 'informe', objetoId: informeId, condominioId, despues: { ...extra.nuevo, motivo: extra.motivo } });
  }

  // ───────────────────────────── Generación (15.01–15.04, 15.06) ─────────────────────────────

  /** Consulta las fuentes del período y del período equivalente. Los módulos de origen siguen siendo la fuente oficial: aquí solo se toma una instantánea. */
  private async construir(tx: Tx, tipo: TipoInforme, p: { inicio: string; fin: string; corte: string; secciones: string[]; filtros: Consulta['filtros'] }): Promise<Contenido> {
    const { condominioId } = ctx();
    const base: Consulta = { condominioId, inicio: p.inicio, fin: p.fin, corte: p.corte, filtros: p.filtros };
    const prev = periodoEquivalente(p.inicio, p.fin);
    const baseAnterior: Consulta = { ...base, inicio: prev.inicio, fin: prev.fin, corte: prev.fin };
    const secciones: Seccion[] = [];
    const fuentes: Fuente[] = [];
    const comparativo: Contenido['comparativo']['indicadores'] = {};
    for (const clave of p.secciones) {
      const actual = await consultarSeccion(tx, clave, base);
      const anterior = await consultarSeccion(tx, clave, baseAnterior);
      secciones.push(actual.seccion);
      fuentes.push(actual.fuente);
      const hayAnterior = anterior.fuente.estado === 'DISPONIBLE';
      for (const i of actual.seccion.indicadores) {
        const previo = hayAnterior ? anterior.seccion.indicadores.find((x) => x.clave === i.clave)?.valor ?? null : null;
        comparativo[i.clave] = { anterior: previo, variacion: variacion(numero(i.valor), numero(previo)) };
      }
    }
    return {
      periodo: { inicio: p.inicio, fin: p.fin }, corte: p.corte, generadoEn: new Date().toISOString(), secciones, fuentes,
      comparativo: { periodo: prev, indicadores: comparativo }, incompleto: fuentes.some((f) => f.estado !== 'DISPONIBLE'),
    };
  }

  async previa(dto: Omit<Generar, 'titulo' | 'observaciones'>) {
    const { condominioId } = ctx();
    const corte = dto.corte ?? dto.fin;
    this.validarPeriodo(dto.inicio, dto.fin, corte);
    const secciones = this.validarSecciones(dto.tipo, dto.secciones);
    return this.prisma.withTenant(condominioId, async (tx) => {
      await this.exigir(tx, dto.tipo, 'leer', 'No tiene permiso para consultar este informe.');
      return this.construir(tx, dto.tipo, { inicio: dto.inicio, fin: dto.fin, corte, secciones, filtros: dto.filtros ?? {} });
    });
  }

  private async crearInforme(tx: Tx, d: { tipo: TipoInforme; titulo: string; inicio: string; fin: string; corte: string; secciones: string[]; filtros: Consulta['filtros']; observaciones?: string | null; destinatarios?: string[]; programacionId?: string }) {
    const { condominioId, usuarioId } = ctx();
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`informe:${condominioId}`}, 0))`;
    const max = await tx.informe.aggregate({ where: { condominioId }, _max: { consecutivo: true } });
    const consecutivo = (max._max.consecutivo ?? 0) + 1;
    const codigo = `INF-${String(consecutivo).padStart(4, '0')}`;
    const informe = await tx.informe.create({ data: { condominioId, consecutivo, codigo, tipo: d.tipo, titulo: d.titulo, periodoInicio: fechaDb(d.inicio), periodoFin: fechaDb(d.fin), programacionId: d.programacionId ?? null, creadoPor: usuarioId } });
    const contenido = await this.construir(tx, d.tipo, d);
    const v = await tx.informeVersion.create({ data: { condominioId, informeId: informe.id, numero: 1, corte: fechaDb(d.corte), secciones: d.secciones, filtros: d.filtros, contenido: contenido as unknown as Prisma.InputJsonValue, observaciones: d.observaciones ?? null, destinatarios: d.destinatarios ?? [], autorId: usuarioId } });
    await this.evento(tx, informe.id, 'GENERADO', { nuevo: { codigo, version: 1, tipo: d.tipo, incompleto: contenido.incompleto } });
    return { informe, version: v, contenido };
  }

  async generar(dto: Generar) {
    const { condominioId } = ctx();
    const corte = dto.corte ?? dto.fin;
    this.validarPeriodo(dto.inicio, dto.fin, corte);
    const secciones = this.validarSecciones(dto.tipo, dto.secciones);
    return this.prisma.withTenant(condominioId, async (tx) => {
      await this.exigir(tx, dto.tipo, 'crear', 'No tiene permiso para generar este informe.');
      const r = await this.crearInforme(tx, { ...dto, corte, secciones, filtros: dto.filtros ?? {} });
      return { id: r.informe.id, codigo: r.informe.codigo, version: 1, estado: 'BORRADOR', incompleto: r.contenido.incompleto, mensaje: 'Informe generado' };
    });
  }

  // ───────────────────────────── Consulta ─────────────────────────────

  /** Puede leer: permiso de lectura del área del tipo, o ser destinatario de una versión publicada. */
  private async puedeLeer(tx: Tx, tipo: TipoInforme, version?: Pick<FilaVersion, 'estado' | 'destinatarios'>) {
    if (await this.puede(tx, AREA_TIPO[tipo], 'leer')) return true;
    const { usuarioId } = ctx();
    return !!version && ['PUBLICADO', 'ARCHIVADO'].includes(version.estado) && version.destinatarios.includes(usuarioId);
  }

  async listar(f: { tipo?: string; estado?: string; buscar?: string }) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const filas = await tx.informe.findMany({
        where: { condominioId, ...(f.tipo ? { tipo: f.tipo } : {}), ...(f.buscar ? { OR: [{ titulo: { contains: f.buscar, mode: 'insensitive' } }, { codigo: { contains: f.buscar, mode: 'insensitive' } }] } : {}) },
        orderBy: { consecutivo: 'desc' }, take: 300, include: { versiones: { orderBy: { numero: 'desc' }, select: { numero: true, estado: true, corte: true, autorId: true, destinatarios: true } } },
      });
      const lectura = new Map<string, boolean>();
      for (const t of ['ADMINISTRATIVO', 'FINANCIERO', 'OPERATIVO'] as TipoInforme[]) lectura.set(t, await this.puede(tx, AREA_TIPO[t], 'leer'));
      const visibles = filas.filter((i) => lectura.get(i.tipo) || i.versiones.some((v) => ['PUBLICADO', 'ARCHIVADO'].includes(v.estado) && v.destinatarios.includes(usuarioId)));
      const nombres = await this.nombres(tx, visibles.map((i) => i.versiones[0]?.autorId));
      return visibles
        .map((i) => {
          const vigente = lectura.get(i.tipo) ? i.versiones[0] : i.versiones.find((v) => ['PUBLICADO', 'ARCHIVADO'].includes(v.estado) && v.destinatarios.includes(usuarioId));
          return { id: i.id, codigo: i.codigo, tipo: i.tipo, titulo: i.titulo, periodoInicio: iso(i.periodoInicio), periodoFin: iso(i.periodoFin), version: vigente?.numero ?? 0, estado: vigente?.estado ?? 'BORRADOR', corte: iso(vigente?.corte), autor: vigente ? nombres.get(vigente.autorId) ?? null : null, programado: !!i.programacionId };
        })
        .filter((i) => !f.estado || i.estado === f.estado);
    });
  }

  private async cargarInforme(tx: Tx, id: string) {
    const { condominioId } = ctx();
    const informe = await tx.informe.findFirst({ where: { condominioId, id } });
    if (!informe) throw new NotFoundException('No se encontró el informe.');
    return informe;
  }

  async detalle(id: string, numeroVersion?: number) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const informe = await this.cargarInforme(tx, id);
      const versiones = await tx.informeVersion.findMany({ where: { condominioId, informeId: id }, orderBy: { numero: 'asc' } });
      const leer = await this.puede(tx, AREA_TIPO[informe.tipo as TipoInforme], 'leer');
      const visibles = leer ? versiones : versiones.filter((v) => ['PUBLICADO', 'ARCHIVADO'].includes(v.estado) && v.destinatarios.includes(usuarioId));
      if (!visibles.length) throw new NotFoundException('No se encontró el informe.');
      const v = numeroVersion ? visibles.find((x) => x.numero === numeroVersion) : visibles[visibles.length - 1];
      if (!v) throw new NotFoundException('No se encontró la versión.');
      const [revisiones, eventos, exportaciones] = await Promise.all([
        tx.informeRevision.findMany({ where: { condominioId, versionId: v.id }, orderBy: { createdAt: 'asc' } }),
        leer ? tx.informeEvento.findMany({ where: { condominioId, informeId: id }, orderBy: { createdAt: 'asc' } }) : Promise.resolve([]),
        leer ? tx.informeExportacion.findMany({ where: { condominioId, versionId: v.id }, orderBy: { createdAt: 'asc' } }) : Promise.resolve([]),
      ]);
      const nombres = await this.nombres(tx, [v.autorId, v.aprobadoPor, v.publicadoPor, ...revisiones.map((r) => r.actorId), ...eventos.map((e) => e.actorId), ...exportaciones.map((x) => x.actorId), ...v.destinatarios]);
      // Consulta de un informe financiero o jurídico: queda en la bitácora (consulta sensible).
      if (informe.tipo === 'FINANCIERO') await this.auditoria.registrar(tx, { accion: 'informe.consultado', objetoTipo: 'informe', objetoId: id, condominioId, despues: { version: v.numero } });
      const editar = await this.puede(tx, AREA_TIPO[informe.tipo as TipoInforme], 'editar');
      const aprobar = await this.puede(tx, AREA_TIPO[informe.tipo as TipoInforme], 'aprobar');
      const exportar = await this.puede(tx, AREA_TIPO[informe.tipo as TipoInforme], 'exportar');
      const esAutor = v.autorId === usuarioId;
      return {
        id: informe.id, codigo: informe.codigo, tipo: informe.tipo, titulo: informe.titulo, periodoInicio: iso(informe.periodoInicio), periodoFin: iso(informe.periodoFin), programacionId: informe.programacionId,
        versiones: visibles.map((x) => ({ numero: x.numero, estado: x.estado, corte: iso(x.corte), autor: nombres.get(x.autorId) ?? null, publicadoEn: x.publicadoEn })),
        version: { numero: v.numero, estado: v.estado, corte: iso(v.corte), secciones: v.secciones, filtros: v.filtros, observaciones: v.observaciones, autor: nombres.get(v.autorId) ?? null, aprobadoPor: v.aprobadoPor ? nombres.get(v.aprobadoPor) ?? null : null, publicadoPor: v.publicadoPor ? nombres.get(v.publicadoPor) ?? null : null, publicadoEn: v.publicadoEn, destinatarios: v.destinatarios.map((d) => ({ id: d, nombre: nombres.get(d) ?? null })), contenido: v.contenido as unknown as Contenido },
        puede: {
          editar: v.estado === 'BORRADOR' && (esAutor || editar), enviarRevision: v.estado === 'BORRADOR' && (esAutor || editar), revisar: v.estado === 'EN_REVISION' && aprobar && !esAutor,
          publicar: v.estado === 'APROBADO' && aprobar, archivar: v.estado === 'PUBLICADO' && aprobar, nuevaVersion: ['PUBLICADO', 'ARCHIVADO'].includes(v.estado) && visibles[visibles.length - 1]?.numero === v.numero && (editar || aprobar) && leer, exportar: exportar && leer,
        },
        revisiones: revisiones.map((r) => ({ id: r.id, actor: nombres.get(r.actorId) ?? null, decision: r.decision, motivo: r.motivo, fecha: r.createdAt })),
        exportaciones: exportaciones.map((x) => ({ id: x.id, formato: x.formato, actor: nombres.get(x.actorId) ?? null, fecha: x.createdAt })),
        eventos: eventos.map((e) => ({ id: e.id, accion: e.accion, actor: nombres.get(e.actorId) ?? null, anterior: e.anterior, nuevo: e.nuevo, motivo: e.motivo, fecha: e.createdAt })),
      };
    });
  }

  // ───────────────────────────── Edición, revisión y publicación (15.04, 15.05) ─────────────────────────────

  /** Bloquea la versión y devuelve el informe: toda transición ocurre bajo `FOR UPDATE`. */
  private async cargarVersion(tx: Tx, id: string, numeroVersion: number) {
    const { condominioId, usuarioId } = ctx();
    const informe = await this.cargarInforme(tx, id);
    const filas = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM informe_version WHERE informe_id = ${id}::uuid AND numero = ${numeroVersion} AND condominio_id = ${condominioId}::uuid FOR UPDATE`;
    if (!filas.length) throw new NotFoundException('No se encontró la versión.');
    const v = await tx.informeVersion.findFirstOrThrow({ where: { condominioId, id: filas[0]!.id } });
    const tipo = informe.tipo as TipoInforme;
    if (!(await this.puede(tx, AREA_TIPO[tipo], 'leer'))) throw new NotFoundException('No se encontró el informe.');
    return { informe, v, tipo, esAutor: v.autorId === usuarioId };
  }

  private exigirTransicion(desde: string, hacia: EstadoInforme) {
    const t = evaluarTransicionInforme(desde as EstadoInforme, hacia);
    if (!t.ok) throw new ConflictException(t.mensaje);
  }

  async editar(id: string, numeroVersion: number, dto: Editar) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const { informe, v, tipo, esAutor } = await this.cargarVersion(tx, id, numeroVersion);
      if (!esAutor) await this.exigir(tx, tipo, 'editar', 'No tiene permiso para editar este informe.');
      if (v.estado !== 'BORRADOR') throw new ConflictException('Solo se edita un borrador; una versión publicada es inmutable, cree una nueva versión.');
      const corte = dto.corte ?? iso(v.corte)!;
      this.validarPeriodo(iso(informe.periodoInicio)!, iso(informe.periodoFin)!, corte);
      const secciones = this.validarSecciones(tipo, dto.secciones ?? v.secciones);
      const filtros = dto.filtros ?? (v.filtros as Consulta['filtros']);
      const contenido = await this.construir(tx, tipo, { inicio: iso(informe.periodoInicio)!, fin: iso(informe.periodoFin)!, corte, secciones, filtros });
      await tx.informeVersion.update({ where: { id: v.id }, data: { corte: fechaDb(corte), secciones, filtros, contenido: contenido as unknown as Prisma.InputJsonValue, observaciones: dto.observaciones ?? v.observaciones } });
      await this.evento(tx, id, 'EDITADO', { anterior: { corte: iso(v.corte), secciones: v.secciones }, nuevo: { version: numeroVersion, corte, secciones } });
      return { id, version: numeroVersion, incompleto: contenido.incompleto, mensaje: 'Informe generado' };
    });
  }

  async enviarRevision(id: string, numeroVersion: number) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const { v, tipo, esAutor } = await this.cargarVersion(tx, id, numeroVersion);
      if (!esAutor) await this.exigir(tx, tipo, 'editar', 'No tiene permiso para enviar este informe a revisión.');
      this.exigirTransicion(v.estado, 'EN_REVISION');
      await tx.informeVersion.update({ where: { id: v.id }, data: { estado: 'EN_REVISION' } });
      await tx.informeRevision.create({ data: { condominioId, versionId: v.id, actorId: usuarioId, decision: 'ENVIADO' } });
      await this.evento(tx, id, 'ENVIADO_REVISION', { anterior: { estado: v.estado }, nuevo: { estado: 'EN_REVISION', version: numeroVersion } });
      return { id, version: numeroVersion, estado: 'EN_REVISION', mensaje: 'Enviado a revisión' };
    });
  }

  /** Revisar exige aprobar el área del informe y no ser quien lo elaboró (segregación de funciones). */
  private async exigirRevisor(tx: Tx, tipo: TipoInforme, esAutor: boolean) {
    await this.exigir(tx, tipo, 'aprobar', 'No tiene permiso para aprobar');
    if (esAutor) throw new ForbiddenException('No tiene permiso para aprobar');
  }

  async devolver(id: string, numeroVersion: number, motivo: string) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const { v, tipo, esAutor } = await this.cargarVersion(tx, id, numeroVersion);
      await this.exigirRevisor(tx, tipo, esAutor);
      if (!motivo || motivo.trim().length < 3) throw new ConflictException('Indique motivo de devolución');
      this.exigirTransicion(v.estado, 'BORRADOR');
      if (v.estado !== 'EN_REVISION') throw new ConflictException('Solo se devuelve un informe en revisión.');
      await tx.informeVersion.update({ where: { id: v.id }, data: { estado: 'BORRADOR' } });
      await tx.informeRevision.create({ data: { condominioId, versionId: v.id, actorId: usuarioId, decision: 'DEVUELTO', motivo } });
      await this.evento(tx, id, 'DEVUELTO', { anterior: { estado: v.estado }, nuevo: { estado: 'BORRADOR', version: numeroVersion }, motivo });
      return { id, version: numeroVersion, estado: 'BORRADOR', mensaje: 'Informe devuelto' };
    });
  }

  async aprobar(id: string, numeroVersion: number) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const { v, tipo, esAutor } = await this.cargarVersion(tx, id, numeroVersion);
      await this.exigirRevisor(tx, tipo, esAutor);
      this.exigirTransicion(v.estado, 'APROBADO');
      await tx.informeVersion.update({ where: { id: v.id }, data: { estado: 'APROBADO', aprobadoPor: usuarioId } });
      await tx.informeRevision.create({ data: { condominioId, versionId: v.id, actorId: usuarioId, decision: 'APROBADO' } });
      await this.evento(tx, id, 'APROBADO', { anterior: { estado: v.estado }, nuevo: { estado: 'APROBADO', version: numeroVersion } });
      return { id, version: numeroVersion, estado: 'APROBADO', mensaje: 'Informe aprobado' };
    });
  }

  async publicar(id: string, numeroVersion: number, destinatarios: string[]) {
    const { condominioId, usuarioId } = ctx();
    const r = await this.prisma.withTenant(condominioId, async (tx) => {
      const { informe, v, tipo } = await this.cargarVersion(tx, id, numeroVersion);
      await this.exigir(tx, tipo, 'aprobar', 'No tiene permiso para publicar');
      this.exigirTransicion(v.estado, 'PUBLICADO');
      const lista = [...new Set(destinatarios.length ? destinatarios : v.destinatarios)];
      await this.validarDestinatarios(tx, lista);
      // La publicación archiva la versión publicada anterior: solo una vigente por informe.
      await tx.informeVersion.updateMany({ where: { condominioId, informeId: id, estado: 'PUBLICADO', NOT: { id: v.id } }, data: { estado: 'ARCHIVADO' } });
      await tx.informeVersion.update({ where: { id: v.id }, data: { estado: 'PUBLICADO', publicadoPor: usuarioId, publicadoEn: new Date(), destinatarios: lista } });
      await this.evento(tx, id, 'PUBLICADO', { anterior: { estado: v.estado }, nuevo: { estado: 'PUBLICADO', version: numeroVersion, destinatarios: lista.length } });
      const usuarios = lista.length ? await tx.usuario.findMany({ where: { id: { in: lista } }, select: { email: true } }) : [];
      return { codigo: informe.codigo, titulo: informe.titulo, correos: usuarios.map((u) => u.email) };
    });
    let enviados = 0;
    for (const para of r.correos) {
      try { await this.mailer.enviar({ para, asunto: `Informe publicado: ${r.codigo}`, texto: `Se publicó el informe ${r.codigo} · ${r.titulo}. Ingrese a ZULU para consultarlo.` }); enviados += 1; } catch { /* la publicación ya quedó registrada; el aviso es complementario */ }
    }
    return { id, version: numeroVersion, estado: 'PUBLICADO', notificados: enviados, mensaje: 'Informe publicado' };
  }

  async archivar(id: string, numeroVersion: number) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const { v, tipo } = await this.cargarVersion(tx, id, numeroVersion);
      await this.exigir(tx, tipo, 'aprobar', 'No tiene permiso para archivar');
      this.exigirTransicion(v.estado, 'ARCHIVADO');
      await tx.informeVersion.update({ where: { id: v.id }, data: { estado: 'ARCHIVADO' } });
      await this.evento(tx, id, 'ARCHIVADO', { anterior: { estado: v.estado }, nuevo: { estado: 'ARCHIVADO', version: numeroVersion } });
      return { id, version: numeroVersion, estado: 'ARCHIVADO', mensaje: 'Informe archivado' };
    });
  }

  /** Corregir un informe publicado crea una versión nueva en borrador; la publicada no se toca (RN-04). */
  async nuevaVersion(id: string) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const informe = await this.cargarInforme(tx, id);
      const tipo = informe.tipo as TipoInforme;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`informe-version:${id}`}, 0))`;
      await this.exigir(tx, tipo, 'editar', 'No tiene permiso para crear una nueva versión.');
      const ultima = await tx.informeVersion.findFirst({ where: { condominioId, informeId: id }, orderBy: { numero: 'desc' } });
      if (!ultima) throw new NotFoundException('No se encontró el informe.');
      if (!['PUBLICADO', 'ARCHIVADO'].includes(ultima.estado)) throw new ConflictException('Ya hay una versión en curso; edítela o publíquela primero.');
      const corte = iso(ultima.corte)!;
      const contenido = await this.construir(tx, tipo, { inicio: iso(informe.periodoInicio)!, fin: iso(informe.periodoFin)!, corte, secciones: ultima.secciones, filtros: ultima.filtros as Consulta['filtros'] });
      const nueva = await tx.informeVersion.create({ data: { condominioId, informeId: id, numero: ultima.numero + 1, corte: ultima.corte, secciones: ultima.secciones, filtros: ultima.filtros as Prisma.InputJsonValue, contenido: contenido as unknown as Prisma.InputJsonValue, observaciones: ultima.observaciones, destinatarios: ultima.destinatarios, autorId: usuarioId } });
      await this.evento(tx, id, 'NUEVA_VERSION', { anterior: { version: ultima.numero }, nuevo: { version: nueva.numero } });
      return { id, version: nueva.numero, estado: 'BORRADOR', mensaje: 'Informe generado' };
    });
  }

  // ───────────────────────────── Exportación (15.05) ─────────────────────────────

  private tabla(c: Contenido): Reporte['filas'] {
    const filas: Reporte['filas'] = [];
    for (const s of c.secciones) {
      for (const i of s.indicadores) {
        const comp = c.comparativo.indicadores[i.clave];
        filas.push([s.titulo, i.nombre, i.valor === null ? 'No aplica' : i.unidad === '%' ? `${i.valor} %` : i.valor, comp?.anterior === null || comp === undefined ? '—' : String(comp.anterior), comp?.variacion === null || comp === undefined ? '—' : `${comp.variacion} %`, i.nota ?? '']);
      }
    }
    for (const f of c.fuentes) if (f.estado !== 'DISPONIBLE') filas.push([f.modulo, f.estado === 'NO_DISPONIBLE' ? 'Fuente no disponible' : 'Sin datos en la fuente', '—', '—', '—', f.nota ?? '']);
    return filas;
  }

  async exportar(id: string, numeroVersion: number, formato: 'pdf' | 'xlsx') {
    const { condominioId, usuarioId } = ctx();
    const r = await this.prisma.withTenant(condominioId, async (tx) => {
      const informe = await this.cargarInforme(tx, id);
      const tipo = informe.tipo as TipoInforme;
      if (!(await this.puede(tx, AREA_TIPO[tipo], 'exportar')) || !(await this.puede(tx, AREA_TIPO[tipo], 'leer'))) throw new ForbiddenException('No tiene permiso para exportar');
      const v = await tx.informeVersion.findFirst({ where: { condominioId, informeId: id, numero: numeroVersion } });
      if (!v) throw new NotFoundException('No se encontró la versión.');
      await tx.informeExportacion.create({ data: { condominioId, versionId: v.id, actorId: usuarioId, formato } });
      await this.auditoria.registrar(tx, { accion: 'informe.exportado', objetoTipo: 'informe', objetoId: id, condominioId, despues: { version: numeroVersion, formato, estado: v.estado } });
      const ent = await tx.condominio.findFirst({ where: { id: condominioId }, select: { razonSocial: true } });
      return { informe, v, entidad: ent?.razonSocial ?? 'Copropiedad', contenido: v.contenido as unknown as Contenido };
    });
    const { informe, v, contenido } = r;
    const marca = v.estado === 'PUBLICADO' ? '' : ` · versión ${v.numero} ${v.estado === 'BORRADOR' ? '(borrador, sin aprobar)' : `(${v.estado.toLowerCase()})`}`;
    const reporte: Reporte = {
      titulo: `${informe.codigo} · ${informe.titulo}`, subtitulo: `Período ${iso(informe.periodoInicio)} a ${iso(informe.periodoFin)} · versión ${v.numero}${marca}`, archivo: `${informe.codigo}-v${v.numero}`, entidad: r.entidad, corte: iso(v.corte)!,
      columnas: [{ titulo: 'Sección', ancho: 3 }, { titulo: 'Indicador', ancho: 5 }, { titulo: 'Valor', ancho: 2 }, { titulo: 'Período anterior', ancho: 2 }, { titulo: 'Variación', ancho: 1.5 }, { titulo: 'Nota', ancho: 4 }],
      filas: this.tabla(contenido),
    };
    if (formato === 'pdf') return { archivo: await reporteAPdf(reporte), nombre: `${reporte.archivo}.pdf`, tipo: 'application/pdf' };
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet([[reporte.entidad], [reporte.titulo], [reporte.subtitulo ?? ''], [`Fecha de corte: ${iso(v.corte)}`], [], reporte.columnas.map((c) => c.titulo), ...reporte.filas]), 'Indicadores');
    XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet([['Fuente', 'Estado', 'Consultada', 'Referencia', 'Nota'], ...contenido.fuentes.map((f) => [f.modulo, f.estado, f.consultadoEn, f.referencia, f.nota ?? ''])]), 'Fuentes');
    for (const s of contenido.secciones) if (s.detalle?.filas.length) XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet([s.detalle.columnas, ...s.detalle.filas]), s.titulo.slice(0, 31));
    return { archivo: XLSX.write(libro, { type: 'buffer', bookType: 'xlsx' }) as Buffer, nombre: `${reporte.archivo}.xlsx`, tipo: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
  }

  // ───────────────────────────── Programación (15.05) ─────────────────────────────

  async crearProgramacion(dto: CrearProgramacion) {
    const { condominioId, usuarioId } = ctx();
    const secciones = this.validarSecciones(dto.tipo, dto.secciones);
    return this.prisma.withTenant(condominioId, async (tx) => {
      await this.exigir(tx, dto.tipo, 'crear', 'No tiene permiso para programar este informe.');
      await this.validarDestinatarios(tx, dto.destinatarios);
      const p = await tx.informeProgramacion.create({ data: { condominioId, titulo: dto.titulo, tipo: dto.tipo, secciones, frecuencia: dto.frecuencia, proxima: fechaDb(dto.proxima), destinatarios: dto.destinatarios, creadoPor: usuarioId } });
      await this.auditoria.registrar(tx, { accion: 'informe.programacion_creada', objetoTipo: 'informe_programacion', objetoId: p.id, condominioId, despues: { frecuencia: p.frecuencia } });
      return { id: p.id, mensaje: 'Programación registrada' };
    });
  }

  async listarProgramaciones() {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const filas = await tx.informeProgramacion.findMany({ where: { condominioId }, orderBy: { createdAt: 'desc' }, include: { _count: { select: { informes: true } } } });
      const visibles: typeof filas = [];
      for (const f of filas) if (await this.puede(tx, AREA_TIPO[f.tipo as TipoInforme], 'leer')) visibles.push(f);
      return visibles.map((p) => ({ id: p.id, titulo: p.titulo, tipo: p.tipo, frecuencia: p.frecuencia, proxima: iso(p.proxima), activa: p.activa, destinatarios: p.destinatarios.length, informes: p._count.informes }));
    });
  }

  private static periodoProgramado(proxima: string, frecuencia: string) {
    const [a, m, d] = proxima.split('-').map(Number) as [number, number, number];
    const meses = frecuencia === 'MENSUAL' ? 1 : frecuencia === 'TRIMESTRAL' ? 3 : frecuencia === 'ANUAL' ? 12 : 0;
    const ms = Date.UTC(a, m - 1, d);
    const inicio = meses ? Date.UTC(a, m - 1 - meses, d) : ms - 7 * 86_400_000;
    const siguiente = meses ? Date.UTC(a, m - 1 + meses, d) : ms + 7 * 86_400_000;
    const f = (x: number) => new Date(x).toISOString().slice(0, 10);
    return { inicio: f(inicio), fin: f(ms - 86_400_000), siguiente: f(siguiente) };
  }

  /** Genera los informes vencidos. Idempotente: una sola vez por (programación, período inicial). */
  async ejecutarProgramaciones(soloCreadorId?: string) {
    const { condominioId } = ctx();
    const hoy = hoyEnBogota();
    return this.prisma.withTenant(condominioId, async (tx) => {
      if (!(await this.puede(tx, '09', 'aprobar'))) throw new ForbiddenException('No tiene permiso para ejecutar programaciones.');
      const debidas = await tx.informeProgramacion.findMany({ where: { condominioId, activa: true, proxima: { lte: fechaDb(hoy) }, ...(soloCreadorId ? { creadoPor: soloCreadorId } : {}) }, orderBy: { proxima: 'asc' } });
      let generados = 0; let existentes = 0;
      for (const p of debidas) {
        let proxima = iso(p.proxima)!;
        for (let i = 0; i < 24 && proxima <= hoy; i += 1) {
          const per = InformesService.periodoProgramado(proxima, p.frecuencia);
          const ya = await tx.informe.findFirst({ where: { programacionId: p.id, periodoInicio: fechaDb(per.inicio) }, select: { id: true } });
          if (ya) existentes += 1;
          else {
            await this.crearInforme(tx, { tipo: p.tipo as TipoInforme, titulo: `${p.titulo} · ${per.inicio} a ${per.fin}`, inicio: per.inicio, fin: per.fin, corte: per.fin, secciones: p.secciones, filtros: {}, destinatarios: p.destinatarios, programacionId: p.id });
            generados += 1;
          }
          proxima = per.siguiente;
        }
        await tx.informeProgramacion.update({ where: { id: p.id }, data: { proxima: fechaDb(proxima) } });
      }
      return { generados, existentes, mensaje: generados ? 'Informe generado' : 'No había informes por generar' };
    });
  }

  catalogo() { return { tipos: SECCIONES_INFORME, areas: AREA_TIPO }; }

  async bitacora(id: string) {
    const d = await this.detalle(id);
    return d.eventos;
  }
}

export { esDuplicado };
