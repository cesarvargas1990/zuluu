import type { Rol } from '@zulu/shared';
import type { RouteObject } from 'react-router';
import { InicioPorRol } from '@/paginas/InicioPorRol';
import { AppShell } from '@/componentes/layout/AppShell';
import { AdminCondominios } from '@/paginas/admin/AdminCondominios';
import { AdminGrupos } from '@/paginas/admin/AdminGrupos';
import { AdminParametros } from '@/paginas/admin/AdminParametros';
import { AdminUsuarios } from '@/paginas/admin/AdminUsuarios';
import { ElegirCondominio } from '@/paginas/ElegirCondominio';
import { Ingresar } from '@/paginas/Ingresar';
import { Mfa } from '@/paginas/Mfa';
import { MfaConfigurar } from '@/paginas/MfaConfigurar';
import { NoEncontrado } from '@/paginas/NoEncontrado';
import { Olvide } from '@/paginas/Olvide';
import { Personas } from '@/paginas/Personas';
import { Propietarios } from '@/paginas/Propietarios';
import { Recaudos } from '@/paginas/Recaudos';
import { Cartera } from '@/paginas/Cartera';
import { CuentasCobro } from '@/paginas/CuentasCobro';
import { Ambiental } from '@/paginas/Ambiental';
import { Documentos } from '@/paginas/Documentos';
import { Juridico } from '@/paginas/Juridico';
import { JuridicoExpediente } from '@/paginas/JuridicoExpediente';
import { ContratoDetalle } from '@/paginas/ContratoDetalle';
import { Contratos } from '@/paginas/Contratos';
import { GastoSolicitud } from '@/paginas/GastoSolicitud';
import { Gastos } from '@/paginas/Gastos';
import { TareaDetalle } from '@/paginas/TareaDetalle';
import { Tareas } from '@/paginas/Tareas';
import { Mantenimiento } from '@/paginas/Mantenimiento';
import { MantenimientoOrden } from '@/paginas/MantenimientoOrden';
import { Informes } from '@/paginas/Informes';
import { Auditoria } from '@/paginas/Auditoria';
import { PortalAdmin } from '@/paginas/PortalAdmin';
import { PortalCuenta } from '@/paginas/portal/PortalCuenta';
import { PortalPagar } from '@/paginas/portal/PortalPagar';
import { PortalInicio } from '@/paginas/portal/PortalInicio';
import { PortalComunicados, PortalReservas, PortalVisitantes } from '@/paginas/portal/PortalConvivencia';
import { PortalPqrs, PortalPqrsDetalle } from '@/paginas/portal/PortalPqrs';
import { PanelCopropiedades } from '@/paginas/PanelCopropiedades';
import { PerfilCopropiedadPagina } from '@/paginas/PerfilCopropiedad';
import { InformeDetalle } from '@/paginas/InformeDetalle';
import { Pqrs } from '@/paginas/Pqrs';
import { PqrsCaso } from '@/paginas/PqrsCaso';
import { Restablecer } from '@/paginas/Restablecer';
import { DatosPersonales } from '@/paginas/DatosPersonales';
import { AdminRespaldos } from '@/paginas/admin/AdminRespaldos';
import { Reservas } from '@/paginas/Reservas';
import { Reuniones } from '@/paginas/Reuniones';
import { ReunionDetalle } from '@/paginas/ReunionDetalle';
import { ReunionesConfiguracion } from '@/paginas/ReunionesConfiguracion';
import { Generacion } from '@/paginas/Generacion';
import { GeneracionDocumento } from '@/paginas/GeneracionDocumento';
import { GeneracionPlantilla } from '@/paginas/GeneracionPlantilla';
import { Tesoreria } from '@/paginas/Tesoreria';
import { ReservaDetalle } from '@/paginas/ReservaDetalle';
import { Reglamento } from '@/paginas/Reglamento';
import { ReglamentoCaso } from '@/paginas/ReglamentoCaso';
import {
  RequiereAnonimo,
  RequiereMfaPendiente,
  RequiereRol,
  RequiereSesion,
} from '@/sesion/rutas-protegidas';

/** Roles del personal de la copropiedad (todos menos el propietario del portal). */
const PERSONAL: Rol[] = ['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR', 'ASESOR_JURIDICO', 'OPERACIONES', 'CONSEJO'];

export const rutas: RouteObject[] = [
  {
    element: <RequiereAnonimo />,
    children: [
      { path: '/ingresar', element: <Ingresar /> },
      { path: '/olvide', element: <Olvide /> },
    ],
  },
  { path: '/restablecer', element: <Restablecer /> },
  {
    element: <RequiereMfaPendiente />,
    children: [
      { path: '/mfa', element: <Mfa /> },
      { path: '/mfa/configurar', element: <MfaConfigurar /> },
    ],
  },
  {
    element: <RequiereSesion />,
    children: [
      { path: '/elegir-condominio', element: <ElegirCondominio /> },
      {
        element: <AppShell />,
        children: [
          { path: '/', element: <InicioPorRol /> },
          {
            path: '/propietarios',
            element: (
              <RequiereRol roles={['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR']}>
                <Propietarios />
              </RequiereRol>
            ),
          },
          {
            path: '/recaudos',
            element: (
              <RequiereRol roles={['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR']}>
                <Recaudos />
              </RequiereRol>
            ),
          },
          {
            path: '/cartera',
            element: (
              <RequiereRol roles={['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR']}>
                <Cartera />
              </RequiereRol>
            ),
          },
          {
            path: '/cuentas-cobro',
            element: (
              <RequiereRol roles={['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR']}>
                <CuentasCobro />
              </RequiereRol>
            ),
          },
          {
            path: '/ambiental',
            element: (
              <RequiereRol roles={['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR', 'ASESOR_JURIDICO', 'OPERACIONES', 'CONSEJO']}>
                <Ambiental />
              </RequiereRol>
            ),
          },
          {
            path: '/documentos',
            element: (
              <RequiereRol roles={['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR', 'ASESOR_JURIDICO', 'OPERACIONES', 'CONSEJO']}>
                <Documentos />
              </RequiereRol>
            ),
          },
          {
            path: '/datos-personales',
            element: (
              <RequiereRol roles={['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR']}>
                <DatosPersonales />
              </RequiereRol>
            ),
          },
          {
            path: '/admin/respaldos',
            element: (
              <RequiereRol roles={[]} superadmin>
                <AdminRespaldos />
              </RequiereRol>
            ),
          },
          {
            path: '/juridico',
            element: (
              <RequiereRol roles={['ADMINISTRADOR', 'ASESOR_JURIDICO']}>
                <Juridico />
              </RequiereRol>
            ),
          },
          {
            path: '/juridico/:expedienteId',
            element: (
              <RequiereRol roles={['ADMINISTRADOR', 'ASESOR_JURIDICO']}>
                <JuridicoExpediente />
              </RequiereRol>
            ),
          },
          {
            path: '/pqrs',
            element: (
              <RequiereRol roles={['ADMINISTRADOR', 'ASISTENTE']}>
                <Pqrs />
              </RequiereRol>
            ),
          },
          {
            path: '/pqrs/:casoId',
            element: (
              <RequiereRol roles={['ADMINISTRADOR', 'ASISTENTE']}>
                <PqrsCaso />
              </RequiereRol>
            ),
          },
          {
            path: '/contratos',
            element: (
              <RequiereRol roles={['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR', 'ASESOR_JURIDICO']}>
                <Contratos />
              </RequiereRol>
            ),
          },
          {
            path: '/contratos/:contratoId',
            element: (
              <RequiereRol roles={['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR', 'ASESOR_JURIDICO']}>
                <ContratoDetalle />
              </RequiereRol>
            ),
          },
          {
            path: '/gastos',
            element: (
              <RequiereRol roles={['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR', 'ASESOR_JURIDICO']}>
                <Gastos />
              </RequiereRol>
            ),
          },
          {
            path: '/gastos/solicitudes/:solicitudId',
            element: (
              <RequiereRol roles={['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR', 'ASESOR_JURIDICO']}>
                <GastoSolicitud />
              </RequiereRol>
            ),
          },
          {
            path: '/mantenimiento',
            element: (
              <RequiereRol roles={['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR', 'ASESOR_JURIDICO', 'OPERACIONES', 'CONSEJO']}>
                <Mantenimiento />
              </RequiereRol>
            ),
          },
          {
            path: '/mantenimiento/ordenes/:ordenId',
            element: (
              <RequiereRol roles={['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR', 'ASESOR_JURIDICO', 'OPERACIONES', 'CONSEJO']}>
                <MantenimientoOrden />
              </RequiereRol>
            ),
          },
          { path: '/generacion', element: <RequiereRol roles={['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR', 'ASESOR_JURIDICO']}><Generacion /></RequiereRol> },
          { path: '/generacion/documentos/:id', element: <RequiereRol roles={['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR', 'ASESOR_JURIDICO']}><GeneracionDocumento /></RequiereRol> },
          { path: '/generacion/plantillas/:id', element: <RequiereRol roles={['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR', 'ASESOR_JURIDICO']}><GeneracionPlantilla /></RequiereRol> },
          { path: '/tesoreria', element: <RequiereRol roles={['ADMINISTRADOR', 'CONTADOR']}><Tesoreria /></RequiereRol> },
          { path: '/reuniones', element: <RequiereRol roles={['ADMINISTRADOR','ASISTENTE']}><Reuniones /></RequiereRol> },
          { path: '/reuniones/configuracion', element: <RequiereRol roles={['ADMINISTRADOR']}><ReunionesConfiguracion /></RequiereRol> },
          { path: '/reuniones/:reunionId', element: <RequiereRol roles={['ADMINISTRADOR','ASISTENTE']}><ReunionDetalle /></RequiereRol> },
          { path: '/reservas', element: <RequiereRol roles={['ADMINISTRADOR','ASISTENTE','CONTADOR','ASESOR_JURIDICO','OPERACIONES','CONSEJO']}><Reservas /></RequiereRol> },
          { path: '/reservas/:reservaId', element: <RequiereRol roles={['ADMINISTRADOR','ASISTENTE','CONTADOR','ASESOR_JURIDICO','OPERACIONES','CONSEJO']}><ReservaDetalle /></RequiereRol> },
          { path: '/reglamento', element: <RequiereRol roles={['ADMINISTRADOR','ASISTENTE','CONTADOR','ASESOR_JURIDICO','OPERACIONES','CONSEJO']}><Reglamento /></RequiereRol> },
          { path: '/reglamento/casos/:casoId', element: <RequiereRol roles={['ADMINISTRADOR','ASISTENTE','CONTADOR','ASESOR_JURIDICO','OPERACIONES','CONSEJO']}><ReglamentoCaso /></RequiereRol> },
          { path: '/portal', element: <RequiereRol roles={['PROPIETARIO']}><PortalInicio /></RequiereRol> },
          { path: '/portal/cuenta', element: <RequiereRol roles={['PROPIETARIO']}><PortalCuenta /></RequiereRol> },
          { path: '/portal/pagar', element: <RequiereRol roles={['PROPIETARIO']}><PortalPagar /></RequiereRol> },
          { path: '/portal/pqrs', element: <RequiereRol roles={['PROPIETARIO']}><PortalPqrs /></RequiereRol> },
          { path: '/portal/pqrs/:casoId', element: <RequiereRol roles={['PROPIETARIO']}><PortalPqrsDetalle /></RequiereRol> },
          { path: '/portal/reservas', element: <RequiereRol roles={['PROPIETARIO']}><PortalReservas /></RequiereRol> },
          { path: '/portal/visitantes', element: <RequiereRol roles={['PROPIETARIO']}><PortalVisitantes /></RequiereRol> },
          { path: '/portal/comunicados', element: <RequiereRol roles={['PROPIETARIO']}><PortalComunicados /></RequiereRol> },
          { path: '/portal-admin', element: <RequiereRol roles={['ADMINISTRADOR', 'ASISTENTE']}><PortalAdmin /></RequiereRol> },
          { path: '/copropiedad', element: <RequiereRol roles={PERSONAL}><PerfilCopropiedadPagina /></RequiereRol> },
          { path: '/panel-copropiedades', element: <RequiereRol roles={PERSONAL}><PanelCopropiedades /></RequiereRol> },
          {
            path: '/auditoria',
            element: <RequiereRol roles={['ADMINISTRADOR']}><Auditoria /></RequiereRol>,
          },
          {
            path: '/informes',
            element: <RequiereRol roles={['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR', 'ASESOR_JURIDICO', 'OPERACIONES', 'CONSEJO']}><Informes /></RequiereRol>,
          },
          {
            path: '/informes/:informeId',
            element: <RequiereRol roles={['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR', 'ASESOR_JURIDICO', 'OPERACIONES', 'CONSEJO']}><InformeDetalle /></RequiereRol>,
          },
          {
            path: '/tareas',
            element: (
              <RequiereRol roles={['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR', 'ASESOR_JURIDICO', 'OPERACIONES', 'CONSEJO']}>
                <Tareas />
              </RequiereRol>
            ),
          },
          {
            path: '/tareas/:tareaId',
            element: (
              <RequiereRol roles={['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR', 'ASESOR_JURIDICO', 'OPERACIONES', 'CONSEJO']}>
                <TareaDetalle />
              </RequiereRol>
            ),
          },
          {
            path: '/personas',
            element: (
              <RequiereRol roles={['ADMINISTRADOR']}>
                <Personas />
              </RequiereRol>
            ),
          },
          {
            path: '/admin/usuarios',
            element: (
              <RequiereRol roles={[]} superadmin>
                <AdminUsuarios />
              </RequiereRol>
            ),
          },
          {
            path: '/admin/parametros',
            element: (
              <RequiereRol roles={[]} superadmin>
                <AdminParametros />
              </RequiereRol>
            ),
          },
          {
            path: '/admin/grupos',
            element: (
              <RequiereRol roles={[]} superadmin>
                <AdminGrupos />
              </RequiereRol>
            ),
          },
          {
            path: '/admin/condominios',
            element: (
              <RequiereRol roles={[]} superadmin>
                <AdminCondominios />
              </RequiereRol>
            ),
          },
        ],
      },
    ],
  },
  { path: '*', element: <NoEncontrado /> },
];
