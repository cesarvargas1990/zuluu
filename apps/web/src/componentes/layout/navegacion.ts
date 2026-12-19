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

const PERSONAL: Rol[] = ['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR', 'ASESOR_JURIDICO', 'OPERACIONES', 'CONSEJO'];

/** Menú lateral. Los módulos M01–M10 se agregan aquí a medida que se construyan. */
export const MENU: SeccionMenu[] = [
  {
    titulo: 'General',
    items: [
      { ruta: '/', texto: 'Inicio', icono: 'bi-speedometer2' },
      { ruta: '/panel-copropiedades', texto: 'Panel de copropiedades', icono: 'bi-grid-1x2', roles: PERSONAL },
      { ruta: '/copropiedad', texto: 'Perfil de la copropiedad', icono: 'bi-building-gear', roles: PERSONAL },
    ],
  },
  {
    titulo: 'Mi portal',
    items: [
      { ruta: '/portal', texto: 'Inicio', icono: 'bi-house-heart', roles: ['PROPIETARIO'] },
      { ruta: '/portal/cuenta', texto: 'Estado de cuenta', icono: 'bi-wallet2', roles: ['PROPIETARIO'] },
      { ruta: '/portal/pagar', texto: 'Pagar en línea', icono: 'bi-credit-card', roles: ['PROPIETARIO'] },
      { ruta: '/portal/pqrs', texto: 'Mis solicitudes', icono: 'bi-chat-left-text', roles: ['PROPIETARIO'] },
      { ruta: '/portal/reservas', texto: 'Reservas', icono: 'bi-calendar-check', roles: ['PROPIETARIO'] },
      { ruta: '/portal/visitantes', texto: 'Visitantes', icono: 'bi-person-badge', roles: ['PROPIETARIO'] },
      { ruta: '/portal/comunicados', texto: 'Comunicados', icono: 'bi-megaphone', roles: ['PROPIETARIO'] },
    ],
  },
  {
    titulo: 'Gestión de la copropiedad',
    items: [
      {
        ruta: '/portal-admin',
        texto: 'Portal de propietarios',
        icono: 'bi-door-open',
        roles: ['ADMINISTRADOR', 'ASISTENTE'],
      },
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
      { ruta: '/generacion', texto: 'Generación de documentos', icono: 'bi-file-earmark-text', roles: ['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR', 'ASESOR_JURIDICO'] },
      { ruta: '/tesoreria', texto: 'Tesorería', icono: 'bi-bank', roles: ['ADMINISTRADOR', 'CONTADOR'] },
      { ruta: '/reservas', texto: 'Reservas', icono: 'bi-calendar2-event', roles: ['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR', 'ASESOR_JURIDICO', 'OPERACIONES', 'CONSEJO'] },
      { ruta: '/reuniones', texto: 'Reuniones y actas', icono: 'bi-mic', roles: ['ADMINISTRADOR', 'ASISTENTE'] },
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
      {
        ruta: '/datos-personales',
        texto: 'Datos personales',
        icono: 'bi-shield-lock',
        roles: ['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR'],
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
        ruta: '/admin/respaldos',
        texto: 'Respaldos',
        icono: 'bi-hdd-stack',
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
  // El propietario del portal solo ve lo que lista su rol de forma explícita; el resto es del personal.
  const visible = (i: ItemMenu) =>
    i.soloSuperadmin
      ? esSuperadmin
      : i.roles
        ? rol !== undefined && i.roles.includes(rol)
        : rol !== 'PROPIETARIO';
  return MENU.map((s) => ({ ...s, items: s.items.filter(visible) })).filter(
    (s) => s.items.length > 0,
  );
}
