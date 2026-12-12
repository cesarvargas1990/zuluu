import type { Rol } from '@zulu/shared';

export interface ItemMenu {
  ruta: string;
  texto: string;
  icono: string;
  /** Roles que lo ven; sin valor = todos. */
  roles?: Rol[];
  /** Solo el superadministrador ZULU. */
  soloSuperadmin?: boolean;
}

export interface SeccionMenu {
  titulo: string;
  items: ItemMenu[];
}

/** Menú lateral. Los módulos M01–M10 se agregan aquí a medida que se construyan. */
export const MENU: SeccionMenu[] = [
  {
    titulo: 'General',
    items: [
      { ruta: '/', texto: 'Inicio', icono: 'bi-speedometer2' },
      { ruta: '/panel-copropiedades', texto: 'Panel de copropiedades', icono: 'bi-grid-1x2' },
      { ruta: '/copropiedad', texto: 'Perfil de la copropiedad', icono: 'bi-building-gear' },
    ],
  },
  {
    titulo: 'Gestión de la copropiedad',
    items: [
      {
        ruta: '/propietarios',
        texto: 'Propietarios y unidades',
        icono: 'bi-houses',
        roles: ['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR'],
      },
      {
        ruta: '/recaudos',
        texto: 'Pagos y recaudos',
        icono: 'bi-cash-coin',
        roles: ['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR'],
      },
      {
        ruta: '/cartera',
        texto: 'Gestión de cartera',
        icono: 'bi-bank',
        roles: ['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR'],
      },
      {
        ruta: '/cuentas-cobro',
        texto: 'Cuentas de cobro',
        icono: 'bi-receipt-cutoff',
        roles: ['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR'],
      },
      {
        ruta: '/ambiental',
        texto: 'Gestión ambiental y aguas',
        icono: 'bi-droplet-half',
      },
      {
        ruta: '/juridico',
        texto: 'Gestión jurídica',
        icono: 'bi-briefcase',
        roles: ['ADMINISTRADOR', 'ASESOR_JURIDICO'],
      },
      {
        ruta: '/contratos',
        texto: 'Contratos de proveedores',
        icono: 'bi-file-earmark-text',
        roles: ['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR', 'ASESOR_JURIDICO'],
      },
      {
        ruta: '/gastos',
        texto: 'Gastos y presupuestos',
        icono: 'bi-wallet2',
        roles: ['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR', 'ASESOR_JURIDICO'],
      },
      {
        ruta: '/mantenimiento',
        texto: 'Mantenimiento',
        icono: 'bi-wrench-adjustable',
        roles: ['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR', 'ASESOR_JURIDICO', 'OPERACIONES', 'CONSEJO'],
      },
      { ruta: '/reservas', texto: 'Reservas', icono: 'bi-calendar2-event', roles: ['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR', 'ASESOR_JURIDICO', 'OPERACIONES', 'CONSEJO'] },
      { ruta: '/reglamento', texto: 'Reglamento', icono: 'bi-journal-text', roles: ['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR', 'ASESOR_JURIDICO', 'OPERACIONES', 'CONSEJO'] },
      { ruta: '/informes', texto: 'Informes', icono: 'bi-file-earmark-bar-graph', roles: ['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR', 'ASESOR_JURIDICO', 'OPERACIONES', 'CONSEJO'] },
      {
        ruta: '/tareas',
        texto: 'Tareas y alertas',
        icono: 'bi-check2-square',
        roles: ['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR', 'ASESOR_JURIDICO', 'OPERACIONES', 'CONSEJO'],
      },
      {
        ruta: '/pqrs',
        texto: 'PQRS',
        icono: 'bi-chat-left-text',
        roles: ['ADMINISTRADOR', 'ASISTENTE'],
      },
      {
        ruta: '/documentos',
        texto: 'Gestión documental',
        icono: 'bi-folder2-open',
        roles: ['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR', 'ASESOR_JURIDICO', 'OPERACIONES', 'CONSEJO'],
      },
    ],
  },
  {
    titulo: 'Configuración',
    items: [
      {
        ruta: '/auditoria',
        texto: 'Auditoría',
        icono: 'bi-shield-check',
        roles: ['ADMINISTRADOR'],
      },
      {
        ruta: '/personas',
        texto: 'Personas y permisos',
        icono: 'bi-people',
        roles: ['ADMINISTRADOR'],
      },
    ],
  },
  {
    titulo: 'Administración ZULU',
    items: [
      { ruta: '/admin/usuarios', texto: 'Usuarios', icono: 'bi-person-gear', soloSuperadmin: true },
      {
        ruta: '/admin/parametros',
        texto: 'Parámetros generales',
        icono: 'bi-sliders',
        soloSuperadmin: true,
      },
      {
        ruta: '/admin/grupos',
        texto: 'Condominios',
        icono: 'bi-diagram-3',
        soloSuperadmin: true,
      },
      {
        ruta: '/admin/condominios',
        texto: 'Copropiedades',
        icono: 'bi-buildings',
        soloSuperadmin: true,
      },
    ],
  },
];

export function menuPara(rol: Rol | undefined, esSuperadmin = false): SeccionMenu[] {
  const visible = (i: ItemMenu) =>
    i.soloSuperadmin ? esSuperadmin : !i.roles || (rol !== undefined && i.roles.includes(rol));
  return MENU.map((s) => ({ ...s, items: s.items.filter(visible) })).filter(
    (s) => s.items.length > 0,
  );
}
