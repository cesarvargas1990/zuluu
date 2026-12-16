import { ETIQUETA_TIPO_DECISION_REUNION, TIPOS_DECISION_REUNION } from '@zulu/shared';
import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import Form from 'react-bootstrap/Form';
import Table from 'react-bootstrap/Table';
import { membresiasApi } from '@/api/membresias';
import { reunionesApi, type Compromiso, type Decision, type ReunionDetalle } from '@/api/reuniones';
import { Combo } from '@/componentes/Combo';
import { Alerta, Boton, Campo, Etiqueta } from '@/componentes/ui';
import { ETIQUETA_ESTADO_SUGERENCIA, fechaCorta } from './etiquetas';
import type { useAccion } from './useAccion';

type Accion = ReturnType<typeof useAccion>;
const tono = (e: Decision['estado']) => (e === 'VALIDADA' ? 'ok' : e === 'DESCARTADA' ? 'error' : 'aviso');
const votos = (d: Decision) => (d.votosFavor === null && d.votosContra === null && d.votosAbstencion === null ? 'Sin conteo' : `A favor ${d.votosFavor ?? '—'} · En contra ${d.votosContra ?? '—'} · Abstenciones ${d.votosAbstencion ?? '—'}`);
const num = (v: FormDataEntryValue | null) => { const t = String(v ?? '').trim(); return t === '' ? null : Number(t); };

function ValidarCompromiso({ r, c, miembros, accion, cerrar }: { r: ReunionDetalle; c: Compromiso; miembros: { id: string; nombre: string }[]; accion: Accion; cerrar: () => void }) {
  const enviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    const cuerpo = { responsableId: String(d.get('responsableId') ?? ''), fechaLimite: String(d.get('fechaLimite') ?? ''), crearTarea: d.get('crearTarea') === 'on' };
    if (!cuerpo.responsableId) { accion.fallar('Seleccione el responsable'); return; }
    accion.ejecutar(async () => {
      const x = await reunionesApi.validarCompromiso(r.id, c.id, cuerpo);
      if (x.aviso) throw new Error(x.aviso);
    }, 'Compromiso validado');
    cerrar();
  };
  return (
    <Form aria-label={`Validar compromiso ${c.texto.slice(0, 30)}`} className="row g-2 align-items-end mt-1" onSubmit={enviar}>
      <div className="col-md-4"><Form.Label htmlFor={`resp-${c.id}`}>Responsable</Form.Label><Combo id={`resp-${c.id}`} name="responsableId" defaultValue=""><option value="">Seleccione…</option>{miembros.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}</Combo></div>
      <div className="col-md-3"><Campo etiqueta="Fecha de cumplimiento" type="date" name="fechaLimite" required defaultValue={c.fechaLimite?.slice(0, 10) ?? ''} /></div>
      <div className="col-md-3"><Form.Check type="checkbox" name="crearTarea" label="Crear tarea en el módulo de Tareas" defaultChecked /></div>
      <div className="col-md-2 d-flex gap-2"><Boton type="submit">Validar</Boton><Boton variante="secundario" onClick={cerrar}>Cancelar</Boton></div>
    </Form>
  );
}

export function Decisiones({ r, puedeEditar, accion }: { r: ReunionDetalle; puedeEditar: boolean; accion: Accion }) {
  const miembros = useQuery({ queryKey: ['membresias-reunion'], queryFn: membresiasApi.listar, enabled: puedeEditar, retry: false });
  const lista = (miembros.data ?? []).filter((m) => m.activo && m.usuario.activo).map((m) => ({ id: m.usuario.id, nombre: m.usuario.nombre }));
  const [validando, setValidando] = useState<string | null>(null);
  const nuevaDecision = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const d = new FormData(form);
    const cuerpo = { tipo: String(d.get('tipo')), texto: String(d.get('texto') ?? '').trim(), votosFavor: num(d.get('favor')), votosContra: num(d.get('contra')), votosAbstencion: num(d.get('abst')) };
    accion.ejecutar(() => reunionesApi.crearDecision(r.id, cuerpo), 'Decisión registrada');
    form.reset();
  };
  const nuevoCompromiso = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const d = new FormData(form);
    const fecha = String(d.get('fecha') ?? '');
    const resp = String(d.get('responsableId') ?? '');
    const cuerpo = { texto: String(d.get('texto') ?? '').trim(), ...(resp ? { responsableId: resp } : {}), ...(fecha ? { fechaLimite: fecha } : {}) };
    accion.ejecutar(() => reunionesApi.crearCompromiso(r.id, cuerpo), 'Compromiso registrado');
    form.reset();
  };
  const editable = puedeEditar && r.estado !== 'CANCELADA';
  return (
    <>
      <Alerta className="mb-3">Lo que sugiere la herramienta queda «pendiente de validar»: solo lo que una persona valida entra al acta. Los resultados de votaciones nunca se completan solos.</Alerta>
      <h3 className="h5">Proposiciones, votaciones y decisiones</h3>
      {r.decisiones.length ? (
        <Table responsive size="sm" className="align-middle">
          <thead><tr><th>Tipo</th><th>Texto</th><th>Votos</th><th>Estado</th>{editable && <th><span className="visually-hidden">Acciones</span></th>}</tr></thead>
          <tbody>
            {r.decisiones.map((d) => (
              <tr key={d.id}>
                <td>{ETIQUETA_TIPO_DECISION_REUNION[d.tipo]}</td><td>{d.texto}</td><td>{votos(d)}</td>
                <td><Etiqueta tono={tono(d.estado)}>{ETIQUETA_ESTADO_SUGERENCIA[d.estado]}</Etiqueta>{d.origen !== 'MANUAL' && <span className="small text-body-secondary d-block">Origen: {d.origen === 'IA' ? 'IA' : 'reglas'}</span>}</td>
                {editable && (
                  <td className="text-nowrap">
                    {d.estado === 'SUGERIDA' && <><Boton variante="enlace" onClick={() => accion.ejecutar(() => reunionesApi.actualizarDecision(r.id, d.id, { estado: 'VALIDADA' }), 'Decisión validada')}>Validar<span className="visually-hidden"> {d.texto.slice(0, 30)}</span></Boton>{' '}</>}
                    {d.estado !== 'DESCARTADA' && <Boton variante="enlace" onClick={() => accion.ejecutar(() => reunionesApi.actualizarDecision(r.id, d.id, { estado: 'DESCARTADA' }), 'Decisión descartada')}>Descartar<span className="visually-hidden"> {d.texto.slice(0, 30)}</span></Boton>}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </Table>
      ) : <p>Aún no hay decisiones.</p>}
      {editable && (
        <Form aria-label="Registrar decisión" className="row g-2 align-items-end mb-4" onSubmit={nuevaDecision}>
          <div className="col-md-2"><Form.Label htmlFor="tipo-decision">Tipo</Form.Label><Combo id="tipo-decision" name="tipo" defaultValue="DECISION">{TIPOS_DECISION_REUNION.map((t) => <option key={t} value={t}>{ETIQUETA_TIPO_DECISION_REUNION[t]}</option>)}</Combo></div>
          <div className="col-md-4"><Campo etiqueta="Texto" name="texto" required minLength={3} /></div>
          <div className="col-md-1"><Campo etiqueta="A favor" name="favor" type="number" min={0} /></div>
          <div className="col-md-1"><Campo etiqueta="En contra" name="contra" type="number" min={0} /></div>
          <div className="col-md-2"><Campo etiqueta="Abstenciones" name="abst" type="number" min={0} /></div>
          <div className="col-md-2"><Boton type="submit" cargando={accion.cargando}>Registrar decisión</Boton></div>
        </Form>
      )}
      <h3 className="h5">Compromisos</h3>
      {r.compromisos.length ? (
        <Table responsive size="sm" className="align-middle">
          <thead><tr><th>Compromiso</th><th>Responsable</th><th>Fecha</th><th>Estado</th>{editable && <th><span className="visually-hidden">Acciones</span></th>}</tr></thead>
          <tbody>
            {r.compromisos.map((c) => (
              <tr key={c.id}>
                <td>{c.texto}{validando === c.id && <ValidarCompromiso r={r} c={c} miembros={lista} accion={accion} cerrar={() => setValidando(null)} />}</td>
                <td>{c.responsable ?? '—'}</td><td>{fechaCorta(c.fechaLimite)}</td>
                <td><Etiqueta tono={tono(c.estado)}>{ETIQUETA_ESTADO_SUGERENCIA[c.estado]}</Etiqueta>{c.tareaId && <span className="small d-block">Tarea creada</span>}</td>
                {editable && (
                  <td className="text-nowrap">
                    {c.estado !== 'DESCARTADA' && !c.tareaId && <><Boton variante="enlace" onClick={() => setValidando(c.id)}>{c.estado === 'SUGERIDA' ? 'Validar' : 'Crear tarea'}<span className="visually-hidden"> {c.texto.slice(0, 30)}</span></Boton>{' '}</>}
                    {c.estado !== 'DESCARTADA' && !c.tareaId && <Boton variante="enlace" onClick={() => accion.ejecutar(() => reunionesApi.descartarCompromiso(r.id, c.id), 'Compromiso descartado')}>Descartar<span className="visually-hidden"> {c.texto.slice(0, 30)}</span></Boton>}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </Table>
      ) : <p>Aún no hay compromisos.</p>}
      {editable && (
        <Form aria-label="Registrar compromiso" className="row g-2 align-items-end" onSubmit={nuevoCompromiso}>
          <div className="col-md-5"><Campo etiqueta="Compromiso" name="texto" required minLength={3} /></div>
          <div className="col-md-3"><Form.Label htmlFor="resp-nuevo">Responsable</Form.Label><Combo id="resp-nuevo" name="responsableId" defaultValue=""><option value="">Sin asignar</option>{lista.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}</Combo></div>
          <div className="col-md-2"><Campo etiqueta="Fecha" name="fecha" type="date" /></div>
          <div className="col-md-2"><Boton type="submit" cargando={accion.cargando}>Registrar compromiso</Boton></div>
        </Form>
      )}
    </>
  );
}
