import { useId } from 'react';
import Form from 'react-bootstrap/Form';
import { Combo } from './Combo';

export interface OpcionBuscable {
  valor: string;
  texto: string;
}

interface Props {
  etiqueta: string;
  opciones: OpcionBuscable[];
  /** Sin `valor`, el componente guarda la selección (formularios que leen `FormData`). */
  valor?: string;
  alCambiar?: (valor: string) => void;
  /** Texto cuando no hay selección. Si el campo no es obligatorio, también es la opción para limpiar. */
  textoVacio: string;
  required?: boolean;
  /** Incluye el valor elegido en el `FormData` del formulario. */
  name?: string;
  id?: string;
  className?: string;
}

/** `Combo` con etiqueta, para listas que vienen de datos. */
export function SelectorBuscable({
  etiqueta,
  opciones,
  valor,
  alCambiar,
  textoVacio,
  required,
  name,
  id,
  className,
}: Props) {
  const generado = useId();
  return (
    <Form.Group controlId={id ?? generado} className={className}>
      <Form.Label>{etiqueta}</Form.Label>
      <Combo
        name={name}
        required={required}
        value={valor}
        onChange={(e) => alCambiar?.(e.target.value)}
      >
        <option value="">{textoVacio}</option>
        {opciones.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.texto}
          </option>
        ))}
      </Combo>
    </Form.Group>
  );
}
