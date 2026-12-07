import {
  Children,
  Fragment,
  isValidElement,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react';
import Button from 'react-bootstrap/Button';
import Form from 'react-bootstrap/Form';
import Modal from 'react-bootstrap/Modal';

type Props = Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size'> & {
  size?: 'sm' | 'lg';
  isInvalid?: boolean;
};

interface Opcion {
  valor: string;
  texto: string;
  inactiva: boolean;
}

/** En celular, con más opciones que estas aparece el buscador. */
const SIN_BUSCADOR_HASTA = 7;
const CONSULTA_CELULAR = '(max-width: 767.98px)';
const sinAnimacion = import.meta.env.MODE === 'test';

const normalizar = (t: string) =>
  t
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

function textoDe(nodo: ReactNode): string {
  if (typeof nodo === 'string' || typeof nodo === 'number') return String(nodo);
  return Array.isArray(nodo) ? nodo.map(textoDe).join('') : '';
}

function leerOpciones(hijos: ReactNode): Opcion[] {
  return Children.toArray(hijos).flatMap((hijo) => {
    if (!isValidElement<{ value?: unknown; disabled?: boolean; children?: ReactNode }>(hijo))
      return [];
    if (hijo.type === Fragment) return leerOpciones(hijo.props.children);
    const texto = textoDe(hijo.props.children);
    return [{ valor: String(hijo.props.value ?? texto), texto, inactiva: !!hijo.props.disabled }];
  });
}

function useEsCelular() {
  return useSyncExternalStore(
    (avisar) => {
      const consulta = window.matchMedia(CONSULTA_CELULAR);
      consulta.addEventListener('change', avisar);
      return () => consulta.removeEventListener('change', avisar);
    },
    () => window.matchMedia(CONSULTA_CELULAR).matches,
  );
}

/**
 * Reemplazo de `Form.Select` con buscador: mismas propiedades y los mismos `<option>` como hijos.
 * Conserva un `<select>` nativo oculto, que aporta `FormData`, `reset` y el evento `change`.
 */
export function Combo({
  children,
  value,
  defaultValue,
  onChange,
  multiple,
  name,
  form,
  required,
  disabled,
  id,
  className,
  style,
  size,
  isInvalid,
  autoFocus,
  onBlur,
  ...aria
}: Props) {
  const idLista = `${useId()}-lista`;
  const entrada = useRef<HTMLInputElement>(null);
  const nativo = useRef<HTMLSelectElement>(null);
  const celular = useEsCelular();
  const [abierto, setAbierto] = useState(false);
  /** `null` mientras no se ha escrito: se muestra la selección y la lista completa. */
  const [consulta, setConsulta] = useState<string | null>(null);
  const [activa, setActiva] = useState(0);
  const [interno, setInterno] = useState<string | string[] | null>(null);
  const [titulo, setTitulo] = useState('');

  const opciones = leerOpciones(children);
  const pedido = String(value ?? interno ?? defaultValue ?? '');
  // Igual que un select nativo: si el valor no está en la lista, se muestra la primera opción.
  const actual = opciones.find((o) => o.valor === pedido) ?? opciones[0];
  const valor = multiple ? '' : (actual?.valor ?? '');
  const marcadas = multiple
    ? ([value ?? interno ?? defaultValue ?? []].flat() as string[])
    : [valor];
  const sinSeleccion = multiple ? !marcadas.length : valor === '';
  const vacia = opciones.find((o) => o.valor === '');
  const mostrado = multiple
    ? opciones
        .filter((o) => marcadas.includes(o.valor))
        .map((o) => o.texto)
        .join(', ')
    : valor
      ? actual!.texto
      : '';

  const terminos = normalizar(consulta ?? '')
    .split(/\s+/)
    .filter(Boolean);
  const visibles = opciones.filter((o) => {
    if (o.inactiva) return false;
    if (o.valor === '' && (required || terminos.length)) return false;
    const texto = normalizar(o.texto);
    return terminos.every((t) => texto.includes(t));
  });

  useEffect(() => {
    entrada.current?.setCustomValidity(
      required && sinSeleccion ? 'Seleccione una opción de la lista' : '',
    );
  }, [required, sinSeleccion]);

  useEffect(() => {
    const formulario = nativo.current?.form;
    const alReiniciar = () => setInterno(null);
    formulario?.addEventListener('reset', alReiniciar);
    return () => formulario?.removeEventListener('reset', alReiniciar);
  }, []);

  useEffect(() => {
    if (abierto)
      document.getElementById(`${idLista}-${activa}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [abierto, activa, idLista]);

  function abrir() {
    if (abierto || disabled) return;
    const campo = entrada.current;
    setTitulo(
      campo?.labels?.[0]?.textContent?.trim() || campo?.getAttribute('aria-label') || 'Seleccione',
    );
    setAbierto(true);
    setActiva(
      Math.max(
        0,
        visibles.findIndex((o) => marcadas.includes(o.valor)),
      ),
    );
  }

  function cerrar() {
    setAbierto(false);
    setConsulta(null);
  }

  function elegir(nuevo: string) {
    const select = nativo.current;
    if (!select) return;
    if (multiple) {
      // La lista sigue abierta para marcar varias.
      const opcion = Array.from(select.options).find((o) => o.value === nuevo);
      if (!opcion) return;
      opcion.selected = !opcion.selected;
    } else {
      cerrar();
      if (nuevo === valor) return;
      select.value = nuevo;
    }
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function buscar(texto: string) {
    setConsulta(texto);
    setActiva(0);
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
    } else if (e.key === 'Enter' && celular) {
      e.preventDefault();
      abrir();
    } else if (e.key === 'Escape' && abierto) {
      // Que no llegue al diálogo que contiene el campo: solo se cierra la lista.
      e.preventDefault();
      e.stopPropagation();
      cerrar();
    }
  }

  const lista = (
    <>
      <div
        id={idLista}
        role="listbox"
        aria-label="Opciones"
        aria-multiselectable={multiple || undefined}
      >
        {visibles.map((o, i) => (
          <div
            key={o.valor}
            id={`${idLista}-${i}`}
            role="option"
            aria-selected={marcadas.includes(o.valor)}
            data-valor={o.valor}
            className={`dropdown-item combo-opcion${i === activa && !celular ? ' active' : ''}`}
            // Sin esto el campo pierde el foco antes de registrar el clic.
            onMouseDown={(e) => e.preventDefault()}
            onMouseMove={() => setActiva(i)}
            onClick={() => elegir(o.valor)}
          >
            <span>{o.texto}</span>
            {(celular || multiple) && marcadas.includes(o.valor) && (
              <i className="bi bi-check-lg ms-2" aria-hidden="true" />
            )}
          </div>
        ))}
      </div>
      {!visibles.length && (
        <div className="dropdown-item-text text-body-secondary" role="status">
          Sin coincidencias
        </div>
      )}
    </>
  );

  return (
    <div
      className={['combo position-relative', isInvalid && 'is-invalid', className]
        .filter(Boolean)
        .join(' ')}
      style={style as CSSProperties}
    >
      <Form.Control
        {...(aria as object)}
        ref={entrada}
        id={id}
        size={size}
        isInvalid={isInvalid}
        className="form-select"
        role="combobox"
        aria-expanded={abierto}
        aria-controls={abierto ? idLista : undefined}
        aria-activedescendant={
          abierto && !celular && visibles[activa] ? `${idLista}-${activa}` : undefined
        }
        aria-autocomplete={celular ? undefined : 'list'}
        aria-haspopup={celular ? 'dialog' : 'listbox'}
        autoComplete="off"
        autoFocus={autoFocus}
        // En celular no se abre el teclado al tocar: la búsqueda vive en la pantalla de opciones.
        inputMode={celular ? 'none' : undefined}
        required={required}
        disabled={disabled}
        placeholder={multiple ? 'Seleccione…' : vacia?.texto}
        value={!celular && consulta !== null ? consulta : mostrado}
        onChange={(e) => {
          if (celular) return;
          abrir();
          buscar(e.target.value);
        }}
        onFocus={(e) => {
          if (!celular) e.target.select();
        }}
        onClick={abrir}
        onKeyDown={alTeclear}
        onBlur={(e) => {
          onBlur?.(e as never);
          if (celular) return;
          // Borrar el texto limpia la selección; un texto a medias se descarta.
          if (consulta === '' && vacia && !multiple) elegir('');
          else cerrar();
        }}
      />
      <select
        ref={nativo}
        hidden
        name={name}
        form={form}
        multiple={multiple}
        disabled={disabled}
        value={value}
        defaultValue={value === undefined ? defaultValue : undefined}
        onChange={(e) => {
          setInterno(
            multiple ? Array.from(e.target.selectedOptions, (o) => o.value) : e.target.value,
          );
          onChange?.(e);
        }}
      >
        {children}
      </select>
      {abierto && !celular && <div className="dropdown-menu show combo-menu">{lista}</div>}
      {celular && (
        <Modal
          show={abierto}
          onHide={cerrar}
          fullscreen
          animation={!sinAnimacion}
          aria-label={titulo}
          className="combo-pantalla"
        >
          <Modal.Header closeButton closeLabel="Cerrar">
            <Modal.Title as="h2" className="h5">
              {titulo}
            </Modal.Title>
          </Modal.Header>
          {opciones.length > SIN_BUSCADOR_HASTA && (
            <div className="p-3 border-bottom">
              <Form.Control
                type="search"
                aria-label="Buscar"
                placeholder="Buscar…"
                autoComplete="off"
                enterKeyHint="done"
                value={consulta ?? ''}
                onChange={(e) => buscar(e.target.value)}
              />
            </div>
          )}
          <Modal.Body className="p-0">{lista}</Modal.Body>
          {multiple && (
            <Modal.Footer>
              <Button className="w-100" onClick={cerrar}>
                Listo
              </Button>
            </Modal.Footer>
          )}
        </Modal>
      )}
    </div>
  );
}
