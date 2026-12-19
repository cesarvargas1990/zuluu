import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import Card from 'react-bootstrap/Card';
import Col from 'react-bootstrap/Col';
import Form from 'react-bootstrap/Form';
import Row from 'react-bootstrap/Row';
import Table from 'react-bootstrap/Table';
import { ErrorApi } from '@/api/cliente';
import { portalApi } from '@/api/portal';
import { Combo } from '@/componentes/Combo';
import { EstadoVacio } from '@/componentes/dashboard/EstadoVacio';
import { KpiCard } from '@/componentes/dashboard/KpiCard';
import { PageHeader } from '@/componentes/dashboard/PageHeader';
import { Alerta, Boton, Campo, Etiqueta, Tarjeta } from '@/componentes/ui';
import { useTitulo } from '@/componentes/useTitulo';
import { dinero, fecha, hoy, nombreMes } from '@/paginas/recaudos/formato';
import { SelectorUnidad, SinAcceso } from './comun';
import { urlPagoAval } from './pagoAval';
import { useUnidadPortal } from './usePortal';
import { CONCEPTO, ESTADO_PAGO, MEDIO } from './etiquetas';

const TONO_PAGO = { PENDIENTE: 'aviso', VERIFICADO: 'ok', OBSERVADO: 'error', ANULADO: 'info' } as const;

export function PortalCuenta() {
  useTitulo('Estado de cuenta');
  const { yo, unidades, unidadId, setUnidadId } = useUnidadPortal('estado_cuenta');
  const cuenta = useQuery({
    queryKey: ['portal', 'cuenta', unidadId],
    queryFn: () => portalApi.estadoCuenta(unidadId),
    enabled: !!unidadId,
  });
  const pagos = useQuery({
    queryKey: ['portal', 'pagos', unidadId],
    queryFn: () => portalApi.pagos(unidadId),
    enabled: !!unidadId,
  });
  const meses = useQuery({
    queryKey: ['portal', 'meses', unidadId],
    queryFn: () => portalApi.meses(unidadId),
    enabled: !!unidadId,
  });
  const puedeReportar = unidades.find((u) => u.unidadId === unidadId)?.capacidades.includes('reportar_pago');
  const [reportando, setReportando] = useState<string | null>(null);

  if (yo.isPending) return <p role="status">Cargando…</p>;
  if (unidades.length === 0) return <SinAcceso />;

  return (
    <>
      <PageHeader
        titulo="Estado de cuenta"
        descripcion="Obligaciones, pagos y saldos de su unidad, al día de hoy."
        acciones={
          <>
            {yo.data?.enlacePago && (
              <a
                className="btn btn-primary"
                href={urlPagoAval(yo.data.enlacePago, unidades.find((u) => u.unidadId === unidadId)?.codigo, cuenta.data?.totales.vencido)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <i className="bi bi-credit-card me-2" aria-hidden="true" />
                Pagar en línea
                <span className="visually-hidden"> (se abre en una pestaña nueva)</span>
              </a>
            )}
            <Boton variante="secundario" onClick={() => window.print()}>
              <i className="bi bi-printer me-2" aria-hidden="true" />
              Imprimir
            </Boton>
          </>
        }
      />
      <SelectorUnidad unidades={unidades} valor={unidadId} alCambiar={setUnidadId} />
      {yo.data?.enlacePago && (
        <p className="small text-body-secondary">
          «Pagar en línea» abre la pasarela con su unidad{Number(cuenta.data?.totales.vencido) > 0 ? ` y el valor vencido (${dinero(cuenta.data!.totales.vencido)})` : ''} ya escritos. Al terminar, suba el comprobante en el mes que pagó.
        </p>
      )}
      {reportando && (
        <FormPago
          key={`${unidadId}-${reportando}`}
          unidadId={unidadId}
          periodo={reportando}
          medios={yo.data?.mediosPago ?? []}
          onCerrar={() => setReportando(null)}
        />
      )}
      <h2 className="h5 mb-1">Comprobantes por mes</h2>
      <p className="text-body-secondary">Suba el comprobante en el mes que está pagando. La Administración lo verifica antes de descontarlo del saldo.</p>
      <Card className="mb-4">
        {meses.isPending ? (
          <p role="status" className="p-3 mb-0 text-body-secondary">Cargando meses…</p>
        ) : meses.isError ? (
          <div className="p-3"><Alerta tono="error">No se pudieron cargar los meses.</Alerta></div>
        ) : (
          <Table responsive className="align-middle mb-0">
            <caption className="visually-hidden">Comprobantes de pago por mes</caption>
            <thead className="table-light">
              <tr>
                <th scope="col" className="ps-4">Mes</th>
                <th scope="col" className="text-end">Cuota</th>
                <th scope="col" className="text-end">Saldo</th>
                <th scope="col">Comprobantes</th>
                <th scope="col" className="pe-4"><span className="visually-hidden">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              {meses.data.map((m) => (
                <tr key={m.periodo}>
                  <th scope="row" className="ps-4 fw-semibold">{nombreMes(m.periodo)}</th>
                  <td className="text-end tabular">{m.cuota ? dinero(m.cuota.valor) : '—'}</td>
                  <td className="text-end tabular">
                    {m.cuota ? dinero(m.cuota.saldo) : '—'}
                    {m.cuota?.vencida && <span className="d-block"><Etiqueta tono="error">Vencida</Etiqueta></span>}
                  </td>
                  <td>
                    {m.comprobantes.length === 0 ? (
                      <span className="text-body-secondary">Sin comprobante</span>
                    ) : (
                      <ul className="list-unstyled mb-0">
                        {m.comprobantes.map((p) => (
                          <li key={p.id} className="mb-1">
                            <Etiqueta tono={TONO_PAGO[p.estado]}>{ESTADO_PAGO[p.estado]}</Etiqueta>{' '}
                            <span className="small">{dinero(p.valor)} · {fecha(p.fechaPago)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                  <td className="pe-4 text-end">
                    {puedeReportar && (
                      <Boton variante="secundario" aria-label={`Subir comprobante de ${nombreMes(m.periodo)}`} onClick={() => setReportando(m.periodo)}>
                        <i className="bi bi-upload me-2" aria-hidden="true" />
                        Subir comprobante
                      </Boton>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      {cuenta.isPending ? (
        <p role="status" className="text-body-secondary">
          Cargando estado de cuenta…
        </p>
      ) : cuenta.isError ? (
        <Alerta tono="error">No se pudo cargar el estado de cuenta.</Alerta>
      ) : (
        <>
          <Row className="g-3 mb-4">
            <Col sm={6} xl={3}>
              <KpiCard etiqueta="Saldo pendiente" valor={dinero(cuenta.data.totales.saldo)} icono="bi-wallet2" />
            </Col>
            <Col sm={6} xl={3}>
              <KpiCard etiqueta="Vencido" valor={dinero(cuenta.data.totales.vencido)} icono="bi-exclamation-triangle" />
            </Col>
            <Col sm={6} xl={3}>
              <KpiCard etiqueta="Saldo a favor" valor={dinero(cuenta.data.totales.saldoAFavor)} icono="bi-piggy-bank" />
            </Col>
            <Col sm={6} xl={3}>
              <KpiCard etiqueta="Pagos verificados" valor={dinero(cuenta.data.totales.pagos)} icono="bi-check2-circle" />
            </Col>
          </Row>
          {cuenta.data.pagosEnRevision.length > 0 && (
            <Alerta tono="info" className="mb-4">
              Tiene {cuenta.data.pagosEnRevision.length} pago(s) en revisión por {dinero(
                cuenta.data.pagosEnRevision.reduce((s, p) => s + Number(p.valor), 0),
              )}. No reducen el saldo hasta que la Administración los verifique.
            </Alerta>
          )}
          <h2 className="h5 mb-3">Obligaciones</h2>
          <Card className="mb-4">
            {cuenta.data.obligaciones.length === 0 ? (
              <EstadoVacio icono="bi-receipt" titulo="Sin obligaciones">
                No hay cuotas registradas para esta unidad.
              </EstadoVacio>
            ) : (
              <Table responsive className="align-middle mb-0">
                <caption className="visually-hidden">Obligaciones de la unidad</caption>
                <thead className="table-light">
                  <tr>
                    <th scope="col" className="ps-4">Concepto</th>
                    <th scope="col">Periodo</th>
                    <th scope="col">Vence</th>
                    <th scope="col" className="text-end">Valor</th>
                    <th scope="col" className="text-end">Saldo</th>
                    <th scope="col" className="pe-4">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {cuenta.data.obligaciones.map((o) => (
                    <tr key={o.id}>
                      <td className="ps-4">{CONCEPTO[o.concepto] ?? o.concepto}</td>
                      <td>{o.periodo}</td>
                      <td>{fecha(o.fechaVencimiento)}</td>
                      <td className="text-end tabular">{dinero(o.valor)}</td>
                      <td className="text-end tabular">{dinero(o.saldo)}</td>
                      <td className="pe-4">
                        {Number(o.saldo) <= 0 ? (
                          <Etiqueta tono="ok">Pagada</Etiqueta>
                        ) : o.vencida ? (
                          <Etiqueta tono="error">Vencida</Etiqueta>
                        ) : (
                          <Etiqueta tono="aviso">Pendiente</Etiqueta>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        </>
      )}
      <h2 className="h5 mb-3">Mis pagos</h2>
      <Card>
        {pagos.isPending ? (
          <p role="status" className="p-3 mb-0 text-body-secondary">Cargando pagos…</p>
        ) : (pagos.data ?? []).length === 0 ? (
          <EstadoVacio icono="bi-cash-coin" titulo="Sin pagos registrados">
            Cuando reporte o se registre un pago, aparecerá aquí con su estado.
          </EstadoVacio>
        ) : (
          <Table responsive className="align-middle mb-0">
            <caption className="visually-hidden">Pagos de la unidad</caption>
            <thead className="table-light">
              <tr>
                <th scope="col" className="ps-4">Recibo</th>
                <th scope="col">Mes</th>
                <th scope="col">Fecha</th>
                <th scope="col">Medio</th>
                <th scope="col">Referencia</th>
                <th scope="col" className="text-end">Valor</th>
                <th scope="col" className="pe-4">Estado</th>
              </tr>
            </thead>
            <tbody>
              {pagos.data!.map((p) => (
                <tr key={p.id}>
                  <td className="ps-4 tabular">{p.numeroVisible}</td>
                  <td>{p.periodo ? nombreMes(p.periodo) : '—'}</td>
                  <td>{fecha(p.fechaPago)}</td>
                  <td>{MEDIO[p.medio] ?? p.medio}</td>
                  <td>{p.referencia ?? '—'}</td>
                  <td className="text-end tabular">{dinero(p.valor)}</td>
                  <td className="pe-4">
                    <Etiqueta tono={TONO_PAGO[p.estado]}>{ESTADO_PAGO[p.estado]}</Etiqueta>
                    {p.observacionVerificacion && (
                      <span className="d-block small text-body-secondary">{p.observacionVerificacion}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}

function FormPago({
  unidadId,
  periodo,
  medios,
  onCerrar,
}: {
  unidadId: string;
  periodo: string;
  medios: { nombre: string; instrucciones: string }[];
  onCerrar: () => void;
}) {
  const qc = useQueryClient();
  const archivo = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<ErrorApi | null>(null);
  const [medio, setMedio] = useState('TRANSFERENCIA');
  const [listo, setListo] = useState(false);
  const enviar = useMutation({
    mutationFn: (d: { fechaPago: string; valor: string; referencia: string; banco: string; observacion: string; comprobante: File }) =>
      portalApi.reportarPago(
        { unidadId, periodo, fechaPago: d.fechaPago, valor: d.valor, medio, referencia: d.referencia, banco: d.banco, observacion: d.observacion },
        d.comprobante,
      ),
  });

  async function alEnviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    // El formulario se lee antes de lanzar la mutación (dentro del callback ya estaría vacío).
    const f = new FormData(e.currentTarget);
    const datos = {
      fechaPago: String(f.get('fechaPago') ?? ''),
      valor: String(f.get('valor') ?? ''),
      referencia: String(f.get('referencia') ?? ''),
      banco: String(f.get('banco') ?? ''),
      observacion: String(f.get('observacion') ?? ''),
      comprobante: archivo.current?.files?.[0],
    };
    const { comprobante } = datos;
    if (!comprobante) {
      setError(new ErrorApi(0, 'Seleccione el comprobante.'));
      return;
    }
    try {
      await enviar.mutateAsync({ ...datos, comprobante });
      setListo(true);
      void qc.invalidateQueries({ queryKey: ['portal'] });
    } catch (err) {
      setError(err instanceof ErrorApi ? err : new ErrorApi(0, 'No se pudo reportar el pago.'));
    }
  }

  if (listo) {
    return (
      <Alerta tono="ok" className="mb-4">
        Recibimos su comprobante de {nombreMes(periodo)}. La Administración lo verificará.{' '}
        <Boton variante="secundario" onClick={onCerrar}>Cerrar</Boton>
      </Alerta>
    );
  }
  return (
    <Tarjeta className="mb-4">
      <h2 className="h5 mb-3">Subir comprobante de {nombreMes(periodo)}</h2>
      {medios.length > 0 && (
        <Alerta tono="info" className="mb-3">
          <strong>Medios de pago autorizados</strong>
          <ul className="mb-0 mt-1">
            {medios.map((m) => (
              <li key={m.nombre}>
                {m.nombre}: {m.instrucciones}
              </li>
            ))}
          </ul>
        </Alerta>
      )}
      {error && !error.errores && <Alerta tono="error" className="mb-3">{error.message}</Alerta>}
      <Form onSubmit={alEnviar} noValidate>
        <Row className="g-3">
          <Col md={4}>
            <Campo etiqueta="Fecha del pago" name="fechaPago" type="date" required max={hoy()} defaultValue={hoy()} error={error?.deCampo('fechaPago')} />
          </Col>
          <Col md={4}>
            <Campo etiqueta="Valor pagado" name="valor" inputMode="decimal" required placeholder="580.000" error={error?.deCampo('valor')} ayuda="Escríbalo como lo ve en el comprobante" />
          </Col>
          <Col md={4}>
            <Form.Group controlId="medio-pago">
              <Form.Label>Medio</Form.Label>
              <Combo value={medio} onChange={(e) => setMedio(e.target.value)}>
                {Object.entries(MEDIO).map(([v, t]) => (
                  <option key={v} value={v}>{t}</option>
                ))}
              </Combo>
            </Form.Group>
          </Col>
          <Col md={6}>
            <Campo etiqueta="Referencia o número de comprobante" name="referencia" error={error?.deCampo('referencia')} />
          </Col>
          <Col md={6}>
            <Campo etiqueta="Banco" name="banco" error={error?.deCampo('banco')} />
          </Col>
          <Col xs={12}>
            <Form.Group controlId="obs-pago">
              <Form.Label>Observaciones</Form.Label>
              <Form.Control as="textarea" name="observacion" rows={2} />
            </Form.Group>
          </Col>
          <Col xs={12}>
            <Form.Group controlId="comprobante-pago">
              <Form.Label>Comprobante (imagen o PDF, máximo 10 MB)</Form.Label>
              <Form.Control type="file" ref={archivo} accept="image/png,image/jpeg,application/pdf" />
            </Form.Group>
          </Col>
        </Row>
        <div className="d-flex gap-2 mt-4">
          <Boton type="submit" cargando={enviar.isPending}>Enviar comprobante</Boton>
          <Boton variante="secundario" type="button" onClick={onCerrar}>Cancelar</Boton>
        </div>
      </Form>
    </Tarjeta>
  );
}
