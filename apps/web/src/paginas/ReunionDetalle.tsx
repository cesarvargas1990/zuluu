import { permisosPorDefecto } from '@zulu/shared';
import { useQuery } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import Form from 'react-bootstrap/Form';
import Tab from 'react-bootstrap/Tab';
import Table from 'react-bootstrap/Table';
import Tabs from 'react-bootstrap/Tabs';
import { useParams } from 'react-router';
import { reunionesApi } from '@/api/reuniones';
import { PageHeader } from '@/componentes/dashboard/PageHeader';
import { Alerta, Boton, Campo, Etiqueta } from '@/componentes/ui';
import { useTitulo } from '@/componentes/useTitulo';
import { useSesion, useYo } from '@/sesion/useSesion';
import { ActaPanel } from './reuniones/ActaPanel';
import { Decisiones } from './reuniones/Decisiones';
import { ETIQUETA_ESTADO_ACTA, ETIQUETA_ESTADO_REUNION, ETIQUETA_TIPO_REUNION, aInstante, fechaHora } from './reuniones/etiquetas';
import { Grabacion } from './reuniones/Grabacion';
import { Participantes } from './reuniones/Participantes';
import { Transcripcion } from './reuniones/Transcripcion';
import { mensajeDe, useAccion } from './reuniones/useAccion';

export function ReunionDetalle() {
  const { reunionId = '' } = useParams();
  const { condominioActivo } = useSesion();
  const yo = useYo();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [cancelando, setCancelando] = useState(false);
  const accion = useAccion(reunionId);
  const q = useQuery({
    queryKey: ['reunion', reunionId], queryFn: () => reunionesApi.detalle(reunionId),
    refetchInterval: (query) => (query.state.data?.transcripciones.some((t) => t.estado === 'PROCESANDO') ? 3000 : false),
  });
  const r = q.data;
  useTitulo(r?.codigo ?? 'Reunión');
  const acciones = condominioActivo ? permisosPorDefecto(condominioActivo.rol, '09') : [];
  const derechos = { crear: acciones.includes('crear'), editar: acciones.includes('editar'), aprobar: acciones.includes('aprobar'), exportar: acciones.includes('exportar') };
  if (!r) return <main className="container py-4">{q.isError ? <Alerta tono="error">{mensajeDe(q.error)}</Alerta> : <p role="status">Cargando reunión…</p>}</main>;
  const actual = r.acta?.versiones[0];
  const guardarDatos = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    const local = String(d.get('fechaHora') ?? '');
    const cuerpo = { titulo: String(d.get('titulo') ?? '').trim(), lugar: String(d.get('lugar') ?? '').trim() || null, ordenDelDia: String(d.get('orden') ?? '').trim() || null, ...(local ? { fechaHora: aInstante(local) } : {}) };
    accion.ejecutar(() => reunionesApi.actualizar(r.id, cuerpo), 'Reunión actualizada');
  };
  const cancelar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const motivo = String(new FormData(e.currentTarget).get('motivo') ?? '').trim();
    accion.ejecutar(() => reunionesApi.cancelar(r.id, motivo), 'Reunión cancelada');
    setCancelando(false);
  };
  const editable = derechos.editar && r.estado !== 'CANCELADA';
  const localFecha = new Date(new Date(r.fechaHora).getTime() - 5 * 3_600_000).toISOString().slice(0, 16);
  return (
    <main className="container-fluid px-3 px-xl-4 py-4">
      <PageHeader titulo={`${r.codigo} · ${r.titulo}`} descripcion={`${ETIQUETA_TIPO_REUNION[r.tipo]} · ${fechaHora(r.fechaHora)}${r.lugar ? ` · ${r.lugar}` : ''}`}
        acciones={<><Etiqueta tono={r.estado === 'CANCELADA' ? 'error' : r.estado === 'REALIZADA' ? 'ok' : 'info'}>{ETIQUETA_ESTADO_REUNION[r.estado]}</Etiqueta>{actual && <Etiqueta tono="info">Acta: {ETIQUETA_ESTADO_ACTA[actual.estado]}</Etiqueta>}</>} />
      {accion.error && <Alerta tono="error" className="mb-3">{accion.error}</Alerta>}
      {accion.aviso && <Alerta tono="ok" className="mb-3">{accion.aviso}</Alerta>}
      <Tabs defaultActiveKey="datos" className="mb-3" mountOnEnter>
        <Tab eventKey="datos" title="Datos">
          <Form aria-label="Datos de la reunión" onSubmit={guardarDatos} key={`${r.titulo}${r.lugar}${r.ordenDelDia}${r.fechaHora}`} className="mb-3">
            <div className="row g-3">
              <div className="col-md-6"><Campo etiqueta="Título" name="titulo" defaultValue={r.titulo} required minLength={3} disabled={!editable} /></div>
              <div className="col-md-3"><Campo etiqueta="Fecha y hora (Bogotá)" name="fechaHora" type="datetime-local" defaultValue={localFecha} disabled={!editable} /></div>
              <div className="col-md-3"><Campo etiqueta="Lugar" name="lugar" defaultValue={r.lugar ?? ''} disabled={!editable} /></div>
              <div className="col-12"><Form.Label htmlFor="orden-dia">Orden del día</Form.Label><Form.Control id="orden-dia" name="orden" as="textarea" rows={5} defaultValue={r.ordenDelDia ?? ''} disabled={!editable} /></div>
            </div>
            {editable && <Boton type="submit" className="mt-3" cargando={accion.cargando}>Guardar datos</Boton>}
          </Form>
          {editable && r.estado === 'PROGRAMADA' && (
            <div className="d-flex flex-wrap gap-2 align-items-end">
              <Boton variante="secundario" onClick={() => accion.ejecutar(() => reunionesApi.realizada(r.id), 'Reunión marcada como realizada')}>Marcar como realizada</Boton>
              {cancelando
                ? <Form aria-label="Cancelar reunión" className="d-flex gap-2 align-items-end" onSubmit={cancelar}><Campo etiqueta="Motivo de la cancelación" name="motivo" required minLength={3} /><Boton type="submit" variante="peligro">Confirmar cancelación</Boton></Form>
                : <Boton variante="peligro" onClick={() => setCancelando(true)}>Cancelar reunión</Boton>}
            </div>
          )}
        </Tab>
        <Tab eventKey="participantes" title={`Participantes (${r.participantes.length})`}><Participantes r={r} puedeEditar={editable} accion={accion} /></Tab>
        <Tab eventKey="grabacion" title={`Grabación (${r.grabaciones.length})`}><Grabacion r={r} puedeEditar={editable} accion={accion} audioRef={audioRef} /></Tab>
        <Tab eventKey="transcripcion" title="Transcripción"><Transcripcion r={r} puedeEditar={editable} accion={accion} audioRef={audioRef} /></Tab>
        <Tab eventKey="decisiones" title="Decisiones y compromisos"><Decisiones r={r} puedeEditar={editable} accion={accion} /></Tab>
        <Tab eventKey="acta" title="Acta"><ActaPanel r={r} derechos={derechos} yoId={yo.id} accion={accion} /></Tab>
        <Tab eventKey="historial" title="Historial">
          <Table responsive size="sm" aria-label="Historial de la reunión"><thead><tr><th>Fecha</th><th>Acción</th><th>Persona</th><th>Motivo</th></tr></thead>
            <tbody>{r.eventos.map((x) => <tr key={x.id}><td>{fechaHora(x.createdAt)}</td><td>{x.accion.replace(/_/g, ' ').toLowerCase()}</td><td>{x.actor ?? '—'}</td><td>{x.motivo ?? ''}</td></tr>)}</tbody></Table>
        </Tab>
      </Tabs>
    </main>
  );
}
