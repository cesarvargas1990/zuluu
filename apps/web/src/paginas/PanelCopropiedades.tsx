import { useQuery } from '@tanstack/react-query';
import Card from 'react-bootstrap/Card';
import Col from 'react-bootstrap/Col';
import Row from 'react-bootstrap/Row';
import Table from 'react-bootstrap/Table';
import { Link, useNavigate } from 'react-router';
import { multicondominioApi, type Indicadores } from '@/api/multicondominio';
import { EstadoVacio } from '@/componentes/dashboard/EstadoVacio';
import { KpiCard } from '@/componentes/dashboard/KpiCard';
import { PageHeader } from '@/componentes/dashboard/PageHeader';
import { Alerta, Boton, Etiqueta } from '@/componentes/ui';
import { useTitulo } from '@/componentes/useTitulo';
import { NOMBRE_ROL } from '@/permisos/etiquetas';
import { useSesion } from '@/sesion/useSesion';

const COLUMNAS: ReadonlyArray<{ clave: keyof Indicadores; titulo: string; icono: string; ruta: string; modulo: string }> = [
  { clave: 'unidades', titulo: 'Unidades privadas', icono: 'bi-houses', ruta: '/propietarios', modulo: 'Propietarios y unidades' },
  { clave: 'pqrsAbiertas', titulo: 'PQRS abiertas', icono: 'bi-chat-left-text', ruta: '/pqrs', modulo: 'PQRS' },
  { clave: 'tareasVencidas', titulo: 'Tareas vencidas', icono: 'bi-alarm', ruta: '/tareas', modulo: 'Tareas y alertas' },
  { clave: 'ordenesAbiertas', titulo: 'Órdenes de mantenimiento abiertas', icono: 'bi-tools', ruta: '/mantenimiento', modulo: 'Mantenimiento' },
];

/** Un indicador que el usuario no puede ver no se muestra como cero. */
const celda = (v: number | null | undefined) => (v === null || v === undefined ? '—' : v);

export function PanelCopropiedades() {
  useTitulo('Panel de copropiedades');
  const { condominioActivo, elegirCondominio } = useSesion();
  const navegar = useNavigate();
  const consulta = useQuery({ queryKey: ['multicondominio', 'panel'], queryFn: multicondominioApi.panel });

  /** Copropiedad que abre la tarjeta: la actual si tiene datos; si no, la primera que los tenga. */
  const destino = (clave: keyof Indicadores) => {
    const conAcceso = (consulta.data?.copropiedades ?? []).filter(
      (f) => f.estado === 'ACTIVO' && typeof f.indicadores?.[clave] === 'number',
    );
    const conDatos = conAcceso.filter((f) => f.indicadores![clave]! > 0);
    const candidatas = conDatos.length ? conDatos : conAcceso;
    const fila =
      candidatas.find((f) => f.condominioId === condominioActivo?.condominioId) ?? candidatas[0];
    return fila && { fila, varias: conAcceso.length > 1 };
  };

  return (
    <>
      <PageHeader
        titulo="Panel de copropiedades"
        descripcion="Indicadores de las copropiedades a las que tiene acceso. Cada cifra respeta sus permisos en esa copropiedad; «—» significa que no tiene acceso a ese dato."
      />
      {consulta.isPending ? (
        <p role="status" className="text-body-secondary">
          Cargando panel…
        </p>
      ) : consulta.isError ? (
        <Alerta tono="error">No se pudo cargar el panel de copropiedades.</Alerta>
      ) : consulta.data.copropiedades.length === 0 ? (
        <Card>
          <EstadoVacio icono="bi-buildings" titulo="Sin copropiedades">
            No tiene copropiedades asignadas.
          </EstadoVacio>
        </Card>
      ) : (
        <>
          <Row className="g-3 mb-4">
            {COLUMNAS.map((c) => {
              const d = destino(c.clave);
              return (
                <Col key={c.clave} sm={6} xl={3}>
                  <KpiCard
                    etiqueta={`${c.titulo} (total)`}
                    valor={celda(consulta.data.consolidado[c.clave])}
                    icono={c.icono}
                    detalle="Suma de las copropiedades activas que puede consultar"
                    enlace={
                      d && {
                        a: c.ruta,
                        texto: `Ir a ${c.modulo}${d.varias ? ` de ${d.fila.razonSocial}` : ''}`,
                        alPulsar: () => elegirCondominio(d.fila.condominioId),
                      }
                    }
                  />
                </Col>
              );
            })}
          </Row>
          <Card>
            <Table responsive hover className="align-middle mb-0">
              <caption className="visually-hidden">Indicadores por copropiedad</caption>
              <thead className="table-light">
                <tr>
                  <th scope="col" className="ps-4">
                    Copropiedad
                  </th>
                  <th scope="col">Estado</th>
                  {COLUMNAS.map((c) => (
                    <th key={c.clave} scope="col" className="text-end">
                      {c.titulo}
                    </th>
                  ))}
                  <th scope="col" className="pe-4 text-end">
                    <span className="visually-hidden">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {consulta.data.copropiedades.map((f) => (
                  <tr key={f.condominioId}>
                    <td className="ps-4">
                      <span className="d-flex align-items-center gap-2">
                        {f.logoData && <img src={f.logoData} alt="" style={{ maxHeight: 28, maxWidth: 60 }} />}
                        <span>
                          <span className="d-block fw-semibold">{f.razonSocial}</span>
                          <span className="d-block small text-body-secondary">
                            {[f.grupoNombre, f.roles.map((r) => NOMBRE_ROL[r as keyof typeof NOMBRE_ROL] ?? r).join(' · ')]
                              .filter(Boolean)
                              .join(' — ')}
                          </span>
                        </span>
                      </span>
                    </td>
                    <td>
                      <Etiqueta tono={f.estado === 'ACTIVO' ? 'ok' : 'aviso'}>
                        {f.estado === 'ACTIVO' ? 'Activa' : 'Inactiva'}
                      </Etiqueta>
                    </td>
                    {COLUMNAS.map((c) => (
                      <td key={c.clave} className="text-end tabular">
                        {f.estado === 'ACTIVO' && typeof f.indicadores?.[c.clave] === 'number' ? (
                          <Link
                            to={c.ruta}
                            aria-label={`${c.titulo} de ${f.razonSocial}: ${f.indicadores[c.clave]}`}
                            onClick={() => elegirCondominio(f.condominioId)}
                          >
                            {f.indicadores[c.clave]}
                          </Link>
                        ) : (
                          celda(f.indicadores?.[c.clave])
                        )}
                      </td>
                    ))}
                    <td className="pe-4 text-end">
                      {f.estado === 'ACTIVO' && (
                        <Boton
                          variante="secundario"
                          onClick={() => {
                            elegirCondominio(f.condominioId);
                            void navegar('/');
                          }}
                        >
                          Trabajar aquí
                        </Boton>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
        </>
      )}
    </>
  );
}
