import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { permisosPorDefecto } from '@zulu/shared';
import { useState, type FormEvent } from 'react';
import Alert from 'react-bootstrap/Alert';
import Badge from 'react-bootstrap/Badge';
import Button from 'react-bootstrap/Button';
import Card from 'react-bootstrap/Card';
import Col from 'react-bootstrap/Col';
import Form from 'react-bootstrap/Form';
import Modal from 'react-bootstrap/Modal';
import Row from 'react-bootstrap/Row';
import Tab from 'react-bootstrap/Tab';
import Table from 'react-bootstrap/Table';
import Tabs from 'react-bootstrap/Tabs';
import { tesoreriaApi, type ConciliacionDetalle, type Movimiento } from '@/api/tesoreria';
import { Combo } from '@/componentes/Combo';
import { EstadoVacio } from '@/componentes/dashboard/EstadoVacio';
import { KpiCard } from '@/componentes/dashboard/KpiCard';
import { PageHeader } from '@/componentes/dashboard/PageHeader';
import { useTitulo } from '@/componentes/useTitulo';
import { useSesion } from '@/sesion/useSesion';
import { datosDeFormulario, guardarArchivo, mensajeError } from './juridicoEtiquetas';
import { dinero, fecha } from './recaudos/formato';
import { ETIQUETA_ESTADO_CONC, ETIQUETA_ESTADO_MOV, ETIQUETA_ORIGEN, ETIQUETA_TIPO_CUENTA, ETIQUETA_TIPO_PARTIDA, VARIANTE_ESTADO } from './tesoreriaEtiquetas';

const hoy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
const periodoActual = () => hoy().slice(0, 7);
const Estado = ({ valor, etiquetas }: { valor: string; etiquetas: Record<string, string> }) => <Badge bg={VARIANTE_ESTADO[valor] ?? 'secondary'}>{etiquetas[valor] ?? valor}</Badge>;

/** Tesorería y conciliación bancaria (REQ-018). Solo administrador y contador; las acciones siguen los permisos del área 02. */
export function Tesoreria() {
  useTitulo('Tesorería y conciliación');
  const { condominioActivo } = useSesion();
  const qc = useQueryClient();
  const llave = ['tesoreria', condominioActivo?.condominioId] as const;
  const perms = condominioActivo ? permisosPorDefecto(condominioActivo.rol, '02') : [];
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [desde, setDesde] = useState(`${hoy().slice(0, 4)}-01-01`);
  const [hasta, setHasta] = useState(hoy());

  const cuentas = useQuery({ queryKey: [...llave, 'cuentas'], queryFn: tesoreriaApi.cuentas });
  const panel = useQuery({ queryKey: [...llave, 'panel', desde, hasta], queryFn: () => tesoreriaApi.panel({ desde, hasta }) });
  const transferencias = useQuery({ queryKey: [...llave, 'transferencias'], queryFn: tesoreriaApi.transferencias });
  const conciliaciones = useQuery({ queryKey: [...llave, 'conciliaciones'], queryFn: () => tesoreriaApi.conciliaciones() });

  const mut = useMutation({
    mutationFn: async (a: { fn: () => Promise<unknown>; msg: string }) => { await a.fn(); return a.msg; },
    onSuccess: async (m) => { setError(''); setAviso(m); await qc.invalidateQueries({ queryKey: llave }); },
    onError: (e) => { setAviso(''); setError(mensajeError(e)); },
  });
  const ejecutar = (fn: () => Promise<unknown>, msg: string) => mut.mutate({ fn, msg });
  const lista = cuentas.data ?? [];
  const activas = lista.filter((c) => c.activa);

  const exportar = async () => {
    try { guardarArchivo(await tesoreriaApi.excel({ desde, hasta }), 'tesoreria.xlsx'); } catch (e) { setError(mensajeError(e)); }
  };

  return (
    <main className="container-fluid px-3 px-xl-4 py-4">
      <PageHeader
        titulo="Tesorería y conciliación"
        descripcion="Cuentas, extractos bancarios, conciliación con recaudos y egresos, partidas pendientes y cierre de períodos."
        acciones={perms.includes('exportar') && <Button variant="outline-primary" onClick={() => void exportar()}>Exportar Excel</Button>}
      />
      {error && <Alert variant="danger" dismissible onClose={() => setError('')}>{error}</Alert>}
      {aviso && <Alert variant="success" dismissible onClose={() => setAviso('')}>{aviso}</Alert>}
      <Tabs defaultActiveKey="resumen" className="mb-3" mountOnEnter>
        <Tab eventKey="resumen" title="Resumen">
          <Form className="row g-2 mb-3" onSubmit={(e) => e.preventDefault()}>
            <Col md={3}><Form.Label htmlFor="t-desde">Desde</Form.Label><Form.Control id="t-desde" type="date" value={desde} onChange={(e) => setDesde(e.target.value)} /></Col>
            <Col md={3}><Form.Label htmlFor="t-hasta">Hasta</Form.Label><Form.Control id="t-hasta" type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} /></Col>
          </Form>
          <Row className="g-3 mb-3">
            <Col md={4}><KpiCard etiqueta="Saldo en cuentas" valor={dinero(panel.data?.disponibilidad.saldoTotal)} icono="bi-bank" /></Col>
            <Col md={4}><KpiCard etiqueta="Comprometido pendiente" valor={dinero(panel.data?.disponibilidad.comprometidoPendiente)} icono="bi-hourglass-split" detalle="Gastos aprobados aún sin ejecutar" /></Col>
            <Col md={4}><KpiCard etiqueta="Disponible" valor={dinero(panel.data?.disponibilidad.disponible)} icono="bi-cash-coin" /></Col>
          </Row>
          {panel.data?.cuentas.length ? (
            <Table responsive hover aria-label="Resumen por cuenta">
              <thead><tr><th>Cuenta</th><th className="text-end">Saldo</th><th className="text-end">Ingresos</th><th className="text-end">Egresos</th><th className="text-end">Transf. entrantes</th><th className="text-end">Transf. salientes</th><th className="text-end">Sin conciliar</th></tr></thead>
              <tbody>{panel.data.cuentas.map((c) => (
                <tr key={c.cuentaId}><td>{c.nombre}{!c.activa && <Badge bg="secondary" className="ms-2">Inactiva</Badge>}</td><td className="text-end">{dinero(c.saldoActual)}</td><td className="text-end">{dinero(c.ingresos)}</td><td className="text-end">{dinero(c.egresos)}</td><td className="text-end">{dinero(c.transferenciasEntrantes)}</td><td className="text-end">{dinero(c.transferenciasSalientes)}</td><td className="text-end">{c.sinConciliar}</td></tr>
              ))}</tbody>
            </Table>
          ) : <EstadoVacio icono="bi-bank" titulo="Sin cuentas">Cree una cuenta en la pestaña «Cuentas» para empezar.</EstadoVacio>}
          {!!panel.data?.flujo.length && (
            <>
              <h2 className="h6 mt-4">Flujo de caja mensual</h2>
              <Table responsive size="sm" aria-label="Flujo de caja">
                <thead><tr><th>Período</th><th className="text-end">Ingresos</th><th className="text-end">Egresos</th><th className="text-end">Neto</th></tr></thead>
                <tbody>{panel.data.flujo.map((f) => <tr key={f.periodo}><td>{f.periodo}</td><td className="text-end">{dinero(f.ingresos)}</td><td className="text-end">{dinero(f.egresos)}</td><td className="text-end">{dinero(f.neto)}</td></tr>)}</tbody>
              </Table>
            </>
          )}
        </Tab>

        <Tab eventKey="cuentas" title="Cuentas">
          {perms.includes('crear') && <FormCuenta onCrear={(d) => ejecutar(() => tesoreriaApi.crearCuenta(d), 'Cuenta creada.')} />}
          {lista.length ? (
            <Table responsive hover aria-label="Cuentas">
              <thead><tr><th>Código</th><th>Nombre</th><th>Tipo</th><th>Banco</th><th className="text-end">Saldo</th><th>Estado</th><th /></tr></thead>
              <tbody>{lista.map((c) => (
                <tr key={c.id}>
                  <td>{c.codigo}</td><td>{c.nombre}{c.ultimosDigitos && <span className="text-body-secondary"> · ****{c.ultimosDigitos}</span>}</td><td>{ETIQUETA_TIPO_CUENTA[c.tipo]}</td><td>{c.banco ?? '—'}</td>
                  <td className="text-end">{dinero(c.saldoBanco)}</td><td>{c.activa ? 'Activa' : 'Inactiva'}</td>
                  <td>{perms.includes('editar') && <Button size="sm" variant="outline-secondary" onClick={() => ejecutar(() => tesoreriaApi.actualizarCuenta(c.id, { activa: !c.activa }), c.activa ? 'Cuenta inactivada.' : 'Cuenta activada.')}>{c.activa ? 'Inactivar' : 'Activar'}</Button>}</td>
                </tr>
              ))}</tbody>
            </Table>
          ) : <EstadoVacio icono="bi-bank" titulo="Sin cuentas">Aún no hay cuentas bancarias registradas.</EstadoVacio>}
        </Tab>

        <Tab eventKey="conciliacion" title="Conciliación">
          <PanelConciliacion cuentas={activas} perms={perms} lista={conciliaciones.data ?? []} onError={setError} onAviso={setAviso} onCambio={() => qc.invalidateQueries({ queryKey: llave })} />
        </Tab>

        <Tab eventKey="partidas" title="Partidas pendientes">
          <Partidas llave={llave} cuentas={lista} perms={perms} onError={setError} onAviso={setAviso} />
        </Tab>

        <Tab eventKey="transferencias" title="Transferencias">
          {perms.includes('editar') && (
            <Form aria-label="Nueva transferencia" className="row g-2 mb-3" onSubmit={(e: FormEvent<HTMLFormElement>) => {
              e.preventDefault();
              const form = e.currentTarget;
              const d = datosDeFormulario(form);
              ejecutar(() => tesoreriaApi.transferir({ ...d, claveIdempotencia: crypto.randomUUID() }), 'Transferencia registrada.');
              form.reset();
            }}>
              <Col md={3}><Form.Label htmlFor="tr-o">Cuenta de origen</Form.Label><Combo id="tr-o" name="cuentaOrigenId" required defaultValue=""><option value="">Seleccione</option>{activas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</Combo></Col>
              <Col md={3}><Form.Label htmlFor="tr-d">Cuenta de destino</Form.Label><Combo id="tr-d" name="cuentaDestinoId" required defaultValue=""><option value="">Seleccione</option>{activas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</Combo></Col>
              <Col md={2}><Form.Label htmlFor="tr-v">Valor</Form.Label><Form.Control id="tr-v" name="valor" required inputMode="decimal" placeholder="580.000" /></Col>
              <Col md={2}><Form.Label htmlFor="tr-f">Fecha</Form.Label><Form.Control id="tr-f" name="fecha" type="date" required max={hoy()} defaultValue={hoy()} /></Col>
              <Col md={2}><Form.Label htmlFor="tr-r">Referencia</Form.Label><Form.Control id="tr-r" name="referencia" /></Col>
              <Col md={12}><Button type="submit">Registrar transferencia</Button></Col>
            </Form>
          )}
          {transferencias.data?.length ? (
            <Table responsive hover aria-label="Transferencias">
              <thead><tr><th>Fecha</th><th>Origen</th><th>Destino</th><th className="text-end">Valor</th><th>Referencia</th></tr></thead>
              <tbody>{transferencias.data.map((t) => <tr key={t.id}><td>{fecha(t.fecha)}</td><td>{t.origen}</td><td>{t.destino}</td><td className="text-end">{dinero(t.valor)}</td><td>{t.referencia ?? '—'}</td></tr>)}</tbody>
            </Table>
          ) : <EstadoVacio icono="bi-arrow-left-right" titulo="Sin transferencias">No hay transferencias entre cuentas registradas.</EstadoVacio>}
        </Tab>
      </Tabs>
    </main>
  );
}

function FormCuenta({ onCrear }: { onCrear: (d: Record<string, unknown>) => void }) {
  return (
    <Form aria-label="Nueva cuenta" className="row g-2 mb-4" onSubmit={(e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const form = e.currentTarget; onCrear(datosDeFormulario(form)); form.reset(); }}>
      <Col md={2}><Form.Label htmlFor="c-cod">Código</Form.Label><Form.Control id="c-cod" name="codigo" required minLength={2} /></Col>
      <Col md={3}><Form.Label htmlFor="c-nom">Nombre</Form.Label><Form.Control id="c-nom" name="nombre" required minLength={3} /></Col>
      <Col md={2}><Form.Label htmlFor="c-tipo">Tipo</Form.Label><Combo id="c-tipo" name="tipo" required defaultValue="CORRIENTE">{Object.entries(ETIQUETA_TIPO_CUENTA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Combo></Col>
      <Col md={3}><Form.Label htmlFor="c-banco">Banco</Form.Label><Form.Control id="c-banco" name="banco" /></Col>
      <Col md={2}><Form.Label htmlFor="c-dig">Últimos 4 dígitos</Form.Label><Form.Control id="c-dig" name="ultimosDigitos" pattern="\d{4}" maxLength={4} /></Col>
      <Col md={3}><Form.Label htmlFor="c-saldo">Saldo inicial</Form.Label><Form.Control id="c-saldo" name="saldoInicial" required inputMode="decimal" defaultValue="0" /></Col>
      <Col md={3}><Form.Label htmlFor="c-fecha">Fecha del saldo inicial</Form.Label><Form.Control id="c-fecha" name="fechaSaldoInicial" type="date" required /></Col>
      <Col md={12}><Button type="submit">Crear cuenta</Button></Col>
    </Form>
  );
}

interface PanelProps {
  cuentas: { id: string; nombre: string }[];
  perms: readonly string[];
  lista: { id: string; cuentaId: string; cuenta: string; periodo: string; estado: string }[];
  onError: (m: string) => void;
  onAviso: (m: string) => void;
  onCambio: () => unknown;
}

function PanelConciliacion({ cuentas, perms, lista, onError, onAviso, onCambio }: PanelProps) {
  const [cuentaId, setCuentaId] = useState('');
  const [periodo, setPeriodo] = useState(periodoActual());
  const [conc, setConc] = useState<ConciliacionDetalle | null>(null);
  const [cruzar, setCruzar] = useState<Movimiento | null>(null);
  const [motivo, setMotivo] = useState<{ accion: 'devolver' | 'reabrir' } | null>(null);
  const [deshacerId, setDeshacerId] = useState<string | null>(null);
  const [resultado, setResultado] = useState('');
  const qc = useQueryClient();
  const movs = useQuery({ queryKey: ['tesoreria', 'movimientos', cuentaId, periodo], queryFn: () => tesoreriaApi.movimientos({ cuentaId, periodo }), enabled: !!cuentaId });

  const refrescar = async (id?: string) => {
    await onCambio();
    await qc.invalidateQueries({ queryKey: ['tesoreria', 'movimientos'] });
    if (id ?? conc?.id) setConc(await tesoreriaApi.detalle((id ?? conc?.id) as string));
  };
  const intentar = async (fn: () => Promise<unknown>, msg?: string) => {
    try { await fn(); onError(''); if (msg) onAviso(msg); await refrescar(); } catch (e) { onError(mensajeError(e)); }
  };
  const abrir = async () => {
    try { const d = await tesoreriaApi.abrir(cuentaId, periodo); setConc(d); onError(''); await onCambio(); } catch (e) { onError(mensajeError(e)); }
  };
  const bloqueada = conc ? conc.estado !== 'BORRADOR' : false;

  const importar = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const archivo = f.get('archivo');
    if (!(archivo instanceof File) || !archivo.name) return onError('Seleccione un archivo Excel o CSV.');
    const datos = { periodo, saldoInicial: String(f.get('saldoInicial') ?? ''), saldoFinal: String(f.get('saldoFinal') ?? '') };
    try {
      const r = await tesoreriaApi.importar(cuentaId, archivo, datos);
      onError('');
      setResultado(`Importadas ${r.importadas}, duplicadas ${r.duplicadas}, con error ${r.errores.length}. ${r.cuadra ? 'El extracto cuadra.' : `El extracto NO cuadra (diferencia ${dinero(r.diferencia)}).`}${r.errores.length ? ` Filas con error: ${r.errores.map((x) => `${x.fila} (${x.motivo})`).join(', ')}.` : ''}`);
      form.reset();
      await refrescar();
    } catch (err) { onError(mensajeError(err)); }
  };

  return (
    <>
      <Row className="g-2 mb-3 align-items-end">
        <Col md={4}><Form.Label htmlFor="cc-cuenta">Cuenta</Form.Label><Combo id="cc-cuenta" value={cuentaId} onChange={(e) => { setCuentaId(e.target.value); setConc(null); }}><option value="">Seleccione la cuenta</option>{cuentas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</Combo></Col>
        <Col md={3}><Form.Label htmlFor="cc-periodo">Período</Form.Label><Form.Control id="cc-periodo" type="month" value={periodo} onChange={(e) => { setPeriodo(e.target.value); setConc(null); }} /></Col>
        <Col md="auto"><Button disabled={!cuentaId || !periodo || !perms.includes('crear')} onClick={() => void abrir()}>Abrir conciliación</Button></Col>
      </Row>

      {!conc && lista.length > 0 && (
        <Table responsive size="sm" aria-label="Conciliaciones">
          <thead><tr><th>Cuenta</th><th>Período</th><th>Estado</th><th /></tr></thead>
          <tbody>{lista.map((c) => <tr key={c.id}><td>{c.cuenta}</td><td>{c.periodo}</td><td><Estado valor={c.estado} etiquetas={ETIQUETA_ESTADO_CONC} /></td><td><Button size="sm" variant="link" onClick={() => { setCuentaId(c.cuentaId); setPeriodo(c.periodo); void tesoreriaApi.detalle(c.id).then(setConc).catch((e) => onError(mensajeError(e))); }}>Ver</Button></td></tr>)}</tbody>
        </Table>
      )}

      {conc && (
        <>
          <Card className="mb-3"><Card.Body>
            <div className="d-flex flex-wrap justify-content-between gap-2 mb-3">
              <h2 className="h5 mb-0">{conc.cuenta} · {conc.periodo} <Estado valor={conc.estado} etiquetas={ETIQUETA_ESTADO_CONC} /></h2>
              <div className="d-flex flex-wrap gap-2">
                {conc.estado === 'BORRADOR' && perms.includes('editar') && <Button disabled={!conc.puedeEnviar} onClick={() => void intentar(() => tesoreriaApi.accion(conc.id, 'enviar'), 'Conciliación enviada a revisión.')}>Enviar a revisión</Button>}
                {conc.estado === 'EN_REVISION' && perms.includes('aprobar') && <><Button onClick={() => void intentar(() => tesoreriaApi.accion(conc.id, 'aprobar'), 'Conciliación aprobada.')}>Aprobar</Button><Button variant="outline-danger" onClick={() => setMotivo({ accion: 'devolver' })}>Devolver</Button></>}
                {conc.estado === 'APROBADA' && perms.includes('aprobar') && <Button onClick={() => void intentar(() => tesoreriaApi.accion(conc.id, 'cerrar'), 'Período cerrado.')}>Cerrar período</Button>}
                {conc.estado === 'CERRADA' && perms.includes('aprobar') && <Button variant="outline-danger" onClick={() => setMotivo({ accion: 'reabrir' })}>Reabrir</Button>}
              </div>
            </div>
            <Row className="g-3">
              <Col md={3}><KpiCard etiqueta="Saldo según banco" valor={dinero(conc.saldoBanco)} icono="bi-bank" /></Col>
              <Col md={3}><KpiCard etiqueta="Saldo según libros" valor={dinero(conc.saldoLibros)} icono="bi-journal-text" /></Col>
              <Col md={3}><KpiCard etiqueta="Diferencia" valor={dinero(conc.diferencia)} icono="bi-plus-slash-minus" detalle={`${conc.partidasAbiertas.cantidad} partida(s) abierta(s)`} /></Col>
              <Col md={3}><KpiCard etiqueta="Sin conciliar" valor={conc.movimientos.pendientes} icono="bi-exclamation-triangle" detalle={`${conc.movimientos.conciliados} de ${conc.movimientos.total} conciliados`} /></Col>
            </Row>
            {conc.bloqueos.length > 0 && <Alert variant="warning" className="mt-3 mb-0"><strong>Para enviar a revisión:</strong> {conc.bloqueos.join('. ')}.</Alert>}
            {conc.motivoDevolucion && <Alert variant="info" className="mt-3 mb-0">Motivo de la última devolución o reapertura: {conc.motivoDevolucion}</Alert>}
          </Card.Body></Card>

          {!bloqueada && perms.includes('crear') && (
            <Card className="mb-3"><Card.Body>
              <h3 className="h6">Importar extracto bancario (Excel o CSV)</h3>
              <Form aria-label="Importar extracto" className="row g-2" onSubmit={(e) => void importar(e)}>
                <Col md={4}><Form.Label htmlFor="ex-arch">Archivo</Form.Label><Form.Control id="ex-arch" name="archivo" type="file" accept=".xlsx,.xls,.csv" /></Col>
                <Col md={3}><Form.Label htmlFor="ex-si">Saldo inicial del extracto</Form.Label><Form.Control id="ex-si" name="saldoInicial" required inputMode="decimal" /></Col>
                <Col md={3}><Form.Label htmlFor="ex-sf">Saldo final del extracto</Form.Label><Form.Control id="ex-sf" name="saldoFinal" required inputMode="decimal" /></Col>
                <Col md="auto" className="align-self-end"><Button type="submit">Importar</Button></Col>
              </Form>
              <p className="text-body-secondary small mt-2 mb-0">Columnas: Fecha, Descripción, Referencia (opcional) y Valor, o bien Débito y Crédito. Las filas duplicadas se omiten y las inválidas se informan.</p>
              {resultado && <Alert variant="info" className="mt-2 mb-0">{resultado}</Alert>}
            </Card.Body></Card>
          )}

          <div className="d-flex justify-content-between align-items-center mb-2">
            <h3 className="h6 mb-0">Movimientos del extracto</h3>
            {!bloqueada && perms.includes('crear') && <Button size="sm" variant="outline-primary" onClick={() => void tesoreriaApi.automatica(cuentaId, periodo).then(async (r) => { onAviso(`Conciliación automática: ${r.cruzados} cruzado(s) de ${r.evaluados}.`); await refrescar(); }).catch((e) => onError(mensajeError(e)))}>Conciliar automáticamente</Button>}
          </div>
          {movs.data?.length ? (
            <Table responsive hover aria-label="Movimientos">
              <thead><tr><th>Fecha</th><th>Descripción</th><th>Referencia</th><th className="text-end">Valor</th><th>Estado</th><th /></tr></thead>
              <tbody>{movs.data.map((m) => (
                <tr key={m.id}>
                  <td>{fecha(m.fecha)}</td><td>{m.descripcion}</td><td>{m.referencia ?? '—'}</td><td className="text-end">{dinero(m.valor)}</td>
                  <td><Estado valor={m.estado} etiquetas={ETIQUETA_ESTADO_MOV} />{m.vinculo && <span className="text-body-secondary small"> {ETIQUETA_ORIGEN[m.vinculo.tipoOrigen]}{m.vinculo.automatico ? ' (auto)' : ''}</span>}</td>
                  <td className="text-nowrap">
                    {!bloqueada && m.estado !== 'CONCILIADO' && perms.includes('crear') && <Button size="sm" variant="outline-primary" className="me-1" onClick={() => setCruzar(m)}>Cruzar</Button>}
                    {!bloqueada && m.vinculo && perms.includes('aprobar') && <Button size="sm" variant="outline-danger" onClick={() => setDeshacerId(m.vinculo!.id)}>Deshacer</Button>}
                  </td>
                </tr>
              ))}</tbody>
            </Table>
          ) : <EstadoVacio icono="bi-card-list" titulo="Sin movimientos">Importe el extracto del período para empezar a conciliar.</EstadoVacio>}
        </>
      )}

      {cruzar && <ModalCruce movimiento={cruzar} cuentaId={cuentaId} onCerrar={() => setCruzar(null)} onHecho={async (m) => { setCruzar(null); onAviso(m); await refrescar(); }} onError={onError} />}
      <ModalMotivo abierto={!!deshacerId} titulo="Deshacer cruce" onCerrar={() => setDeshacerId(null)} onConfirmar={(mt) => { const id = deshacerId!; setDeshacerId(null); void intentar(() => tesoreriaApi.deshacer(id, mt), 'Cruce deshecho.'); }} />
      <ModalMotivo abierto={!!motivo} titulo={motivo?.accion === 'reabrir' ? 'Reabrir período' : 'Devolver conciliación'} onCerrar={() => setMotivo(null)} onConfirmar={(mt) => { const a = motivo!.accion; setMotivo(null); void intentar(() => tesoreriaApi.accion(conc!.id, a, mt), a === 'reabrir' ? 'Conciliación reabierta.' : 'Conciliación devuelta.'); }} />
    </>
  );
}

function ModalMotivo({ abierto, titulo, onCerrar, onConfirmar }: { abierto: boolean; titulo: string; onCerrar: () => void; onConfirmar: (m: string) => void }) {
  const [texto, setTexto] = useState('');
  return (
    <Modal show={abierto} onHide={onCerrar} centered animation={import.meta.env.MODE !== 'test'}>
      <Modal.Header closeButton closeLabel="Cerrar"><Modal.Title as="h2" className="h5">{titulo}</Modal.Title></Modal.Header>
      <Modal.Body><Form.Label htmlFor="motivo-t">Motivo</Form.Label><Form.Control id="motivo-t" as="textarea" rows={3} value={texto} onChange={(e) => setTexto(e.target.value)} /></Modal.Body>
      <Modal.Footer><Button variant="secondary" onClick={onCerrar}>Cancelar</Button><Button disabled={texto.trim().length < 3} onClick={() => { onConfirmar(texto.trim()); setTexto(''); }}>Confirmar</Button></Modal.Footer>
    </Modal>
  );
}

function ModalCruce({ movimiento, cuentaId, onCerrar, onHecho, onError }: { movimiento: Movimiento; cuentaId: string; onCerrar: () => void; onHecho: (m: string) => void; onError: (m: string) => void }) {
  const cand = useQuery({ queryKey: ['tesoreria', 'candidatos', movimiento.id], queryFn: () => tesoreriaApi.candidatos(movimiento.id) });
  const [nota, setNota] = useState('');
  const [partida, setPartida] = useState('');
  const intentar = async (fn: () => Promise<unknown>, msg: string) => { try { await fn(); onHecho(msg); } catch (e) { onError(mensajeError(e)); } };
  return (
    <Modal show onHide={onCerrar} centered size="lg" animation={import.meta.env.MODE !== 'test'}>
      <Modal.Header closeButton closeLabel="Cerrar"><Modal.Title as="h2" className="h5">Cruzar movimiento · {dinero(movimiento.valor)}</Modal.Title></Modal.Header>
      <Modal.Body>
        <p className="text-body-secondary">{movimiento.descripcion} · {fecha(movimiento.fecha)}</p>
        <h3 className="h6">{cand.data?.tipo === 'GASTO' ? 'Egresos ejecutados con el mismo valor' : 'Recaudos verificados con el mismo valor'}</h3>
        {cand.data?.items.length ? (
          <Table size="sm" aria-label="Candidatos"><tbody>{cand.data.items.map((c) => (
            <tr key={c.id}><td>{c.etiqueta}</td><td>{fecha(c.fecha)}</td><td>{c.detalle}</td><td className="text-end">{dinero(c.valor)}</td><td><Button size="sm" onClick={() => void intentar(() => tesoreriaApi.vincular(movimiento.id, { tipoOrigen: cand.data!.tipo, origenId: c.id }), 'Movimiento conciliado.')}>Cruzar</Button></td></tr>
          ))}</tbody></Table>
        ) : <p className="text-body-secondary">No hay candidatos sin cruzar con ese valor en ±30 días.</p>}
        <hr />
        <Form.Label htmlFor="nota-manual">Cruce manual o partida pendiente (explique el motivo)</Form.Label>
        <Form.Control id="nota-manual" as="textarea" rows={2} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Ej.: gravamen financiero 4x1000 del mes" />
        <div className="d-flex flex-wrap gap-2 mt-2">
          <Button variant="outline-primary" disabled={nota.trim().length < 10} onClick={() => void intentar(() => tesoreriaApi.vincular(movimiento.id, { tipoOrigen: 'MANUAL', nota: nota.trim() }), 'Movimiento conciliado manualmente.')}>Conciliar manualmente</Button>
          <Combo aria-label="Tipo de partida" value={partida} onChange={(e) => setPartida(e.target.value)} style={{ maxWidth: 280 }}>
            <option value="">Dejar como partida pendiente…</option>
            {Object.entries(ETIQUETA_TIPO_PARTIDA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Combo>
          <Button variant="outline-warning" disabled={!partida || nota.trim().length < 3} onClick={() => void intentar(() => tesoreriaApi.crearPartida({ cuentaId, movimientoId: movimiento.id, tipo: partida, descripcion: nota.trim() }), 'Partida pendiente registrada.')}>Registrar partida</Button>
        </div>
      </Modal.Body>
    </Modal>
  );
}

function Partidas({ llave, cuentas, perms, onError, onAviso }: { llave: readonly unknown[]; cuentas: { id: string; nombre: string }[]; perms: readonly string[]; onError: (m: string) => void; onAviso: (m: string) => void }) {
  const qc = useQueryClient();
  const [estado, setEstado] = useState('ABIERTA');
  const [resolver, setResolver] = useState<string | null>(null);
  const q = useQuery({ queryKey: [...llave, 'partidas', estado], queryFn: () => tesoreriaApi.partidas({ estado }) });
  const nombre = (id: string) => cuentas.find((c) => c.id === id)?.nombre ?? '—';
  return (
    <>
      <Row className="g-2 mb-3"><Col md={3}><Combo aria-label="Estado de la partida" value={estado} onChange={(e) => setEstado(e.target.value)}><option value="ABIERTA">Abiertas</option><option value="RESUELTA">Resueltas</option><option value="">Todas</option></Combo></Col></Row>
      {q.data?.length ? (
        <Table responsive hover aria-label="Partidas pendientes">
          <thead><tr><th>Código</th><th>Cuenta</th><th>Tipo</th><th>Descripción</th><th className="text-end">Valor</th><th>Fecha</th><th>Estado</th><th /></tr></thead>
          <tbody>{q.data.map((p) => (
            <tr key={p.id}><td>{p.codigo}</td><td>{nombre(p.cuentaId)}</td><td>{ETIQUETA_TIPO_PARTIDA[p.tipo]}</td><td>{p.descripcion}{p.resolucion && <div className="small text-body-secondary">Resolución: {p.resolucion}</div>}</td><td className="text-end">{dinero(p.valor)}</td><td>{fecha(p.fecha)}</td><td>{p.estado === 'ABIERTA' ? 'Abierta' : 'Resuelta'}</td>
              <td>{p.estado === 'ABIERTA' && perms.includes('editar') && <Button size="sm" variant="outline-primary" onClick={() => setResolver(p.id)}>Resolver</Button>}</td></tr>
          ))}</tbody>
        </Table>
      ) : <EstadoVacio icono="bi-check2-circle" titulo="Sin partidas">No hay partidas pendientes con este filtro.</EstadoVacio>}
      <ModalMotivo abierto={!!resolver} titulo="Resolver partida" onCerrar={() => setResolver(null)} onConfirmar={(m) => { const id = resolver!; setResolver(null); void tesoreriaApi.resolverPartida(id, m).then(async () => { onError(''); onAviso('Partida resuelta.'); await qc.invalidateQueries({ queryKey: llave }); }).catch((e) => onError(mensajeError(e))); }} />
    </>
  );
}
