import { CALIDADES_PARTICIPANTE } from '@zulu/shared';
import type { FormEvent } from 'react';
import Form from 'react-bootstrap/Form';
import Table from 'react-bootstrap/Table';
import { reunionesApi, type ReunionDetalle } from '@/api/reuniones';
import { Combo } from '@/componentes/Combo';
import { Alerta, Boton, Campo, Etiqueta } from '@/componentes/ui';
import { ETIQUETA_CALIDAD } from './etiquetas';
import type { useAccion } from './useAccion';

type Accion = ReturnType<typeof useAccion>;

export function Participantes({ r, puedeEditar, accion }: { r: ReunionDetalle; puedeEditar: boolean; accion: Accion }) {
  const q = r.quorum;
  const agregar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const d = new FormData(form);
    const coef = String(d.get('coeficiente') ?? '').trim().replace(',', '.');
    const cuerpo = { nombre: String(d.get('nombre') ?? '').trim(), calidad: String(d.get('calidad')), presente: d.get('presente') === 'on', ...(coef ? { coeficiente: Number(coef) } : {}) };
    accion.ejecutar(() => reunionesApi.agregarParticipante(r.id, cuerpo), 'Participante registrado');
    form.reset();
  };
  return (
    <>
      <p className="mb-3">
        <strong>Quórum:</strong>{' '}
        {q.porcentaje === null
          ? <Etiqueta tono="aviso">Sin calcular: faltan asistentes o coeficientes</Etiqueta>
          : <Etiqueta tono="ok">{q.porcentaje}% de los coeficientes ({q.presentes} asistentes)</Etiqueta>}
      </p>
      {r.participantes.length ? (
        <Table responsive size="sm" className="align-middle">
          <thead><tr><th>Nombre</th><th>Calidad</th><th>Coeficiente (%)</th><th>Asistió</th><th>Autoriza grabación</th>{puedeEditar && <th><span className="visually-hidden">Acciones</span></th>}</tr></thead>
          <tbody>
            {r.participantes.map((p) => (
              <tr key={p.id}>
                <td>{p.nombre}</td>
                <td>{ETIQUETA_CALIDAD[p.calidad] ?? p.calidad}</td>
                <td>{p.coeficiente ?? '—'}</td>
                <td>
                  {puedeEditar
                    ? <Form.Check type="checkbox" aria-label={`Asistió ${p.nombre}`} checked={p.presente} onChange={(e) => accion.ejecutar(() => reunionesApi.actualizarParticipante(r.id, p.id, { presente: e.target.checked }), 'Asistencia actualizada')} />
                    : p.presente ? 'Sí' : 'No'}
                </td>
                <td>{p.autorizaGrabacion === null ? 'Sin dato' : p.autorizaGrabacion ? 'Sí' : 'No'}</td>
                {puedeEditar && <td><Boton variante="enlace" onClick={() => accion.ejecutar(() => reunionesApi.quitarParticipante(r.id, p.id), 'Participante retirado')}>Quitar<span className="visually-hidden"> a {p.nombre}</span></Boton></td>}
              </tr>
            ))}
          </tbody>
        </Table>
      ) : <Alerta>Aún no hay participantes registrados.</Alerta>}
      {puedeEditar && r.estado !== 'CANCELADA' && (
        <Form aria-label="Agregar participante" className="row g-2 mt-2 align-items-end" onSubmit={agregar}>
          <div className="col-md-4"><Campo etiqueta="Nombre" name="nombre" required minLength={2} /></div>
          <div className="col-md-3"><Form.Label htmlFor="calidad-nueva">Calidad</Form.Label><Combo id="calidad-nueva" name="calidad" defaultValue="PROPIETARIO">{CALIDADES_PARTICIPANTE.map((c) => <option key={c} value={c}>{ETIQUETA_CALIDAD[c]}</option>)}</Combo></div>
          <div className="col-md-2"><Campo etiqueta="Coeficiente (%)" name="coeficiente" inputMode="decimal" /></div>
          <div className="col-md-1"><Form.Check type="checkbox" name="presente" label="Asistió" /></div>
          <div className="col-md-2"><Boton type="submit" cargando={accion.cargando}>Agregar</Boton></div>
        </Form>
      )}
    </>
  );
}
