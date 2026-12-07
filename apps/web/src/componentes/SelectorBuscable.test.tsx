import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { SelectorBuscable } from './SelectorBuscable';

const opciones = [
  { valor: 'u1', texto: 'Villa · 101-1' },
  { valor: 'u2', texto: 'Lote · 205' },
  { valor: 'p1', texto: 'María Gómez' },
];

function Prueba({
  inicial = '',
  required = false,
  alEnviar = () => {},
}: {
  inicial?: string;
  required?: boolean;
  alEnviar?: (d: FormData) => void;
}) {
  const [valor, setValor] = useState(inicial);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        alEnviar(new FormData(e.currentTarget));
      }}
    >
      <SelectorBuscable
        etiqueta="Villa o lote"
        opciones={opciones}
        valor={valor}
        alCambiar={setValor}
        textoVacio="Sin identificar"
        required={required}
        name="unidadId"
      />
      <button>Guardar</button>
    </form>
  );
}

const campo = () => screen.getByRole('combobox', { name: 'Villa o lote' });

describe('SelectorBuscable', () => {
  it('filtra por todos los términos, sin importar tildes ni mayúsculas', async () => {
    const u = userEvent.setup();
    render(<Prueba />);
    await u.type(campo(), 'villa 101');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Villa · 101-1']);
    await u.clear(campo());
    await u.type(campo(), 'MARIA');
    expect(screen.getByRole('option', { name: 'María Gómez' })).toBeInTheDocument();
  });

  it('elige con el teclado y envía el valor en el formulario', async () => {
    const u = userEvent.setup();
    const alEnviar = vi.fn();
    render(<Prueba alEnviar={alEnviar} />);
    await u.type(campo(), '205{Enter}');
    expect(campo()).toHaveValue('Lote · 205');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(alEnviar).not.toHaveBeenCalled();
    await u.click(screen.getByRole('button', { name: 'Guardar' }));
    expect((alEnviar.mock.calls[0]![0] as FormData).get('unidadId')).toBe('u2');
  });

  it('descarta un texto a medias y conserva la selección', async () => {
    const u = userEvent.setup();
    render(<Prueba inicial="u1" />);
    await u.type(campo(), 'zzz');
    expect(screen.getByText('Sin coincidencias')).toBeInTheDocument();
    await u.tab();
    expect(campo()).toHaveValue('Villa · 101-1');
  });

  it('permite volver a la opción vacía', async () => {
    const u = userEvent.setup();
    render(<Prueba inicial="u1" />);
    await u.click(campo());
    await u.click(screen.getByRole('option', { name: 'Sin identificar' }));
    expect(campo()).toHaveValue('');
  });

  it('si es obligatorio, no es válido hasta elegir de la lista', async () => {
    const u = userEvent.setup();
    render(<Prueba required />);
    await u.type(campo(), 'villa');
    expect((campo() as HTMLInputElement).checkValidity()).toBe(false);
    await u.keyboard('{Enter}');
    expect((campo() as HTMLInputElement).checkValidity()).toBe(true);
  });

  it('Escape cierra la lista sin propagarse al diálogo', async () => {
    const u = userEvent.setup();
    const escape = vi.fn();
    document.addEventListener('keydown', escape);
    render(<Prueba />);
    await u.click(campo());
    escape.mockClear();
    await u.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(escape).not.toHaveBeenCalled();
    document.removeEventListener('keydown', escape);
  });

  it('sin valor externo guarda la selección y la envía en el formulario', async () => {
    const u = userEvent.setup();
    const alEnviar = vi.fn();
    render(
      <form
        onSubmit={(e) => {
          e.preventDefault();
          alEnviar(new FormData(e.currentTarget).get('unidadId'));
        }}
      >
        <SelectorBuscable
          etiqueta="Villa o lote"
          opciones={opciones}
          textoVacio="Sin unidad"
          name="unidadId"
        />
        <button>Guardar</button>
      </form>,
    );
    await u.type(campo(), '101{Enter}');
    await u.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(alEnviar).toHaveBeenCalledWith('u1');
  });
});
