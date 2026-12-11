import { ETIQUETA_CRITICIDAD, type Criticidad } from '@zulu/shared';
import Alert from 'react-bootstrap/Alert';
import Badge from 'react-bootstrap/Badge';
import Button from 'react-bootstrap/Button';
import Placeholder from 'react-bootstrap/Placeholder';
import { textoError } from './auditoriaFormato';

const ICONO: Record<Criticidad, string> = {
  INFORMATIVO: 'bi-info-circle',
  BAJO: 'bi-arrow-down-circle',
  MEDIO: 'bi-exclamation-circle',
  ALTO: 'bi-exclamation-triangle',
  CRITICO: 'bi-exclamation-octagon',
};

const CLASE: Record<Criticidad, string> = {
  INFORMATIVO: 'bg-secondary-subtle text-secondary-emphasis',
  BAJO: 'bg-info-subtle text-info-emphasis',
  MEDIO: 'bg-warning-subtle text-warning-emphasis',
  ALTO: 'bg-danger-subtle text-danger-emphasis',
  CRITICO: 'bg-danger text-white',
};

/** Criticidad siempre con texto e ícono; el color solo refuerza. */
export function CriticidadBadge({ criticidad }: { criticidad: Criticidad }) {
  return (
    <Badge bg="" className={`d-inline-flex align-items-center gap-1 ${CLASE[criticidad]}`}>
      <i className={`bi ${ICONO[criticidad]}`} aria-hidden="true" />
      {ETIQUETA_CRITICIDAD[criticidad]}
    </Badge>
  );
}

export function ErrorConReintento({ error, alReintentar }: { error: unknown; alReintentar: () => void }) {
  return (
    <Alert variant="danger" className="d-flex flex-wrap align-items-center justify-content-between gap-2">
      <span>{textoError(error)}</span>
      <Button size="sm" variant="outline-danger" onClick={alReintentar}>
        Reintentar
      </Button>
    </Alert>
  );
}

export function Esqueleto({ filas = 4 }: { filas?: number }) {
  return (
    <div aria-busy="true" aria-live="polite">
      <span className="visually-hidden">Cargando…</span>
      {Array.from({ length: filas }, (_, i) => (
        <Placeholder key={i} as="div" animation="glow" className="mb-2">
          <Placeholder xs={12} className="rounded py-3" />
        </Placeholder>
      ))}
    </div>
  );
}
