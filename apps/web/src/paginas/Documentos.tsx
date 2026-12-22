import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AREAS } from '@zulu/shared';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import Alert from 'react-bootstrap/Alert';
import Badge from 'react-bootstrap/Badge';
import Button from 'react-bootstrap/Button';
import Card from 'react-bootstrap/Card';
import Form from 'react-bootstrap/Form';
import Table from 'react-bootstrap/Table';
import { Combo } from '@/componentes/Combo';
import { BotonVer } from '@/componentes/VisorArchivo';
import { documentosApi, type ComparacionVersiones, type DetalleDocumento } from '@/api/documentos';
import { SelectorBuscable } from '@/componentes/SelectorBuscable';
import { PageHeader } from '@/componentes/dashboard/PageHeader';
import { useTitulo } from '@/componentes/useTitulo';
import { permisosPorDefecto } from '@zulu/shared';
import { useSesion } from '@/sesion/useSesion';

const mensajeError = (e: unknown) => e instanceof Error ? e.message : 'No fue posible completar la operación.';
const guardar = (blob: Blob, nombre: string) => { const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = nombre; a.click(); URL.revokeObjectURL(url); };

export function Documentos() {
  useTitulo('Gestión documental');
  const { condominioActivo } = useSesion(); const queryClient = useQueryClient();
  const [busqueda, setBusqueda] = useState(''); const [area, setArea] = useState(''); const [params] = useSearchParams(); const [seleccion, setSeleccion] = useState(params.get('expediente') ?? '');
  const [error, setError] = useState(''); const [archivo, setArchivo] = useState<File | null>(null); const [versionArchivo, setVersionArchivo] = useState<File | null>(null);
  const [crear, setCrear] = useState(false); const [propietarioId, setPropietarioId] = useState(''); const [unidadId, setUnidadId] = useState('');
  const permisos = useMemo(() => condominioActivo ? permisosPorDefecto(condominioActivo.rol, (area || '01') as keyof typeof AREAS) : [], [condominioActivo, area]);
  const clave = ['documentos', condominioActivo?.condominioId] as const;
  const lista = useQuery({ queryKey: [...clave, busqueda, area], queryFn: () => documentosApi.buscar(busqueda, area) });
  const catalogos = useQuery({ queryKey: [...clave, 'catalogos'], queryFn: documentosApi.catalogos, enabled: crear });
  const detalle = useQuery({ queryKey: [...clave, 'detalle', seleccion], queryFn: () => documentosApi.detalle(seleccion), enabled: !!seleccion });
  const refrescar = async () => { await queryClient.invalidateQueries({ queryKey: clave }); if (seleccion) await queryClient.invalidateQueries({ queryKey: [...clave, 'detalle', seleccion] }); };
  const mutation = useMutation({ mutationFn: (fn: () => Promise<unknown>) => fn(), onSuccess: async () => { setError(''); setCrear(false); setPropietarioId(''); setUnidadId(''); await refrescar(); }, onError: (e) => setError(mensajeError(e)) });
  const abrir = (id: string) => { setSeleccion(id); setCrear(false); setError(''); };
  const propietariosDisponibles = useMemo(() => {
    const propietarios = catalogos.data?.propietarios ?? [];
    const unidad = catalogos.data?.unidades.find((u) => u.id === unidadId);
    return unidad ? propietarios.filter((p) => unidad.propietarios.some((actual) => actual.id === p.id)) : propietarios;
  }, [catalogos.data, unidadId]);
  const unidadesDisponibles = useMemo(() => {
    const unidades = catalogos.data?.unidades ?? [];
    return propietarioId ? unidades.filter((u) => u.propietarios.some((p) => p.id === propietarioId)) : unidades;
  }, [catalogos.data, propietarioId]);

  const altaExpediente = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const data = new FormData(e.currentTarget);
    const dto: Record<string, unknown> = Object.fromEntries(data.entries()); dto.confidencial = data.get('confidencial') === 'on'; dto.vencimientoVerificado = data.get('vencimientoVerificado') === 'on';
    for (const id of ['responsableId', 'propietarioId', 'unidadId']) if (dto[id] === '') delete dto[id];
    mutation.mutate(() => documentosApi.crearExpediente(dto));
  };
  const cargar = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault(); if (!archivo || !seleccion) return;
    const data = new FormData(e.currentTarget); data.set('archivo', archivo); mutation.mutate(() => documentosApi.subir(seleccion, data)); setArchivo(null); e.currentTarget.reset();
  };
  const nuevaVersion = (id: string, e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault(); if (!versionArchivo) return; const form = new FormData(); form.set('archivo', versionArchivo); mutation.mutate(() => documentosApi.version(seleccion, id, form)); setVersionArchivo(null);
  };
  const descarga = async (doc: DetalleDocumento['documentos'][number], v: DetalleDocumento['documentos'][number]['versiones'][number]) => {
    try { guardar(await documentosApi.descargar(seleccion, doc.id, v.id), v.nombreArchivo); } catch (e) { setError(mensajeError(e)); }
  };
  const exportar = async () => { try { guardar(await documentosApi.exportar(seleccion), `expediente-${detalle.data?.codigo ?? seleccion}.tar.gz`); } catch (e) { setError(mensajeError(e)); } };
  const reporte = async (id?: string, codigo?: string) => { try { guardar(await documentosApi.reporte(id), id ? `informe-${codigo ?? id}.pdf` : 'informe-documental-consolidado.pdf'); } catch (e) { setError(mensajeError(e)); } };

  if (seleccion && detalle.data) return <Detalle detalle={detalle.data} rol={condominioActivo?.rol} volver={() => setSeleccion('')} exportar={exportar} reporte={() => reporte(seleccion, detalle.data?.codigo)} error={error} limpiarError={() => setError('')} mutar={mutation.mutate} cargando={mutation.isPending} archivo={archivo} setArchivo={setArchivo} versionArchivo={versionArchivo} setVersionArchivo={setVersionArchivo} cargar={cargar} nuevaVersion={nuevaVersion} descargar={descarga} />;

  if (seleccion && detalle.isLoading) return <main className="container-fluid px-3 px-xl-4 py-4"><p role="status">Abriendo expediente...</p></main>;

  return <main className="container-fluid px-3 px-xl-4 py-4">
    <PageHeader titulo="Gestión documental" descripcion="Expedientes digitales, búsqueda autorizada, versiones y seguimiento de obligaciones de la copropiedad." acciones={<div className="d-flex flex-wrap gap-2"><Button variant="outline-primary" onClick={()=>void reporte()}><i className="bi bi-file-earmark-pdf me-2" aria-hidden="true"/>Informe consolidado</Button><Button onClick={() => { setCrear(!crear); setSeleccion(''); setPropietarioId(''); setUnidadId(''); }}><i className="bi bi-folder-plus me-2" aria-hidden="true"/>Nuevo expediente</Button></div>} />
    {error && <Alert variant="danger" dismissible onClose={() => setError('')}>{error}</Alert>}
    {crear && <Card className="shadow-sm mb-3"><Card.Body><h2 className="h5">Crear expediente</h2>{catalogos.isLoading ? <p role="status">Cargando áreas, propietarios, unidades y responsables...</p> : catalogos.isError ? <Alert variant="danger">{mensajeError(catalogos.error)}</Alert> : null}<Form onSubmit={altaExpediente} className="row g-3">
      <Form.Group className="col-md-3"><Form.Label>Área</Form.Label><Combo name="area" required>{Object.entries(AREAS).sort(([a], [b]) => a.localeCompare(b)).map(([k,v]) => <option key={k} value={k}>{k} · {v}</option>)}</Combo></Form.Group>
      <Form.Group className="col-md-3"><Form.Label>Código</Form.Label><Form.Control name="codigo" required maxLength={40} placeholder="ADM-2026-001"/></Form.Group>
      <Form.Group className="col-md-6"><Form.Label>Título</Form.Label><Form.Control name="titulo" required maxLength={240}/></Form.Group>
      <Form.Group className="col-md-6"><Form.Label>Asunto</Form.Label><Form.Control name="asunto"/></Form.Group>
      <Form.Group className="col-md-3"><Form.Label>Responsable</Form.Label><Combo name="responsableId" defaultValue=""><option value="">Seleccione un responsable</option>{(catalogos.data?.responsables ?? []).map((r)=><option key={r.id} value={r.id}>{r.nombre} · {r.roles.join(', ')}</option>)}</Combo></Form.Group>
      <SelectorBuscable
className="col-md-3"
name="propietarioId"
etiqueta="Propietario"
opciones={propietariosDisponibles.map((p) => ({ valor: p.id, texto: p.nombre }))}
valor={propietarioId}
alCambiar={(value) => { setPropietarioId(value); if (unidadId && value && !catalogos.data?.unidades.find((u) => u.id === unidadId)?.propietarios.some((p) => p.id === value)) setUnidadId(''); }}
textoVacio="Seleccione un propietario"
/>
      <SelectorBuscable
className="col-md-3"
name="unidadId"
etiqueta="Villa / unidad"
opciones={unidadesDisponibles.map((u) => ({ valor: u.id, texto: `${u.codigo} · ${u.tipo}` }))}
valor={unidadId}
alCambiar={(value) => { setUnidadId(value); if (propietarioId && value && !catalogos.data?.unidades.find((u) => u.id === value)?.propietarios.some((p) => p.id === propietarioId)) setPropietarioId(''); }}
textoVacio="Seleccione una unidad"
/>
      <Form.Group className="col-md-3"><Form.Label>Vencimiento</Form.Label><Form.Control name="fechaVencimiento" type="date"/></Form.Group>
      <Form.Group className="col-md-3 d-flex align-items-end"><Form.Check name="vencimientoVerificado" label="Fecha verificada por responsable"/></Form.Group>
      <Form.Group className="col-md-3 d-flex align-items-end"><Form.Check name="confidencial" label="Expediente confidencial"/></Form.Group>
      <div className="col-12 d-flex justify-content-end"><Button type="submit" disabled={mutation.isPending || catalogos.isLoading || catalogos.isError || !permisos.includes('crear')}>Crear expediente</Button></div>
    </Form></Card.Body></Card>}
    <Card className="shadow-sm mb-3"><Card.Body className="row g-3 align-items-end">
      <Form.Group className="col-md-7"><Form.Label>Buscar por expediente, documento, radicado, propietario, villa, responsable o texto digital</Form.Label><Form.Control value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Escriba una palabra, código o radicado"/></Form.Group>
      <Form.Group className="col-md-5"><Form.Label>Área documental</Form.Label><Combo value={area} onChange={(e) => setArea(e.target.value)}><option value="">Todas las áreas permitidas</option>{Object.entries(AREAS).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=><option value={k} key={k}>{k} · {v}</option>)}</Combo></Form.Group>
    </Card.Body></Card>
    {lista.isLoading ? <p role="status">Cargando expedientes...</p> : lista.isError ? <Alert variant="danger">{mensajeError(lista.error)}</Alert> : !lista.data?.length ? <Card className="text-center p-5"><h2 className="h5">No hay expedientes que coincidan</h2><p className="text-body-secondary mb-0">Pruebe otra búsqueda o cree el primer expediente.</p></Card> : <Card className="shadow-sm"><Table responsive hover className="mb-0 align-middle"><thead><tr><th>Código</th><th>Expediente</th><th>Área</th><th>Responsable</th><th>Seguimiento</th><th/></tr></thead><tbody>{lista.data.map((e) => <tr key={e.id}><td className="fw-semibold">{e.codigo}</td><td><div>{e.titulo}</div><small className="text-body-secondary">{e.propietario ?? '—'} {e.villa ? `· Villa ${e.villa}` : ''}</small></td><td>{e.areaNombre}</td><td>{e.responsable ?? '—'}</td><td><Badge bg={e.alerta === 'VENCIDO' ? 'danger' : e.alerta === 'PROXIMO' ? 'warning' : 'secondary'} text={e.alerta === 'PROXIMO' ? 'dark' : undefined}>{e.alerta === 'VENCIDO' ? 'Vencido' : e.alerta === 'PROXIMO' ? 'Próximo' : e.alerta === 'AL_DIA' ? 'Al día' : 'Por verificar'}</Badge><div className="small text-body-secondary mt-1">{e._count?.documentos ?? 0} documentos · {e._count?.obligaciones ?? 0} obligaciones</div></td><td><Button size="sm" variant="outline-primary" onClick={() => abrir(e.id)}>Abrir</Button></td></tr>)}</tbody></Table></Card>}
  </main>;
}

function Detalle({ detalle, rol, volver, exportar, reporte, error, limpiarError, mutar, cargando, archivo, setArchivo, versionArchivo, setVersionArchivo, cargar, nuevaVersion, descargar }: {
  detalle: DetalleDocumento; rol?: import('@zulu/shared').Rol; volver: () => void; exportar: () => void; reporte: () => void; error: string; limpiarError: () => void; mutar: (fn: () => Promise<unknown>) => void; cargando: boolean;
  archivo: File | null; setArchivo: (f: File | null) => void; versionArchivo: File | null; setVersionArchivo: (f: File | null) => void;
  cargar: (e: React.FormEvent<HTMLFormElement>) => void; nuevaVersion: (id: string, e: React.FormEvent<HTMLFormElement>) => void; descargar: (doc: DetalleDocumento['documentos'][number], v: DetalleDocumento['documentos'][number]['versiones'][number]) => void;
}) {
  const permisos = useSesion().condominioActivo?.rol ?? 'CONSEJO';
  const perms = permisosPorDefecto(permisos, detalle.area as keyof typeof AREAS);
  return <main className="container-fluid px-3 px-xl-4 py-4"><PageHeader titulo={detalle.titulo} descripcion={`${detalle.codigo} · ${detalle.areaNombre}`} acciones={<div className="d-flex flex-wrap gap-2"><Button variant="outline-primary" onClick={reporte} disabled={!perms.includes('exportar')}><i className="bi bi-file-earmark-pdf me-2"/>Informe PDF</Button><Button variant="outline-primary" onClick={exportar} disabled={!perms.includes('exportar')}><i className="bi bi-download me-2"/>Exportar expediente</Button><Button variant="outline-secondary" onClick={volver}><i className="bi bi-arrow-left me-2"/>Volver</Button></div>}/>
    {error && <Alert variant="danger" dismissible onClose={limpiarError}>{error}</Alert>}
    <div className="row g-3 mb-3"><div className="col-lg-8"><Card className="h-100"><Card.Body><h2 className="h6">Datos del expediente</h2><p className="mb-1">{detalle.asunto ?? 'Sin descripción'}</p><p className="small text-body-secondary mb-0">Responsable: {detalle.responsable ?? '—'} · Propietario: {detalle.propietario ?? '—'} · Unidad: {detalle.villa ?? '—'}</p></Card.Body></Card></div><div className="col-lg-4"><Card className="h-100"><Card.Body><h2 className="h6">Agregar documento</h2><Form onSubmit={cargar} className="d-grid gap-2"><Form.Control name="nombre" placeholder="Nombre documental" required/><Form.Control name="categoria" placeholder="Categoría" required/><Form.Control name="radicado" placeholder="Radicado (opcional)"/><Form.Control name="fechaDocumento" type="date"/><Form.Control type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp" onChange={(e)=>setArchivo((e.target as HTMLInputElement).files?.[0] ?? null)} required/><small className="text-body-secondary">PDF, Word, Excel o imagen · Máximo 25 MB</small><Button type="submit" disabled={!archivo || cargando || !perms.includes('crear')}>Cargar archivo</Button></Form></Card.Body></Card></div></div>
    <Card className="mb-3"><Card.Body><h2 className="h5">Documentos y versiones</h2>{!detalle.documentos.length ? <p className="text-body-secondary">Aún no hay documentos.</p> : detalle.documentos.map((doc) => <div className="border rounded p-3 mb-3" key={doc.id}><div className="d-flex flex-wrap justify-content-between gap-2"><div><strong>{doc.nombre}</strong><div className="small text-body-secondary">{doc.categoria} · {doc.radicado ?? 'Sin radicado'} · <Combo size="sm" className="d-inline-block w-auto" value={doc.estado} onChange={(e)=>mutar(()=>documentosApi.estadoDocumento(detalle.id,doc.id,e.target.value))} disabled={!perms.includes('editar')} aria-label={`Estado de ${doc.nombre}`}><option value="PENDIENTE_VALIDAR">Pendiente de validar</option><option value="VALIDADO">Validado</option><option value="OBSERVADO">Observado</option><option value="ARCHIVADO">Archivado</option></Combo></div></div><Badge bg="secondary">{doc.versiones.length} versión(es)</Badge></div><div className="mt-2">{doc.versiones.map((v)=><div key={v.id} className="d-flex flex-wrap gap-2 align-items-center small border-top py-2"><strong>v{v.numero}</strong><span>{v.nombreArchivo}</span><span className="text-body-secondary">{(v.tamano/1024/1024).toFixed(2)} MB · SHA-256 {v.sha256.slice(0,12)}…</span><BotonVer nombre={v.nombreArchivo} cargar={()=>documentosApi.descargar(detalle.id,doc.id,v.id)} /><Button size="sm" variant="link" onClick={()=>descargar(doc,v)}>Descargar</Button></div>)}</div>{doc.versiones.length > 1 && <ComparadorVersiones expedienteId={detalle.id} documentoId={doc.id} versiones={doc.versiones} />}<Form onSubmit={(e)=>nuevaVersion(doc.id,e)} className="d-flex gap-2 mt-2"><Form.Control type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp" onChange={(e)=>setVersionArchivo((e.target as HTMLInputElement).files?.[0] ?? null)} aria-label="Archivo de nueva versión"/><Button size="sm" type="submit" disabled={!versionArchivo || cargando || !perms.includes('editar')}>Subir nueva versión</Button></Form><div className="mt-3"><strong className="small">Vinculado con</strong>{doc.relaciones.map((r)=><div className="small text-body-secondary" key={r.id}>{r.entidadTipo} · {r.entidadId} {r.motivo ? `· ${r.motivo}` : ''}</div>)}<Form onSubmit={(e)=>{e.preventDefault();const f=new FormData(e.currentTarget);const dto:Record<string,unknown>=Object.fromEntries(f.entries());mutar(()=>documentosApi.relacion(doc.id,dto));e.currentTarget.reset();}} className="row g-2 mt-1"><Combo name="entidadTipo" className="col" defaultValue="PROPIETARIO"><option value="PROPIETARIO">Propietario</option><option value="UNIDAD">Unidad</option><option value="RECAUDO">Recaudo</option><option value="CUENTA_COBRO">Cuenta de cobro</option><option value="PROCESO_AMBIENTAL">Proceso ambiental</option><option value="OBLIGACION_CARTERA">Obligación de cartera</option></Combo><Form.Control name="entidadId" placeholder="UUID del registro" required className="col"/><Form.Control name="motivo" placeholder="Motivo (opcional)"/><Button type="submit" size="sm" variant="outline-primary" disabled={cargando || !perms.includes('editar')}>Vincular registro</Button></Form></div></div>)}</Card.Body></Card>
    <div className="row g-3"><div className="col-lg-6"><Card className="h-100"><Card.Body><h2 className="h5">Historial de actuaciones</h2>{detalle.actuaciones.map((a)=><div className="border-start border-3 ps-3 mb-3" key={a.id}><strong>{a.tipo}</strong><div>{a.descripcion}</div><small className="text-body-secondary">{a.fechaActuacion.slice(0,10)} {a.radicado ? `· ${a.radicado}` : ''}</small></div>)}<Form onSubmit={(e)=>{e.preventDefault();const f=new FormData(e.currentTarget);const d=Object.fromEntries(f.entries());mutar(()=>documentosApi.actuacion(detalle.id,d));e.currentTarget.reset();}} className="row g-2"><Form.Control className="col" name="tipo" placeholder="Tipo" required/><Form.Control className="col" name="fechaActuacion" type="date" required/><Form.Control name="radicado" placeholder="Radicado (opcional)"/><Form.Control name="descripcion" placeholder="Descripción de actuación" required/><Button type="submit" disabled={cargando || !perms.includes('crear')}>Registrar actuación</Button></Form></Card.Body></Card></div>
      <div className="col-lg-6"><Card className="h-100"><Card.Body><h2 className="h5">Obligaciones y fechas</h2>{detalle.obligaciones.map((o)=><div key={o.id} className="border rounded p-2 mb-2"><strong>{o.titulo}</strong><div className="small">{o.responsable ?? 'Sin responsable'} · <Combo size="sm" className="d-inline-block w-auto ms-1" value={o.estado} onChange={(e)=>mutar(()=>documentosApi.actualizarObligacion(detalle.id,o.id,e.target.value))} disabled={!perms.includes('editar')} aria-label={`Estado de ${o.titulo}`}><option value="ABIERTA">Abierta</option><option value="EN_CURSO">En curso</option><option value="CUMPLIDA">Cumplida</option><option value="CANCELADA">Cancelada</option></Combo></div><small className="text-body-secondary">Vence: {o.fechaVencimiento?.slice(0,10) ?? 'Por definir'} · {o.vencimientoVerificado ? 'Fecha verificada' : 'Fecha por verificar'}</small></div>)}<Form onSubmit={(e)=>{e.preventDefault();const f=new FormData(e.currentTarget);const dto: Record<string, unknown>=Object.fromEntries(f.entries());dto.vencimientoVerificado=f.get('vencimientoVerificado')==='on';mutar(()=>documentosApi.obligacion(detalle.id,dto));e.currentTarget.reset();}} className="row g-2"><Form.Control name="titulo" placeholder="Obligación" required/><Form.Control name="responsable" placeholder="Responsable"/><Form.Control name="fechaVencimiento" type="date"/><Form.Check name="vencimientoVerificado" label="Vencimiento revisado"/><Button type="submit" disabled={cargando || !perms.includes('crear')}>Agregar obligación</Button></Form>{rol === 'ADMINISTRADOR' && <><hr/><h3 className="h6">Compartir expediente por usuario</h3><Form onSubmit={(e)=>{e.preventDefault();const f=new FormData(e.currentTarget);mutar(()=>documentosApi.compartir(detalle.id,String(f.get('usuarioId')),f.get('puedeDescargar')==='on'));e.currentTarget.reset();}} className="d-flex gap-2"><Form.Control name="usuarioId" placeholder="UUID del usuario con membresía activa" required/><Form.Check name="puedeDescargar" label="Permitir descargar"/><Button type="submit" disabled={cargando}>Compartir</Button></Form>{detalle.compartidos.map((s)=><small key={s.usuarioId} className="d-block text-body-secondary">Compartido con {s.usuarioId} · {s.puedeDescargar?'Descarga permitida':'Solo consulta'} <Button size="sm" variant="link" onClick={()=>mutar(()=>documentosApi.revocar(detalle.id,s.usuarioId))}>Revocar</Button></small>)}</>}</Card.Body></Card></div></div>
  </main>;
}

function ComparadorVersiones({ expedienteId, documentoId, versiones }: { expedienteId: string; documentoId: string; versiones: DetalleDocumento['documentos'][number]['versiones'] }) {
  const [de, setDe] = useState(String(versiones[versiones.length - 1]?.id ?? ''));
  const [a, setA] = useState(String(versiones[0]?.id ?? ''));
  const [resultado, setResultado] = useState<ComparacionVersiones | null>(null);
  const [error, setError] = useState('');
  const comparar = async () => {
    setError(''); setResultado(null);
    try { setResultado(await documentosApi.comparar(expedienteId, documentoId, de, a)); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo comparar las versiones.'); }
  };
  const etiqueta = (v: DetalleDocumento['documentos'][number]['versiones'][number], i: number) => `v${v.numero}${v.numero === 1 ? ' (original)' : i === 0 ? ' (vigente)' : ''}`;
  return <div className="border-top pt-2 mt-2"><strong className="small">Comparar versiones</strong>
    <div className="d-flex flex-wrap gap-2 align-items-center mt-1">
      <Combo size="sm" className="w-auto" value={de} onChange={(e) => setDe(e.target.value)} aria-label="Versión base">{versiones.map((v, i) => <option key={v.id} value={v.id}>{etiqueta(v, i)}</option>)}</Combo>
      <span aria-hidden="true">→</span>
      <Combo size="sm" className="w-auto" value={a} onChange={(e) => setA(e.target.value)} aria-label="Versión a comparar">{versiones.map((v, i) => <option key={v.id} value={v.id}>{etiqueta(v, i)}</option>)}</Combo>
      <Button size="sm" variant="outline-primary" onClick={() => void comparar()}>Comparar</Button>
    </div>
    {error && <Alert variant="danger" className="mt-2 py-1 small">{error}</Alert>}
    {resultado && <div className="small mt-2" role="status">
      <div>{resultado.identicas ? 'Las dos versiones tienen contenido idéntico.' : 'Las versiones tienen contenido distinto.'}</div>
      <div className="text-body-secondary">Archivo: {resultado.de.nombreArchivo} → {resultado.a.nombreArchivo} · Tamaño: {(resultado.de.tamano / 1024).toFixed(1)} KB → {(resultado.a.tamano / 1024).toFixed(1)} KB</div>
      <div className="text-body-secondary">{resultado.texto.disponible ? `Texto: ${resultado.texto.lineasAgregadas} línea(s) agregada(s), ${resultado.texto.lineasEliminadas} eliminada(s), ${resultado.texto.lineasIguales} sin cambio.` : 'No hay texto extraído para comparar el contenido (por ejemplo, imágenes).'}</div>
    </div>}
  </div>;
}
