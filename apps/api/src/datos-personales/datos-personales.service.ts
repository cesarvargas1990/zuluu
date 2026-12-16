import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  PLANTILLA_AUTORIZACION,
  PLANTILLA_POLITICA,
  pendientesTextoDatos,
  resolverTextoDatos,
  variablesNoAdmitidas,
} from '@zulu/shared';
import type { AutorizacionDatos, Prisma, SolicitudTitular } from '@prisma/client';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { contexto } from '../contexto/contexto-solicitud';
import { PrismaService } from '../prisma/prisma.service';
import { hoyEnBogota } from '../recaudos/recaudos.reglas';
import {
  fechaLimite,
  puedeCambiarEstado,
  type EstadoSolicitud,
  type TipoSolicitud,
} from './datos-personales.reglas';

export interface NuevaAutorizacion {
  titular: string;
  documento: string;
  finalidad: string;
  versionPolitica: string;
  canal: string;
}
export interface NuevoTexto {
  version: string;
  politica: string;
  autorizacion: string;
  aprobadoPor?: string;
}
export interface NuevaSolicitud {
  titular: string;
  documento: string;
  tipo: TipoSolicitud;
  detalle: string;
  fechaRecibida: string;
}
export interface CambioSolicitud {
  estado: EstadoSolicitud;
  respuesta?: string;
  prorrogar?: boolean;
}

const dia = (d: Date) => d.toISOString().slice(0, 10);
const vista = (s: SolicitudTitular) => ({
  ...s,
  fechaRecibida: dia(s.fechaRecibida),
  fechaLimite: dia(s.fechaLimite),
});

const fechaLarga = (iso: string) =>
  new Intl.DateTimeFormat('es-CO', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(iso));

/** Valores de las variables de los textos legales; lo que no esté en el perfil queda en null. */
async function valoresDe(tx: Prisma.TransactionClient, condominioId: string) {
  const c = await tx.condominio.findUnique({ where: { id: condominioId } });
  const hoy = fechaLarga(hoyEnBogota());
  return {
    'copropiedad.nombre': c?.razonSocial ?? null,
    'copropiedad.nit': c?.nit ?? null,
    'copropiedad.direccion': c?.direccion ?? null,
    'copropiedad.ciudad': c?.ciudad ?? null,
    'copropiedad.representante': c?.representanteLegal ?? null,
    'copropiedad.telefono': c?.telefono ?? null,
    'copropiedad.correo': c?.correoContacto ?? null,
    'general.fecha_hoy': hoy,
    'general.ciudad_fecha': c?.ciudad ? `${c.ciudad}, ${hoy}` : null,
  } satisfies Record<string, string | null>;
}

@Injectable()
export class DatosPersonalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
  ) {}

  private get ctx() {
    const { condominioId, usuarioId } = contexto.actual();
    return { condominioId: condominioId!, usuarioId: usuarioId! };
  }

  autorizaciones(): Promise<AutorizacionDatos[]> {
    const { condominioId } = this.ctx;
    return this.prisma.withTenant(condominioId, (tx) =>
      tx.autorizacionDatos.findMany({ orderBy: { otorgadaEn: 'desc' }, take: 500 }),
    );
  }

  registrarAutorizacion(datos: NuevaAutorizacion) {
    const { condominioId, usuarioId } = this.ctx;
    return this.prisma.withTenant(condominioId, async (tx) => {
      const a = await tx.autorizacionDatos.create({
        data: { ...datos, condominioId, creadoPor: usuarioId },
      });
      // La bitácora no repite datos personales: basta el identificador.
      await this.auditoria.registrar(tx, {
        accion: 'datos.autorizacion_registrada',
        objetoTipo: 'autorizacion_datos',
        objetoId: a.id,
        condominioId,
        despues: { versionPolitica: a.versionPolitica, canal: a.canal },
      });
      return a;
    });
  }

  revocar(id: string) {
    const { condominioId } = this.ctx;
    return this.prisma.withTenant(condominioId, async (tx) => {
      const { count } = await tx.autorizacionDatos.updateMany({
        where: { id, revocadaEn: null },
        data: { revocadaEn: new Date() },
      });
      const a = await tx.autorizacionDatos.findUnique({ where: { id } });
      if (!a) throw new NotFoundException('Autorización no encontrada.');
      if (count === 0) throw new ConflictException('La autorización ya estaba revocada.');
      await this.auditoria.registrar(tx, {
        accion: 'datos.autorizacion_revocada',
        objetoTipo: 'autorizacion_datos',
        objetoId: id,
        condominioId,
      });
      return a;
    });
  }

  /** La versión más reciente; si no hay ninguna, la plantilla base. Incluye los valores de las variables. */
  textos() {
    const { condominioId } = this.ctx;
    return this.prisma.withTenant(condominioId, async (tx) => {
      const valores = await valoresDe(tx, condominioId);
      const ultimo = await tx.textoDatos.findFirst({ orderBy: { creadoEn: 'desc' } });
      if (ultimo) return { ...ultimo, valores };
      return {
        version: 'borrador',
        aprobadoPor: null,
        politica: PLANTILLA_POLITICA,
        autorizacion: PLANTILLA_AUTORIZACION,
        politicaFinal: null,
        autorizacionFinal: null,
        valores,
      };
    });
  }

  async guardarTexto(datos: NuevoTexto) {
    const { condominioId, usuarioId } = this.ctx;
    const ajenas = variablesNoAdmitidas(`${datos.politica}\n${datos.autorizacion}`);
    if (ajenas.length)
      throw new BadRequestException(`Variables no admitidas: ${ajenas.join(', ')}.`);
    return this.prisma.withTenant(condominioId, async (tx) => {
      const valores = await valoresDe(tx, condominioId);
      const politicaFinal = resolverTextoDatos(datos.politica, valores);
      const autorizacionFinal = resolverTextoDatos(datos.autorizacion, valores);
      const pendientes = pendientesTextoDatos(`${politicaFinal}\n${autorizacionFinal}`);
      if (datos.aprobadoPor && pendientes.length)
        throw new BadRequestException(
          `No se puede aprobar: falta completar ${pendientes.join(', ')}.`,
        );
      if (await tx.textoDatos.findFirst({ where: { version: datos.version } }))
        throw new ConflictException('Ya existe esa versión. Use un número de versión nuevo.');
      const t = await tx.textoDatos.create({
        data: {
          ...datos,
          aprobadoPor: datos.aprobadoPor || null,
          politicaFinal,
          autorizacionFinal,
          condominioId,
          creadoPor: usuarioId,
        },
      });
      await this.auditoria.registrar(tx, {
        accion: 'datos.texto_registrado',
        objetoTipo: 'texto_datos',
        objetoId: t.id,
        condominioId,
        despues: { version: t.version, aprobadoPor: t.aprobadoPor },
      });
      return t;
    });
  }

  async solicitudes() {
    const { condominioId } = this.ctx;
    const filas = await this.prisma.withTenant(condominioId, (tx) =>
      tx.solicitudTitular.findMany({ orderBy: [{ fechaLimite: 'asc' }], take: 500 }),
    );
    return filas.map(vista);
  }

  async registrarSolicitud(datos: NuevaSolicitud) {
    const { condominioId, usuarioId } = this.ctx;
    if (datos.fechaRecibida > hoyEnBogota())
      throw new BadRequestException('La fecha de recibido no puede ser futura.');
    return this.prisma.withTenant(condominioId, async (tx) => {
      const s = await tx.solicitudTitular.create({
        data: {
          ...datos,
          condominioId,
          creadoPor: usuarioId,
          fechaRecibida: new Date(datos.fechaRecibida),
          fechaLimite: new Date(fechaLimite(datos.tipo, datos.fechaRecibida, false)),
        },
      });
      await this.auditoria.registrar(tx, {
        accion: 'datos.solicitud_registrada',
        objetoTipo: 'solicitud_titular',
        objetoId: s.id,
        condominioId,
        despues: { tipo: s.tipo, fechaLimite: dia(s.fechaLimite) },
      });
      return vista(s);
    });
  }

  actualizarSolicitud(id: string, cambio: CambioSolicitud) {
    const { condominioId } = this.ctx;
    return this.prisma.withTenant(condominioId, async (tx) => {
      const actual = await tx.solicitudTitular.findUnique({ where: { id } });
      if (!actual) throw new NotFoundException('Solicitud no encontrada.');
      if (!puedeCambiarEstado(actual.estado as EstadoSolicitud, cambio.estado))
        throw new ConflictException(
          'La solicitud ya está cerrada o el cambio de estado no es válido.',
        );
      const cierra = cambio.estado === 'ATENDIDA' || cambio.estado === 'RECHAZADA';
      if (cierra && !cambio.respuesta)
        throw new BadRequestException('Escriba la respuesta dada al titular.');
      if (cambio.prorrogar && actual.prorrogada)
        throw new ConflictException('El plazo ya fue prorrogado.');
      const prorrogada = actual.prorrogada || !!cambio.prorrogar;
      const s = await tx.solicitudTitular.update({
        where: { id },
        data: {
          estado: cambio.estado,
          respuesta: cambio.respuesta ?? actual.respuesta,
          prorrogada,
          fechaLimite: new Date(
            fechaLimite(actual.tipo as TipoSolicitud, dia(actual.fechaRecibida), prorrogada),
          ),
        },
      });
      await this.auditoria.registrar(tx, {
        accion: 'datos.solicitud_actualizada',
        objetoTipo: 'solicitud_titular',
        objetoId: id,
        condominioId,
        antes: { estado: actual.estado, prorrogada: actual.prorrogada },
        despues: { estado: s.estado, prorrogada: s.prorrogada },
      });
      return vista(s);
    });
  }
}
