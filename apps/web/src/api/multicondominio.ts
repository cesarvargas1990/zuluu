import { api } from './cliente';

export interface PerfilCopropiedad {
  id: string;
  razonSocial: string;
  nit: string;
  estado: 'ACTIVO' | 'INACTIVO';
  direccion: string | null;
  ciudad: string | null;
  representanteLegal: string | null;
  telefono: string | null;
  correoContacto: string | null;
  colorPrimario: string | null;
  logoData: string | null;
  membrete: string | null;
  inactivadoEn: string | null;
  inactivadoMotivo: string | null;
}

export type DatosPerfil = Partial<
  Pick<
    PerfilCopropiedad,
    | 'direccion'
    | 'ciudad'
    | 'representanteLegal'
    | 'telefono'
    | 'correoContacto'
    | 'colorPrimario'
    | 'logoData'
    | 'membrete'
  >
>;

/** `null` = el usuario no puede ver ese indicador en esa copropiedad (nunca se muestra como cero). */
export interface Indicadores {
  unidades: number | null;
  pqrsAbiertas: number | null;
  tareasVencidas: number | null;
  ordenesAbiertas: number | null;
}

export interface FilaPanel {
  condominioId: string;
  razonSocial: string;
  grupoNombre: string | null;
  estado: 'ACTIVO' | 'INACTIVO';
  roles: string[];
  logoData: string | null;
  colorPrimario: string | null;
  indicadores: Indicadores | null;
}

export interface Panel {
  generadoEn: string;
  copropiedades: FilaPanel[];
  consolidado: Indicadores;
}

export const multicondominioApi = {
  perfil: () => api<PerfilCopropiedad>('/multicondominio/perfil'),
  actualizarPerfil: (datos: DatosPerfil) =>
    api<PerfilCopropiedad>('/multicondominio/perfil', { metodo: 'PATCH', cuerpo: datos }),
  panel: () => api<Panel>('/multicondominio/panel'),
};
