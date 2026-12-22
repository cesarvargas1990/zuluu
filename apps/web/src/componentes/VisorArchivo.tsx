import { useEffect, useState } from 'react';
import Button from 'react-bootstrap/Button';
import Modal from 'react-bootstrap/Modal';

import { tipoDe } from './archivo';

/**
 * Botón «Ver» que abre el archivo en una ventana dentro de la página, sin descargarlo.
 * Solo aparece para imágenes y PDF. `cargar` entrega el archivo cuando se pulsa.
 */
export function BotonVer({
  nombre,
  cargar,
  className,
}: {
  nombre: string;
  cargar: () => Promise<Blob>;
  className?: string;
}) {
  const [abierto, setAbierto] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const tipo = tipoDe(nombre);

  useEffect(() => {
    if (!abierto) return;
    let activo = true;
    let creada: string | null = null;
    setUrl(null);
    setError(null);
    cargar()
      .then((b) => {
        if (!activo) return;
        creada = URL.createObjectURL(new Blob([b], { type: tipo }));
        setUrl(creada);
      })
      .catch(() => activo && setError('No se pudo abrir el archivo. Intente descargarlo.'));
    return () => {
      activo = false;
      if (creada) URL.revokeObjectURL(creada);
    };
    // `cargar` cambia en cada render del padre; solo importa al abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto]);

  if (!tipo) return null;
  return (
    <>
      <Button
        size="sm"
        variant="outline-primary"
        className={className}
        aria-label={`Ver ${nombre}`}
        onClick={() => setAbierto(true)}
      >
        Ver
      </Button>
      <Modal
        show={abierto}
        onHide={() => setAbierto(false)}
        centered
        size="xl"
        animation={import.meta.env.MODE !== 'test'}
        aria-labelledby="visor-titulo"
      >
        <Modal.Header closeButton closeLabel="Cerrar">
          <Modal.Title as="h2" id="visor-titulo" className="h5 text-break">
            {nombre}
          </Modal.Title>
        </Modal.Header>
        <Modal.Body>
          {!url && !error && <p role="status">Cargando archivo…</p>}
          {error && <p role="alert" className="text-danger">{error}</p>}
          {url &&
            (tipo.startsWith('image/') ? (
              <img src={url} alt={nombre} className="img-fluid d-block mx-auto" style={{ maxHeight: '75vh' }} />
            ) : (
              <iframe src={url} title={nombre} className="w-100 border rounded" style={{ height: '75vh' }} />
            ))}
        </Modal.Body>
        <Modal.Footer>
          {url && (
            <a className="btn btn-outline-secondary" href={url} target="_blank" rel="noreferrer">
              Abrir en otra pestaña
            </a>
          )}
          <Button variant="secondary" onClick={() => setAbierto(false)}>
            Cerrar
          </Button>
        </Modal.Footer>
      </Modal>
    </>
  );
}
