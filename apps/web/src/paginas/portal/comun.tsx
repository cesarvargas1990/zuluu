import Form from 'react-bootstrap/Form';
import { NOMBRE_PERFIL_PORTAL } from '@zulu/shared';
import type { UnidadPortal } from '@/api/portal';
import { Combo } from '@/componentes/Combo';
import { Alerta } from '@/componentes/ui';

export function SelectorUnidad({
  unidades,
  valor,
  alCambiar,
}: {
  unidades: UnidadPortal[];
  valor: string;
  alCambiar: (id: string) => void;
}) {
  if (unidades.length <= 1) return null;
  return (
    <Form.Group controlId="unidad-portal" className="mb-3" style={{ maxWidth: 360 }}>
      <Form.Label>Unidad</Form.Label>
      <Combo value={valor} onChange={(e) => alCambiar(e.target.value)}>
        {unidades.map((u) => (
          <option key={u.unidadId} value={u.unidadId}>
            {u.codigo} · {NOMBRE_PERFIL_PORTAL[u.perfil]}
          </option>
        ))}
      </Combo>
    </Form.Group>
  );
}

/** Mensaje cuando el perfil de la persona no habilita esta sección en ninguna de sus unidades. */
export function SinAcceso() {
  return (
    <Alerta tono="info">
      Su perfil no tiene habilitada esta sección. Si la necesita, solicítela a la Administración.
    </Alerta>
  );
}
