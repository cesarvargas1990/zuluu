import { PROVEEDORES_EXTERNOS } from '@zulu/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import Form from 'react-bootstrap/Form';
import { Link } from 'react-router';
import { reunionesApi, type ProveedorIa } from '@/api/reuniones';
import { Combo } from '@/componentes/Combo';
import { PageHeader } from '@/componentes/dashboard/PageHeader';
import { Alerta, Boton, Campo, Etiqueta, Tarjeta } from '@/componentes/ui';
import { useTitulo } from '@/componentes/useTitulo';
import { ETIQUETA_PROVEEDOR } from './reuniones/etiquetas';
import { mensajeDe } from './reuniones/useAccion';

const TITULO = { TRANSCRIPCION: 'Transcripción de audio', REDACCION: 'Borradores de acta y extracción de decisiones' } as const;
const AYUDA = {
  TRANSCRIPCION: 'Convierte el audio en texto. Con «Manual» se pega el texto a mano; un servicio externo recibe el audio de la reunión.',
  REDACCION: 'Con «Plantillas y reglas» todo ocurre en el servidor. Con IA, el texto de la transcripción sale hacia el proveedor elegido.',
} as const;

function Proveedor({ p }: { p: ProveedorIa }) {
  const qc = useQueryClient();
  const [proveedor, setProveedor] = useState(p.proveedor);
  const externo = PROVEEDORES_EXTERNOS.includes(proveedor);
  const guardar = useMutation({
    mutationFn: (d: object) => reunionesApi.guardarProveedor(p.finalidad, d),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['reuniones-proveedores'] }),
  });
  const enviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    const clave = String(d.get('clave') ?? '').trim();
    const cuerpo = {
      proveedor,
      ...(externo ? {
        endpoint: String(d.get('endpoint') ?? '').trim() || null, modelo: String(d.get('modelo') ?? '').trim() || null,
        ...(clave ? { clave } : {}), confirmaTratamiento: d.get('confirma') === 'on',
      } : {}),
    };
    guardar.mutate(cuerpo);
    e.currentTarget.reset();
  };
  return (
    <Tarjeta className="mb-4">
      <h2 className="h5">{TITULO[p.finalidad]} <Etiqueta tono={externo ? 'aviso' : 'ok'}>{externo ? 'Envía datos a un tercero' : 'Todo en el servidor'}</Etiqueta></h2>
      <p className="text-body-secondary">{AYUDA[p.finalidad]}</p>
      <Form aria-label={`Proveedor de ${TITULO[p.finalidad].toLowerCase()}`} onSubmit={enviar} className="row g-3" key={`${p.proveedor}-${p.claveUltimos4}-${p.modelo}`}>
        <div className="col-md-4">
          <Form.Label htmlFor={`prov-${p.finalidad}`}>Proveedor</Form.Label>
          <Combo id={`prov-${p.finalidad}`} value={proveedor} onChange={(e) => setProveedor(e.target.value)}>{p.opciones.map((o) => <option key={o} value={o}>{ETIQUETA_PROVEEDOR[o] ?? o}</option>)}</Combo>
        </div>
        {externo && (
          <>
            <div className="col-md-4"><Campo etiqueta="Modelo (opcional)" name="modelo" defaultValue={p.modelo ?? ''} maxLength={120} /></div>
            <div className="col-md-4"><Campo etiqueta="Dirección del servicio (opcional, https)" name="endpoint" defaultValue={p.endpoint ?? ''} maxLength={300} ayuda="Vacío usa la dirección oficial del proveedor." /></div>
            <div className="col-md-6">
              <Campo etiqueta="Clave de acceso (API key)" name="clave" type="password" autoComplete="off" placeholder={p.tieneClave ? `Guardada (termina en ${p.claveUltimos4})` : ''}
                ayuda={p.tieneClave ? 'Déjela vacía para conservar la actual.' : 'Se guarda cifrada y nunca se vuelve a mostrar.'} />
              {!p.cifradoDisponible && <Alerta tono="error" className="mt-2">El servidor no tiene la clave de cifrado (DOCUMENTOS_ENC_KEY): no se pueden guardar claves.</Alerta>}
            </div>
            <div className="col-md-6"><Form.Check type="checkbox" name="confirma" id={`conf-${p.finalidad}`} label="Confirmo que los titulares autorizaron el envío de estos datos a un tercero (Ley 1581 de 2012)" /></div>
          </>
        )}
        <div className="col-12">
          {guardar.isError && <Alerta tono="error" className="mb-2">{mensajeDe(guardar.error)}</Alerta>}
          {guardar.isSuccess && <Alerta tono="ok" className="mb-2">Proveedor guardado.</Alerta>}
          <Boton type="submit" cargando={guardar.isPending}>Guardar proveedor</Boton>
        </div>
      </Form>
    </Tarjeta>
  );
}

export function ReunionesConfiguracion() {
  useTitulo('Proveedores de transcripción e IA');
  const q = useQuery({ queryKey: ['reuniones-proveedores'], queryFn: reunionesApi.proveedores });
  return (
    <main className="container-fluid px-3 px-xl-4 py-4">
      <PageHeader titulo="Proveedores de transcripción e IA" descripcion={<>Configure aquí los servicios conectables y sus claves. <Link to="/reuniones">Volver a reuniones</Link></>} />
      {q.isError && <Alerta tono="error">{mensajeDe(q.error)}</Alerta>}
      {q.data?.map((p) => <Proveedor key={p.finalidad} p={p} />)}
    </main>
  );
}
