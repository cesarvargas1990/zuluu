import { TIPOS_REUNION, ESTADOS_REUNION, permisosPorDefecto } from '@zulu/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import Form from 'react-bootstrap/Form';
import Table from 'react-bootstrap/Table';
import { Link, useNavigate } from 'react-router';
import { reunionesApi } from '@/api/reuniones';
import { Combo } from '@/componentes/Combo';
import { EstadoVacio } from '@/componentes/dashboard/EstadoVacio';
import { PageHeader } from '@/componentes/dashboard/PageHeader';
import { Alerta, Boton, Campo, Etiqueta, Tarjeta } from '@/componentes/ui';
import { useTitulo } from '@/componentes/useTitulo';
import { useSesion } from '@/sesion/useSesion';
import { ETIQUETA_ESTADO_ACTA, ETIQUETA_ESTADO_REUNION, ETIQUETA_TIPO_REUNION, TONO_ACTA, aInstante, fechaHora } from './reuniones/etiquetas';
import { mensajeDe } from './reuniones/useAccion';

export function Reuniones() {
  useTitulo('Reuniones y actas');
  const { condominioActivo } = useSesion();
  const navegar = useNavigate();
  const qc = useQueryClient();
  const [filtros, setFiltros] = useState({ tipo: '', estado: '', buscar: '' });
  const [nueva, setNueva] = useState(false);
  const clave = useRef(`reu-${crypto.randomUUID()}`);
  const acciones = condominioActivo ? permisosPorDefecto(condominioActivo.rol, '09') : [];
  const q = useQuery({ queryKey: ['reuniones', filtros], queryFn: () => reunionesApi.listar({ tipo: filtros.tipo || undefined, estado: filtros.estado || undefined, buscar: filtros.buscar || undefined }) });
  const crear = useMutation({
    mutationFn: (d: object) => reunionesApi.crear({ ...d, claveIdempotencia: clave.current }),
    onSuccess: async (r) => { await qc.invalidateQueries({ queryKey: ['reuniones'] }); navegar(`/reuniones/${r.id}`); },
  });
  const enviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    const cuerpo = {
      tipo: String(d.get('tipo')), titulo: String(d.get('titulo') ?? '').trim(), fechaHora: aInstante(String(d.get('fechaHora') ?? '')),
      ...(String(d.get('lugar') ?? '').trim() ? { lugar: String(d.get('lugar')).trim() } : {}), ...(String(d.get('orden') ?? '').trim() ? { ordenDelDia: String(d.get('orden')).trim() } : {}),
    };
    crear.mutate(cuerpo);
  };
  return (
    <main className="container-fluid px-3 px-xl-4 py-4">
      <PageHeader titulo="Reuniones y actas" descripcion="Asambleas, consejos y comités: grabación, transcripción y acta con revisión y firmas."
        acciones={<>
          {acciones.includes('aprobar') && <Link className="btn btn-outline-secondary" to="/reuniones/configuracion">Proveedores de transcripción e IA</Link>}
          {acciones.includes('crear') && <Boton onClick={() => setNueva(!nueva)}>{nueva ? 'Cerrar' : 'Nueva reunión'}</Boton>}
        </>} />
      {nueva && (
        <Tarjeta className="mb-4">
          <Form aria-label="Nueva reunión" onSubmit={enviar} className="row g-3">
            <div className="col-md-3"><Form.Label htmlFor="tipo-nueva">Tipo</Form.Label><Combo id="tipo-nueva" name="tipo" defaultValue="ASAMBLEA_ORDINARIA">{TIPOS_REUNION.map((t) => <option key={t} value={t}>{ETIQUETA_TIPO_REUNION[t]}</option>)}</Combo></div>
            <div className="col-md-5"><Campo etiqueta="Título" name="titulo" required minLength={3} maxLength={240} /></div>
            <div className="col-md-4"><Campo etiqueta="Fecha y hora (Bogotá)" name="fechaHora" type="datetime-local" required /></div>
            <div className="col-md-4"><Campo etiqueta="Lugar" name="lugar" maxLength={240} /></div>
            <div className="col-md-8"><Form.Label htmlFor="orden-nueva">Orden del día</Form.Label><Form.Control id="orden-nueva" name="orden" as="textarea" rows={3} maxLength={8000} /></div>
            <div className="col-12">{crear.isError && <Alerta tono="error" className="mb-2">{mensajeDe(crear.error)}</Alerta>}<Boton type="submit" cargando={crear.isPending}>Registrar reunión</Boton></div>
          </Form>
        </Tarjeta>
      )}
      <Form aria-label="Filtros" className="row g-2 mb-3 align-items-end" onSubmit={(e) => e.preventDefault()}>
        <div className="col-md-3"><Form.Label htmlFor="f-tipo">Tipo</Form.Label><Combo id="f-tipo" value={filtros.tipo} onChange={(e) => setFiltros({ ...filtros, tipo: e.target.value })}><option value="">Todos</option>{TIPOS_REUNION.map((t) => <option key={t} value={t}>{ETIQUETA_TIPO_REUNION[t]}</option>)}</Combo></div>
        <div className="col-md-3"><Form.Label htmlFor="f-estado">Estado</Form.Label><Combo id="f-estado" value={filtros.estado} onChange={(e) => setFiltros({ ...filtros, estado: e.target.value })}><option value="">Todos</option>{ESTADOS_REUNION.map((t) => <option key={t} value={t}>{ETIQUETA_ESTADO_REUNION[t]}</option>)}</Combo></div>
        <div className="col-md-6"><Campo etiqueta="Buscar en reuniones, actas publicadas y transcripciones" type="search" value={filtros.buscar} onChange={(e) => setFiltros({ ...filtros, buscar: e.target.value })} /></div>
      </Form>
      {q.isError && <Alerta tono="error">{mensajeDe(q.error)}</Alerta>}
      {q.data && (q.data.length ? (
        <Table responsive hover className="align-middle" aria-label="Reuniones">
          <thead><tr><th>Código</th><th>Reunión</th><th>Tipo</th><th>Fecha</th><th>Estado</th><th>Acta</th></tr></thead>
          <tbody>
            {q.data.map((x) => (
              <tr key={x.id}>
                <td><Link to={`/reuniones/${x.id}`}>{x.codigo}</Link></td><td>{x.titulo}</td><td>{ETIQUETA_TIPO_REUNION[x.tipo]}</td><td>{fechaHora(x.fechaHora)}</td>
                <td>{ETIQUETA_ESTADO_REUNION[x.estado]}</td><td>{x.actaEstado ? <Etiqueta tono={TONO_ACTA[x.actaEstado]}>{ETIQUETA_ESTADO_ACTA[x.actaEstado]}</Etiqueta> : 'Sin acta'}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      ) : <EstadoVacio icono="bi-mic" titulo="Sin reuniones">Registre la primera reunión para grabarla, transcribirla y redactar su acta.</EstadoVacio>)}
    </main>
  );
}
