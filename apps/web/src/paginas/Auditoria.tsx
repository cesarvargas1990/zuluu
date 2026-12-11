import { permisosPorDefecto } from '@zulu/shared';
import Tab from 'react-bootstrap/Tab';
import Tabs from 'react-bootstrap/Tabs';
import { EstadoVacio } from '@/componentes/dashboard/EstadoVacio';
import { PageHeader } from '@/componentes/dashboard/PageHeader';
import { useTitulo } from '@/componentes/useTitulo';
import { useSesion } from '@/sesion/useSesion';
import { Alertas } from './auditoria/Alertas';
import { Eventos } from './auditoria/Eventos';
import { Integridad } from './auditoria/Integridad';
import { Resumen } from './auditoria/Resumen';

/** REQ-023 · Consulta de auditoría, alertas, integridad y conservación (área de permisos 01). */
export function Auditoria() {
  useTitulo('Auditoría');
  const { condominioActivo } = useSesion();
  const perms = condominioActivo ? permisosPorDefecto(condominioActivo.rol, '01') : [];

  return (
    <main className="container-fluid px-3 px-xl-4 py-4">
      <PageHeader
        titulo="Auditoría"
        descripcion="Consulte qué se hizo, quién lo hizo y cuándo. Los registros no se pueden modificar ni borrar."
      />
      {!perms.includes('leer') ? (
        <EstadoVacio icono="bi-lock" titulo="Sin acceso a la auditoría">
          Su rol no tiene permiso para consultar la auditoría de esta copropiedad.
        </EstadoVacio>
      ) : (
        <Tabs defaultActiveKey="resumen" mountOnEnter className="mb-3">
          <Tab eventKey="resumen" title="Resumen">
            <Resumen />
          </Tab>
          <Tab eventKey="eventos" title="Eventos">
            <Eventos puedeExportar={perms.includes('exportar')} />
          </Tab>
          <Tab eventKey="alertas" title="Alertas">
            <Alertas puedeAtender={perms.includes('aprobar')} />
          </Tab>
          <Tab eventKey="integridad" title="Integridad y conservación">
            <Integridad puedeAdministrar={perms.includes('aprobar')} />
          </Tab>
        </Tabs>
      )}
    </main>
  );
}
