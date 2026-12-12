import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import Col from 'react-bootstrap/Col';
import Row from 'react-bootstrap/Row';
import Form from 'react-bootstrap/Form';
import { ErrorApi } from '@/api/cliente';
import { multicondominioApi, type DatosPerfil, type PerfilCopropiedad } from '@/api/multicondominio';
import { PageHeader } from '@/componentes/dashboard/PageHeader';
import { Alerta, Boton, Campo, Etiqueta, Tarjeta } from '@/componentes/ui';
import { useTitulo } from '@/componentes/useTitulo';
import { useSesion } from '@/sesion/useSesion';

/** Tope del logo (la API acepta ~150 KB en base64). */
const LOGO_MAX_BYTES = 110 * 1024;

export function PerfilCopropiedadPagina() {
  useTitulo('Perfil de la copropiedad');
  const { condominioActivo } = useSesion();
  const consulta = useQuery({
    queryKey: ['multicondominio', 'perfil', condominioActivo?.condominioId],
    queryFn: multicondominioApi.perfil,
  });
  const puedeEditar = condominioActivo?.rol === 'ADMINISTRADOR';

  return (
    <>
      <PageHeader
        titulo="Perfil de la copropiedad"
        descripcion="Datos de contacto e identidad visual que usan los documentos y las pantallas de esta copropiedad."
      />
      {consulta.isPending ? (
        <p role="status" className="text-body-secondary">
          Cargando perfil…
        </p>
      ) : consulta.isError ? (
        <Alerta tono="error">No se pudo cargar el perfil de la copropiedad.</Alerta>
      ) : (
        <FormPerfil key={consulta.data.id} perfil={consulta.data} puedeEditar={puedeEditar} />
      )}
    </>
  );
}

function FormPerfil({ perfil, puedeEditar }: { perfil: PerfilCopropiedad; puedeEditar: boolean }) {
  const qc = useQueryClient();
  const [valores, setValores] = useState({
    direccion: perfil.direccion ?? '',
    ciudad: perfil.ciudad ?? '',
    representanteLegal: perfil.representanteLegal ?? '',
    telefono: perfil.telefono ?? '',
    correoContacto: perfil.correoContacto ?? '',
    colorPrimario: perfil.colorPrimario ?? '',
    membrete: perfil.membrete ?? '',
  });
  const [logo, setLogo] = useState(perfil.logoData ?? '');
  const [errorLogo, setErrorLogo] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [error, setError] = useState<ErrorApi | null>(null);
  const guardar = useMutation({ mutationFn: multicondominioApi.actualizarPerfil });
  const cambia = (campo: keyof typeof valores) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setValores((v) => ({ ...v, [campo]: e.target.value }));

  function elegirLogo(e: ChangeEvent<HTMLInputElement>) {
    setErrorLogo(null);
    const archivo = e.target.files?.[0];
    if (!archivo) return;
    if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(archivo.type)) {
      setErrorLogo('El logo debe ser PNG, JPG, WebP o SVG.');
      return;
    }
    if (archivo.size > LOGO_MAX_BYTES) {
      setErrorLogo('El logo supera los 100 KB. Use una imagen más liviana.');
      return;
    }
    const lector = new FileReader();
    lector.onload = () => setLogo(String(lector.result));
    lector.readAsDataURL(archivo);
  }

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setAviso(null);
    const datos: DatosPerfil = { ...valores, logoData: logo };
    try {
      await guardar.mutateAsync(datos);
      setAviso('Perfil actualizado.');
      void qc.invalidateQueries({ queryKey: ['multicondominio'] });
    } catch (err) {
      setError(err instanceof ErrorApi ? err : new ErrorApi(0, 'No se pudo guardar el perfil.'));
    }
  }

  const solo = !puedeEditar;
  return (
    <Tarjeta>
      <div className="d-flex align-items-center gap-3 mb-3">
        {logo ? (
          <img src={logo} alt={`Logo de ${perfil.razonSocial}`} style={{ maxHeight: 56, maxWidth: 160 }} />
        ) : (
          <i className="bi bi-buildings fs-1 text-body-secondary" aria-hidden="true" />
        )}
        <div>
          <h2 className="h5 mb-0">{perfil.razonSocial}</h2>
          <p className="mb-0 text-body-secondary small">
            NIT {perfil.nit} · <Etiqueta tono={perfil.estado === 'ACTIVO' ? 'ok' : 'aviso'}>{perfil.estado === 'ACTIVO' ? 'Activa' : 'Inactiva'}</Etiqueta>
          </p>
        </div>
      </div>
      {solo && (
        <Alerta tono="info" className="mb-3">
          Solo el administrador de la copropiedad puede modificar estos datos.
        </Alerta>
      )}
      {aviso && (
        <Alerta tono="ok" className="mb-3">
          {aviso}
        </Alerta>
      )}
      {error && !error.errores && (
        <Alerta tono="error" className="mb-3">
          {error.message}
        </Alerta>
      )}
      <Form onSubmit={enviar} noValidate>
        <fieldset disabled={solo || guardar.isPending} className="border-0 p-0 m-0">
          <Row className="g-3">
            <Col md={8}>
              <Campo etiqueta="Dirección" value={valores.direccion} onChange={cambia('direccion')} error={error?.deCampo('direccion')} />
            </Col>
            <Col md={4}>
              <Campo etiqueta="Ciudad" value={valores.ciudad} onChange={cambia('ciudad')} error={error?.deCampo('ciudad')} />
            </Col>
            <Col md={6}>
              <Campo etiqueta="Representante legal" value={valores.representanteLegal} onChange={cambia('representanteLegal')} error={error?.deCampo('representanteLegal')} />
            </Col>
            <Col md={3}>
              <Campo etiqueta="Teléfono" type="tel" value={valores.telefono} onChange={cambia('telefono')} error={error?.deCampo('telefono')} />
            </Col>
            <Col md={3}>
              <Campo etiqueta="Correo de contacto" type="email" value={valores.correoContacto} onChange={cambia('correoContacto')} error={error?.deCampo('correoContacto')} />
            </Col>
            <Col md={4}>
              <Campo
                etiqueta="Color principal"
                placeholder="#0b2e1a"
                value={valores.colorPrimario}
                onChange={cambia('colorPrimario')}
                error={error?.deCampo('colorPrimario')}
                ayuda="Formato #RRGGBB"
              />
            </Col>
            <Col md={8}>
              <Form.Group controlId="logo-copropiedad">
                <Form.Label>Logo</Form.Label>
                <Form.Control type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={elegirLogo} isInvalid={!!errorLogo || !!error?.deCampo('logoData')} />
                <Form.Text className="d-block">PNG, JPG, WebP o SVG de hasta 100 KB.</Form.Text>
                {(errorLogo || error?.deCampo('logoData')) && (
                  <Form.Control.Feedback type="invalid">{errorLogo ?? error?.deCampo('logoData')}</Form.Control.Feedback>
                )}
                {logo && puedeEditar && (
                  <Boton variante="secundario" type="button" className="mt-2" onClick={() => setLogo('')}>
                    Quitar logo
                  </Boton>
                )}
              </Form.Group>
            </Col>
            <Col xs={12}>
              <Form.Group controlId="membrete-copropiedad">
                <Form.Label>Membrete de documentos</Form.Label>
                <Form.Control as="textarea" rows={2} value={valores.membrete} onChange={cambia('membrete')} />
                <Form.Text>Texto que encabeza los documentos de esta copropiedad.</Form.Text>
              </Form.Group>
            </Col>
          </Row>
          {puedeEditar && (
            <div className="mt-4">
              <Boton type="submit" cargando={guardar.isPending}>
                Guardar perfil
              </Boton>
            </div>
          )}
        </fieldset>
      </Form>
    </Tarjeta>
  );
}
