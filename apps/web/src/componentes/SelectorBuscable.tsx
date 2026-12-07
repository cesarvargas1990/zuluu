import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import Form from 'react-bootstrap/Form';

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

const normalizar = (t: string) =>
  t
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** Lista desplegable con buscador (patrón ARIA combobox con autocompletado de lista). */
export function SelectorBuscable({
  etiqueta,
  opciones,
  valor: valorExterno,
  alCambiar,
  textoVacio,
  required,
  name,
  id,
  className,
}: Props) {
  const generado = useId();
  const idCampo = id ?? generado;
  const idLista = `${idCampo}-lista`;
  const entrada = useRef<HTMLInputElement>(null);
  const [abierto, setAbierto] = useState(false);
  /** `null` mientras no se ha escrito: se muestra la selección y la lista completa. */
  const [consulta, setConsulta] = useState<string | null>(null);
  const [activa, setActiva] = useState(0);
  const [valorInterno, setValorInterno] = useState('');
  const valor = valorExterno ?? valorInterno;

  const seleccion = opciones.find((o) => o.valor === valor);
  const terminos = normalizar(consulta ?? '')
    .split(/\s+/)
    .filter(Boolean);
  const visibles = [
    ...(!required && !terminos.length ? [{ valor: '', texto: textoVacio }] : []),
    ...opciones.filter((o) => {
      const texto = normalizar(o.texto);
      return terminos.every((t) => texto.includes(t));
    }),
  ];

  useEffect(() => {
    entrada.current?.setCustomValidity(
      required && !seleccion ? 'Seleccione una opción de la lista' : '',
    );
  }, [required, seleccion]);

  useEffect(() => {
    if (abierto)
      document.getElementById(`${idLista}-${activa}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [abierto, activa, idLista]);

  function abrir() {
    if (abierto) return;
    setAbierto(true);
    setActiva(
      Math.max(
        0,
        visibles.findIndex((o) => o.valor === valor),
      ),
    );
  }

  function cerrar() {
    setAbierto(false);
    setConsulta(null);
  }

  function elegir(nuevo: string) {
    cerrar();
    if (nuevo === valor) return;
    setValorInterno(nuevo);
    alCambiar?.(nuevo);
  }

  function alTeclear(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!abierto) return abrir();
      const paso = e.key === 'ArrowDown' ? 1 : -1;
      setActiva((i) => (i + paso + visibles.length) % Math.max(1, visibles.length));
    } else if (e.key === 'Enter' && abierto) {
      e.preventDefault();
      const opcion = visibles[activa];
      if (opcion) elegir(opcion.valor);
    } else if (e.key === 'Escape' && abierto) {
      // Que no llegue al diálogo que contiene el campo: solo se cierra la lista.
      e.preventDefault();
      e.stopPropagation();
      cerrar();
    }
  }

  return (
    <Form.Group controlId={idCampo} className={className}>
      <Form.Label>{etiqueta}</Form.Label>
      <div className="position-relative">
        <Form.Control
          ref={entrada}
          className="form-select"
          role="combobox"
          aria-expanded={abierto}
          aria-controls={abierto ? idLista : undefined}
          aria-activedescendant={abierto && visibles[activa] ? `${idLista}-${activa}` : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          required={required}
          placeholder={textoVacio}
          value={consulta ?? seleccion?.texto ?? ''}
          onChange={(e) => {
            setConsulta(e.target.value);
            setAbierto(true);
            setActiva(0);
          }}
          onFocus={(e) => e.target.select()}
          onClick={abrir}
          onKeyDown={alTeclear}
          onBlur={() => {
            // Borrar el texto limpia la selección; un texto a medias se descarta.
            if (consulta === '') elegir('');
            else cerrar();
          }}
        />
        {abierto && (
          <div className="dropdown-menu show selector-buscable-menu">
            <div id={idLista} role="listbox" aria-label={`Opciones de ${etiqueta}`}>
              {visibles.map((o, i) => (
                <div
                  key={o.valor}
                  id={`${idLista}-${i}`}
                  role="option"
                  aria-selected={o.valor === valor}
                  className={`dropdown-item${i === activa ? ' active' : ''}`}
                  // Sin esto el campo pierde el foco antes de registrar el clic.
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseMove={() => setActiva(i)}
                  onClick={() => elegir(o.valor)}
                >
                  {o.texto}
                </div>
              ))}
            </div>
            {!visibles.length && (
              <div className="dropdown-item-text text-body-secondary" role="status">
                Sin coincidencias
              </div>
            )}
          </div>
        )}
      </div>
      {name && <input type="hidden" name={name} value={valor} />}
    </Form.Group>
  );
}
