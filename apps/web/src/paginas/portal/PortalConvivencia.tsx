import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import Card from 'react-bootstrap/Card';
import Col from 'react-bootstrap/Col';
import Form from 'react-bootstrap/Form';
import Row from 'react-bootstrap/Row';
import Table from 'react-bootstrap/Table';
import { ErrorApi } from '@/api/cliente';
import { portalApi } from '@/api/portal';
import { Combo } from '@/componentes/Combo';
import { EstadoVacio } from '@/componentes/dashboard/EstadoVacio';
import { PageHeader } from '@/componentes/dashboard/PageHeader';
import { Alerta, Boton, Campo, Etiqueta, Tarjeta } from '@/componentes/ui';
import { useTitulo } from '@/componentes/useTitulo';
import { dinero, fecha, hoy } from '@/paginas/recaudos/formato';
import { SelectorUnidad, SinAcceso } from './comun';
import { useUnidadPortal } from './usePortal';
import { ESTADO_RESERVA, ESTADO_VISITANTE, hora, TIPO_COMUNICADO, TONO_VISITANTE } from './etiquetas';

// ───────────── Reservas ─────────────
export function PortalReservas() {
  useTitulo('Reservas');
  const qc = useQueryClient();
  const { yo, unidades, unidadId, setUnidadId } = useUnidadPortal('reservas');
  const zonas = useQuery({ queryKey: ['portal', 'zonas'], queryFn: portalApi.zonas });
  const reservas = useQuery({ queryKey: ['portal', 'reservas'], queryFn: portalApi.reservas });
  const [zonaId, setZonaId] = useState('');
  const [dia, setDia] = useState(hoy());
  const zona = zonaId || zonas.data?.[0]?.id || '';
  const disp = useQuery({
    queryKey: ['portal', 'disp', zona, dia],
    queryFn: () => portalApi.disponibilidad(zona, dia),
    enabled: !!zona && !!dia,
  });
  const [error, setError] = useState<ErrorApi | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const reservar = useMutation({ mutationFn: portalApi.reservar });
  const cancelar = useMutation({ mutationFn: (id: string) => portalApi.cancelarReserva(id, 'Cancelada por el solicitante') });

  if (yo.isPending) return <p role="status">Cargando…</p>;
  if (unidades.length === 0) return <SinAcceso />;

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setOk(null);
    const f = new FormData(e.currentTarget);
    try {
      const r = await reservar.mutateAsync({
        unidadId,
        zonaId: zona,
        fecha: dia,
        horaInicio: String(f.get('horaInicio') ?? ''),
        horaFin: String(f.get('horaFin') ?? ''),
        asistentes: Number(f.get('asistentes') ?? 0),
        aceptoCondiciones: f.get('acepto') === 'on',
      });
      setOk(`Solicitud ${r.codigo} enviada. La Administración la revisará.`);
      void qc.invalidateQueries({ queryKey: ['portal'] });
    } catch (err) {
      setError(err instanceof ErrorApi ? err : new ErrorApi(0, 'No se pudo enviar la solicitud.'));
    }
  }

  const z = zonas.data?.find((x) => x.id === zona);
  return (
    <>
      <PageHeader titulo="Reserva de zonas comunes" descripcion="Consulte la disponibilidad, solicite su reserva y siga su autorización." />
      <Tarjeta className="mb-4">
        <h2 className="h5 mb-3">Solicitar una reserva</h2>
        {ok && <Alerta tono="ok" className="mb-3">{ok}</Alerta>}
        {error && !error.errores && <Alerta tono="error" className="mb-3">{error.message}</Alerta>}
        <SelectorUnidad unidades={unidades} valor={unidadId} alCambiar={setUnidadId} />
        <Row className="g-3 mb-3">
          <Col md={6}>
            <Form.Group controlId="zona-res">
              <Form.Label>Zona</Form.Label>
              <Combo value={zona} onChange={(e) => setZonaId(e.target.value)}>
                {(zonas.data ?? []).map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
              </Combo>
            </Form.Group>
          </Col>
          <Col md={6}><Campo etiqueta="Fecha" type="date" value={dia} min={hoy()} onChange={(e) => setDia(e.target.value)} /></Col>
        </Row>
        {z && (
          <p className="small text-body-secondary">
            Horario {z.horaApertura}–{z.horaCierre} · capacidad {z.capacidad} personas
            {Number(z.tarifa) > 0 && ` · tarifa ${dinero(z.tarifa)}`}
            {Number(z.deposito) > 0 && ` · depósito ${dinero(z.deposito)}`}
          </p>
        )}
        {disp.data && (
          <p className="small">
            <strong>Ocupado ese día:</strong>{' '}
            {disp.data.ocupado.length === 0 ? 'Sin reservas ni bloqueos.' : disp.data.ocupado.map((o) => `${o.horaInicio}–${o.horaFin}${o.tipo === 'SOLICITUD' ? ' (solicitada)' : ''}`).join(' · ')}
          </p>
        )}
        <Form onSubmit={enviar} noValidate>
          <Row className="g-3">
            <Col md={3}><Campo etiqueta="Hora de inicio" name="horaInicio" type="time" required error={error?.deCampo('horaInicio')} /></Col>
            <Col md={3}><Campo etiqueta="Hora de fin" name="horaFin" type="time" required error={error?.deCampo('horaFin')} /></Col>
            <Col md={3}><Campo etiqueta="Asistentes" name="asistentes" type="number" min={1} required error={error?.deCampo('asistentes')} /></Col>
            <Col xs={12}>
              <Form.Check id="acepto-res" name="acepto" type="checkbox" label={z?.reglas ? `Acepto las condiciones de uso: ${z.reglas}` : 'Acepto las condiciones de uso de la zona común'} isInvalid={!!error?.deCampo('aceptoCondiciones')} feedback={error?.deCampo('aceptoCondiciones')} feedbackType="invalid" />
            </Col>
          </Row>
          <div className="mt-3"><Boton type="submit" cargando={reservar.isPending}>Solicitar reserva</Boton></div>
        </Form>
      </Tarjeta>
      <h2 className="h5 mb-3">Mis reservas</h2>
      <Card>
        {(reservas.data ?? []).length === 0 ? (
          <EstadoVacio icono="bi-calendar-check" titulo="Sin reservas">Sus solicitudes y su estado aparecerán aquí.</EstadoVacio>
        ) : (
          <Table responsive className="align-middle mb-0">
            <caption className="visually-hidden">Mis reservas</caption>
            <thead className="table-light"><tr><th scope="col" className="ps-4">Código</th><th scope="col">Zona</th><th scope="col">Cuándo</th><th scope="col">Estado</th><th scope="col" className="pe-4"><span className="visually-hidden">Acciones</span></th></tr></thead>
            <tbody>
              {reservas.data!.map((r) => (
                <tr key={r.id}>
                  <td className="ps-4">{r.codigo}</td><td>{r.zona}</td><td>{hora(r.inicio)} – {new Date(r.fin).toLocaleTimeString('es-CO', { timeStyle: 'short', timeZone: 'America/Bogota' })}</td>
                  <td><Etiqueta tono={r.estado === 'AUTORIZADA' ? 'ok' : r.estado === 'RECHAZADA' ? 'error' : 'info'}>{ESTADO_RESERVA[r.estado] ?? r.estado}</Etiqueta>{r.motivoDecision && <span className="d-block small text-body-secondary">{r.motivoDecision}</span>}</td>
                  <td className="pe-4 text-end">{(r.estado === 'PENDIENTE' || r.estado === 'AUTORIZADA') && <Boton variante="secundario" aria-label={`Cancelar la reserva ${r.codigo}`} onClick={() => cancelar.mutate(r.id, { onSuccess: () => void qc.invalidateQueries({ queryKey: ['portal'] }) })}>Cancelar</Boton>}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}

// ───────────── Visitantes ─────────────
export function PortalVisitantes() {
  useTitulo('Visitantes');
  const qc = useQueryClient();
  const { yo, unidades, unidadId, setUnidadId } = useUnidadPortal('visitantes');
  const lista = useQuery({ queryKey: ['portal', 'visitantes'], queryFn: portalApi.visitantes });
  const [error, setError] = useState<ErrorApi | null>(null);
  const [ok, setOk] = useState(false);
  const solicitar = useMutation({ mutationFn: portalApi.solicitarVisitante });
  const cancelar = useMutation({ mutationFn: portalApi.cancelarVisitante });
  if (yo.isPending) return <p role="status">Cargando…</p>;
  if (unidades.length === 0) return <SinAcceso />;

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setOk(false);
    const form = e.currentTarget;
    const f = new FormData(form);
    const campo = (n: string) => String(f.get(n) ?? '').trim() || undefined;
    try {
      await solicitar.mutateAsync({ unidadId, nombre: String(f.get('nombre') ?? ''), documento: campo('documento'), placa: campo('placa'), fechaVisita: String(f.get('fechaVisita') ?? ''), motivo: campo('motivo') });
      form.reset();
      setOk(true);
      void qc.invalidateQueries({ queryKey: ['portal', 'visitantes'] });
    } catch (err) {
      setError(err instanceof ErrorApi ? err : new ErrorApi(0, 'No se pudo enviar la solicitud.'));
    }
  }
  return (
    <>
      <PageHeader titulo="Solicitud de visitantes" descripcion="Pida autorización para quien lo visitará. La Administración la aprueba o la rechaza antes de su ingreso." />
      <Tarjeta className="mb-4">
        {ok && <Alerta tono="ok" className="mb-3">Solicitud enviada. La Administración la revisará y verá aquí su decisión.</Alerta>}
        {error && !error.errores && <Alerta tono="error" className="mb-3">{error.message}</Alerta>}
        <SelectorUnidad unidades={unidades} valor={unidadId} alCambiar={setUnidadId} />
        <Form onSubmit={enviar} noValidate>
          <Row className="g-3">
            <Col md={5}><Campo etiqueta="Nombre del visitante" name="nombre" required error={error?.deCampo('nombre')} /></Col>
            <Col md={3}><Campo etiqueta="Documento" name="documento" /></Col>
            <Col md={2}><Campo etiqueta="Placa" name="placa" maxLength={12} /></Col>
            <Col md={2}><Campo etiqueta="Fecha" name="fechaVisita" type="date" min={hoy()} defaultValue={hoy()} required error={error?.deCampo('fechaVisita')} /></Col>
            <Col xs={12}><Campo etiqueta="Motivo (opcional)" name="motivo" /></Col>
          </Row>
          <div className="mt-3"><Boton type="submit" cargando={solicitar.isPending}>Solicitar autorización</Boton></div>
        </Form>
      </Tarjeta>
      <Card>
        {(lista.data ?? []).length === 0 ? (
          <EstadoVacio icono="bi-person-badge" titulo="Sin solicitudes">Las solicitudes que envíe aparecerán aquí con su estado.</EstadoVacio>
        ) : (
          <Table responsive className="align-middle mb-0">
            <caption className="visually-hidden">Solicitudes de visitantes</caption>
            <thead className="table-light"><tr><th scope="col" className="ps-4">Visitante</th><th scope="col">Unidad</th><th scope="col">Fecha</th><th scope="col">Placa</th><th scope="col">Estado</th><th scope="col" className="pe-4"><span className="visually-hidden">Acciones</span></th></tr></thead>
            <tbody>
              {lista.data!.map((v) => (
                <tr key={v.id}>
                  <td className="ps-4">{v.nombre}{v.documento && <span className="d-block small text-body-secondary">{v.documento}</span>}</td>
                  <td>{v.unidad}</td><td>{fecha(v.fechaVisita)}</td><td>{v.placa ?? '—'}</td>
                  <td><Etiqueta tono={TONO_VISITANTE[v.estado] ?? 'info'}>{ESTADO_VISITANTE[v.estado] ?? v.estado}</Etiqueta>{v.estado === 'RECHAZADA' && v.motivoDecision && <span className="d-block small text-body-secondary mt-1">{v.motivoDecision}</span>}</td>
                  <td className="pe-4 text-end">{(v.estado === 'SOLICITADA' || v.estado === 'AUTORIZADA') && <Boton variante="secundario" aria-label={`Cancelar la visita de ${v.nombre}`} onClick={() => cancelar.mutate(v.id, { onSuccess: () => void qc.invalidateQueries({ queryKey: ['portal', 'visitantes'] }) })}>Cancelar</Boton>}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}

// ───────────── Comunicados ─────────────
export function PortalComunicados() {
  useTitulo('Comunicados');
  const lista = useQuery({ queryKey: ['portal', 'comunicados'], queryFn: portalApi.comunicados });
  return (
    <>
      <PageHeader titulo="Comunicados y circulares" descripcion="Información oficial publicada por la Administración." />
      {lista.isPending ? <p role="status">Cargando…</p> : (lista.data ?? []).length === 0 ? (
        <Card><EstadoVacio icono="bi-megaphone" titulo="Sin comunicados">Cuando la Administración publique uno, aparecerá aquí.</EstadoVacio></Card>
      ) : (
        lista.data!.map((c) => (
          <Tarjeta key={c.id} className="mb-3">
            <p className="small text-body-secondary mb-1"><Etiqueta tono="info">{TIPO_COMUNICADO[c.tipo]}</Etiqueta> <span className="ms-2">{hora(c.publicadoEn)}</span></p>
            <h2 className="h5">{c.titulo}</h2>
            <p className="mb-0" style={{ whiteSpace: 'pre-wrap' }}>{c.cuerpo}</p>
          </Tarjeta>
        ))
      )}
    </>
  );
}
