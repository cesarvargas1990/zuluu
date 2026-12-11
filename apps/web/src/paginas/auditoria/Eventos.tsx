import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import {
  CRITICIDADES,
  ETIQUETA_CRITICIDAD,
  ETIQUETA_MODULO_AUDITORIA,
  ETIQUETA_OPERACION_AUDITORIA,
  MODULOS_AUDITORIA,
  TIPOS_OPERACION_AUDITORIA,
  type EventoAuditoriaDto,
  type FiltrosEventosAuditoria,
} from '@zulu/shared';
import { Fragment, useState } from 'react';
import Alert from 'react-bootstrap/Alert';
import Col from 'react-bootstrap/Col';
import Form from 'react-bootstrap/Form';
import Modal from 'react-bootstrap/Modal';
import Table from 'react-bootstrap/Table';
import { auditoriaApi, diferenciasAuditoria } from '@/api/auditoria';
import { membresiasApi } from '@/api/membresias';
import { Combo } from '@/componentes/Combo';
import { EstadoVacio } from '@/componentes/dashboard/EstadoVacio';
import { Boton, Campo } from '@/componentes/ui';
import { useSesion } from '@/sesion/useSesion';
import {
  diaEnBogota,
  formatearFechaHora,
  formatearValor,
  guardarArchivo,
  textoError,
} from '../auditoriaFormato';
import { CriticidadBadge, ErrorConReintento, Esqueleto } from '../auditoriaUi';

const LIMITE = 25;

function Diferencias({ evento }: { evento: EventoAuditoriaDto }) {
  const difs = diferenciasAuditoria(evento.antes, evento.despues);
  if (difs.length === 0)
    return <p className="text-body-secondary mb-0">Este evento no registró valores anteriores ni posteriores.</p>;
  return (
    <Table size="sm" responsive className="mb-0 align-middle">
      <caption className="visually-hidden">Campos que cambiaron</caption>
      <thead>
        <tr>
          <th scope="col">Campo</th>
          <th scope="col">Antes</th>
          <th scope="col">Después</th>
          <th scope="col">Cambio</th>
        </tr>
      </thead>
      <tbody>
        {difs.map((d) => (
          <tr key={d.campo}>
            <th scope="row" className="fw-normal">
              {d.campo}
            </th>
            <td className="text-break">{formatearValor(d.antes)}</td>
            <td className="text-break">{formatearValor(d.despues)}</td>
            <td>{{ agregado: 'Agregado', quitado: 'Quitado', modificado: 'Modificado' }[d.cambio]}</td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

function DetalleEvento({ evento, alVerHistorial }: { evento: EventoAuditoriaDto; alVerHistorial: () => void }) {
  return (
    <section aria-label="Detalle del evento" className="p-2">
      <dl className="row small mb-3">
        <dt className="col-sm-3">Acción</dt>
        <dd className="col-sm-9 text-break">{evento.accion}</dd>
        <dt className="col-sm-3">Registro afectado</dt>
        <dd className="col-sm-9 text-break">
          {evento.objetoTipo}
          {evento.objetoId ? ` · ${evento.objetoId}` : ''}
        </dd>
        <dt className="col-sm-3">Dirección IP</dt>
        <dd className="col-sm-9">{evento.ip ?? 'No registrada'}</dd>
        <dt className="col-sm-3">Huella (hash)</dt>
        <dd className="col-sm-9 text-break">
          <code>{evento.hash}</code>
        </dd>
      </dl>
      <h3 className="h6">Valores anteriores y posteriores</h3>
      <Diferencias evento={evento} />
      {evento.objetoId && (
        <Boton variante="secundario" className="mt-3" onClick={alVerHistorial}>
          <i className="bi bi-clock-history" aria-hidden="true" /> Ver historial del registro
        </Boton>
      )}
    </section>
  );
}

function HistorialRegistro({ evento, alCerrar }: { evento: EventoAuditoriaDto; alCerrar: () => void }) {
  const { condominioActivo } = useSesion();
  const consulta = useQuery({
    queryKey: ['auditoria', condominioActivo?.condominioId, 'historial', evento.objetoTipo, evento.objetoId],
    queryFn: () => auditoriaApi.historial(evento.objetoTipo, evento.objetoId!),
  });
  return (
    <Modal
      show
      onHide={alCerrar}
      size="lg"
      scrollable
      aria-labelledby="historial-titulo"
      animation={import.meta.env.MODE !== 'test'}
    >
      <Modal.Header closeButton closeLabel="Cerrar">
        <Modal.Title as="h2" id="historial-titulo" className="h5">
          Historial del registro · {evento.objetoTipo}
        </Modal.Title>
      </Modal.Header>
      <Modal.Body>
        {consulta.isPending && <Esqueleto filas={3} />}
        {consulta.isError && (
          <ErrorConReintento error={consulta.error} alReintentar={() => void consulta.refetch()} />
        )}
        {consulta.data?.length === 0 && (
          <EstadoVacio icono="bi-clock-history" titulo="Sin historial">
            No hay modificaciones registradas para este registro.
          </EstadoVacio>
        )}
        <ol className="list-unstyled mb-0">
          {consulta.data?.map((h) => (
            <li key={h.id} className="border-start border-3 ps-3 pb-3">
              <div className="d-flex flex-wrap align-items-center gap-2">
                <strong>{formatearFechaHora(h.fecha)}</strong>
                <CriticidadBadge criticidad={h.criticidad} />
                <span className="text-body-secondary small">{h.actor?.nombre ?? 'Sistema'}</span>
              </div>
              <p className="mb-2">{h.resumen}</p>
              <Diferencias evento={h} />
            </li>
          ))}
        </ol>
      </Modal.Body>
    </Modal>
  );
}

export function Eventos({ puedeExportar }: { puedeExportar: boolean }) {
  const { condominioActivo } = useSesion();
  const [borrador, setBorrador] = useState<FiltrosEventosAuditoria>({});
  const [aplicados, setAplicados] = useState<FiltrosEventosAuditoria>({});
  const [abierto, setAbierto] = useState<string | null>(null);
  const [historialDe, setHistorialDe] = useState<EventoAuditoriaDto | null>(null);
  const [aviso, setAviso] = useState('');
  const [errorExportar, setErrorExportar] = useState('');
  const idBase = condominioActivo?.condominioId;

  const miembros = useQuery({
    queryKey: ['auditoria', idBase, 'miembros'],
    queryFn: membresiasApi.listar,
    retry: false,
  });
  const usuarios = (miembros.data ?? []).filter((m) => m.usuario.activo);

  const lista = useInfiniteQuery({
    queryKey: ['auditoria', idBase, 'eventos', aplicados],
    queryFn: ({ pageParam }) =>
      auditoriaApi.eventos({ ...aplicados, limite: LIMITE, ...(pageParam ? { cursor: pageParam } : {}) }),
    initialPageParam: '' as string,
    getNextPageParam: (u) => u.siguienteCursor ?? undefined,
  });
  const items = lista.data?.pages.flatMap((p) => p.items) ?? [];
  const total = lista.data?.pages[0]?.total ?? 0;

  const exportar = useMutation({
    mutationFn: async (formato: 'xlsx' | 'pdf') => {
      const blob = await auditoriaApi.exportar(formato, aplicados);
      guardarArchivo(blob, `auditoria-${diaEnBogota()}.${formato}`);
      return formato;
    },
    onSuccess: (formato) => {
      setErrorExportar('');
      setAviso(`Informe ${formato === 'xlsx' ? 'Excel' : 'PDF'} generado. La exportación quedó en la bitácora.`);
    },
    onError: (e) => {
      setAviso('');
      setErrorExportar(textoError(e));
    },
  });

  const poner = <K extends keyof FiltrosEventosAuditoria>(k: K, v: string) =>
    setBorrador((b) => ({ ...b, [k]: v || undefined }));
  const rangoInvalido = !!borrador.desde && !!borrador.hasta && borrador.desde > borrador.hasta;

  return (
    <div>
      <Form
        role="search"
        aria-label="Filtrar eventos"
        className="row g-2 mb-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (rangoInvalido) return;
          setAbierto(null);
          setAplicados({ ...borrador });
        }}
      >
        <Col xs={12} md={6} xl={3}>
          <Form.Label htmlFor="aud-usuario">Usuario</Form.Label>
          <Combo id="aud-usuario" value={borrador.usuarioId ?? ''} onChange={(e) => poner('usuarioId', e.target.value)}>
            <option value="">Todos los usuarios</option>
            {usuarios.map((m) => (
              <option key={m.usuario.id} value={m.usuario.id}>
                {m.usuario.nombre}
              </option>
            ))}
          </Combo>
        </Col>
        <Col xs={12} md={6} xl={3}>
          <Form.Label htmlFor="aud-modulo">Módulo</Form.Label>
          <Combo id="aud-modulo" value={borrador.modulo ?? ''} onChange={(e) => poner('modulo', e.target.value)}>
            <option value="">Todos los módulos</option>
            {MODULOS_AUDITORIA.map((m) => (
              <option key={m} value={m}>
                {ETIQUETA_MODULO_AUDITORIA[m]}
              </option>
            ))}
          </Combo>
        </Col>
        <Col xs={12} md={6} xl={3}>
          <Form.Label htmlFor="aud-operacion">Tipo de operación</Form.Label>
          <Combo
            id="aud-operacion"
            value={borrador.tipoOperacion ?? ''}
            onChange={(e) => poner('tipoOperacion', e.target.value)}
          >
            <option value="">Todas las operaciones</option>
            {TIPOS_OPERACION_AUDITORIA.map((t) => (
              <option key={t} value={t}>
                {ETIQUETA_OPERACION_AUDITORIA[t]}
              </option>
            ))}
          </Combo>
        </Col>
        <Col xs={12} md={6} xl={3}>
          <Form.Label htmlFor="aud-criticidad">Criticidad</Form.Label>
          <Combo
            id="aud-criticidad"
            value={borrador.criticidad ?? ''}
            onChange={(e) => poner('criticidad', e.target.value)}
          >
            <option value="">Todas las criticidades</option>
            {CRITICIDADES.map((c) => (
              <option key={c} value={c}>
                {ETIQUETA_CRITICIDAD[c]}
              </option>
            ))}
          </Combo>
        </Col>
        <Col xs={6} md={3}>
          <Campo
            etiqueta="Desde"
            type="date"
            value={borrador.desde ?? ''}
            onChange={(e) => poner('desde', e.target.value)}
          />
        </Col>
        <Col xs={6} md={3}>
          <Campo
            etiqueta="Hasta"
            type="date"
            value={borrador.hasta ?? ''}
            error={rangoInvalido ? 'La fecha final debe ser posterior a la inicial.' : undefined}
            onChange={(e) => poner('hasta', e.target.value)}
          />
        </Col>
        <Col xs={12} md={6}>
          <Campo
            etiqueta="Buscar"
            type="search"
            placeholder="Acción, descripción o registro"
            value={borrador.buscar ?? ''}
            onChange={(e) => poner('buscar', e.target.value)}
          />
        </Col>
        <Col xs={12} className="d-flex flex-wrap gap-2">
          <Boton type="submit">Aplicar filtros</Boton>
          <Boton
            variante="secundario"
            onClick={() => {
              setBorrador({});
              setAplicados({});
              setAbierto(null);
            }}
          >
            Limpiar filtros
          </Boton>
          {puedeExportar && (
            <span className="ms-md-auto d-flex gap-2">
              <Boton variante="secundario" cargando={exportar.isPending && exportar.variables === 'xlsx'} onClick={() => exportar.mutate('xlsx')}>
                <i className="bi bi-file-earmark-excel" aria-hidden="true" /> Exportar Excel
              </Boton>
              <Boton variante="secundario" cargando={exportar.isPending && exportar.variables === 'pdf'} onClick={() => exportar.mutate('pdf')}>
                <i className="bi bi-file-earmark-pdf" aria-hidden="true" /> Exportar PDF
              </Boton>
            </span>
          )}
        </Col>
      </Form>

      {errorExportar && (
        <Alert variant="danger" dismissible onClose={() => setErrorExportar('')}>
          {errorExportar}
        </Alert>
      )}
      {aviso && (
        <Alert variant="success" role="status" dismissible onClose={() => setAviso('')}>
          {aviso}
        </Alert>
      )}

      {lista.isPending && <Esqueleto />}
      {lista.isError && <ErrorConReintento error={lista.error} alReintentar={() => void lista.refetch()} />}
      {lista.isSuccess && items.length === 0 && (
        <EstadoVacio
          icono="bi-journal-x"
          titulo="Sin eventos"
          accion={
            Object.keys(aplicados).length > 0 ? (
              <Boton variante="secundario" onClick={() => { setBorrador({}); setAplicados({}); }}>
                Limpiar filtros
              </Boton>
            ) : undefined
          }
        >
          No hay eventos de auditoría que cumplan los filtros elegidos.
        </EstadoVacio>
      )}
      {items.length > 0 && (
        <>
          <p className="small text-body-secondary" role="status">
            Mostrando {items.length} de {total} eventos
          </p>
          <Table responsive hover className="align-middle tabla-apilable">
            <thead>
              <tr>
                <th scope="col">Fecha</th>
                <th scope="col">Usuario</th>
                <th scope="col">Módulo</th>
                <th scope="col">Operación</th>
                <th scope="col">Criticidad</th>
                <th scope="col">Descripción</th>
                <th scope="col">
                  <span className="visually-hidden">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((ev) => {
                const expandido = abierto === ev.id;
                return (
                  <Fragment key={ev.id}>
                    <tr>
                      <td data-etiqueta="Fecha">{formatearFechaHora(ev.fecha)}</td>
                      <td data-etiqueta="Usuario">{ev.actor?.nombre ?? 'Sistema'}</td>
                      <td data-etiqueta="Módulo">{ETIQUETA_MODULO_AUDITORIA[ev.modulo]}</td>
                      <td data-etiqueta="Operación">{ETIQUETA_OPERACION_AUDITORIA[ev.tipoOperacion]}</td>
                      <td data-etiqueta="Criticidad">
                        <CriticidadBadge criticidad={ev.criticidad} />
                      </td>
                      <td data-etiqueta="Descripción">{ev.resumen}</td>
                      <td data-etiqueta="Detalle">
                        <Boton
                          variante="secundario"
                          className="btn-sm"
                          aria-expanded={expandido}
                          aria-label={`Ver detalle de ${ev.accion}`}
                          onClick={() => setAbierto(expandido ? null : ev.id)}
                        >
                          <i className={`bi ${expandido ? 'bi-chevron-up' : 'bi-chevron-down'}`} aria-hidden="true" />
                          {expandido ? 'Ocultar' : 'Detalle'}
                        </Boton>
                      </td>
                    </tr>
                    {expandido && (
                      <tr>
                        <td colSpan={7} className="detalle-evento bg-body-tertiary">
                          <DetalleEvento evento={ev} alVerHistorial={() => setHistorialDe(ev)} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </Table>
          {lista.hasNextPage && (
            <div className="text-center">
              <Boton variante="secundario" cargando={lista.isFetchingNextPage} onClick={() => void lista.fetchNextPage()}>
                Cargar más
              </Boton>
            </div>
          )}
          {lista.isFetchNextPageError && (
            <Alert variant="danger" className="mt-2">
              {textoError(lista.error)}
            </Alert>
          )}
        </>
      )}
      {historialDe && <HistorialRegistro evento={historialDe} alCerrar={() => setHistorialDe(null)} />}
    </div>
  );
}
