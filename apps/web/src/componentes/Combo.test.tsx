import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Combo } from './Combo';

const matchMediaDeEscritorio = window.matchMedia;
afterEach(() => {
  window.matchMedia = matchMediaDeEscritorio;
});

function enCelular() {
  window.matchMedia = (media: string) =>
    ({
      matches: true,
      media,
      addEventListener: () => {},
      removeEventListener: () => {},
    }) as unknown as MediaQueryList;
}

const campo = (nombre: string) => screen.getByRole('combobox', { name: nombre });
const meses = Array.from({ length: 12 }, (_, i) => `Mes ${i + 1}`);

describe('Combo', () => {
  it('se comporta como un select sin valor: primera opción, onChange y reset', async () => {
    const u = userEvent.setup();
    const alCambiar = vi.fn();
    const alEnviar = vi.fn();
    render(
      <form
        onSubmit={(e) => {
          e.preventDefault();
          alEnviar(new FormData(e.currentTarget).get('canal'));
        }}
      >
        <Combo aria-label="Canal" name="canal" onChange={(e) => alCambiar(e.target.value)}>
          <option value="TEL">Teléfono</option>
          <option value="WSP">WhatsApp</option>
        </Combo>
        <button>Enviar</button>
        <button type="reset">Limpiar</button>
      </form>,
    );
    expect(campo('Canal')).toHaveValue('Teléfono');
    await u.click(campo('Canal'));
    await u.click(screen.getByRole('option', { name: 'WhatsApp' }));
    expect(alCambiar).toHaveBeenCalledWith('WSP');
    await u.click(screen.getByRole('button', { name: 'Enviar' }));
    expect(alEnviar).toHaveBeenLastCalledWith('WSP');
    await u.click(screen.getByRole('button', { name: 'Limpiar' }));
    expect(campo('Canal')).toHaveValue('Teléfono');
  });

  it('permite marcar varias opciones', async () => {
    const u = userEvent.setup();
    const alEnviar = vi.fn();
    render(
      <form
        onSubmit={(e) => {
          e.preventDefault();
          alEnviar(new FormData(e.currentTarget).getAll('para'));
        }}
      >
        <Combo aria-label="Destinatarios" name="para" multiple>
          <option value="a">Ana</option>
          <option value="b">Beto</option>
        </Combo>
        <button>Enviar</button>
      </form>,
    );
    await u.click(campo('Destinatarios'));
    await u.click(screen.getByRole('option', { name: 'Ana' }));
    await u.click(screen.getByRole('option', { name: 'Beto' }));
    expect(campo('Destinatarios')).toHaveValue('Ana, Beto');
    await u.tab();
    await u.click(screen.getByRole('button', { name: 'Enviar' }));
    expect(alEnviar).toHaveBeenCalledWith(['a', 'b']);
  });

  it('en celular abre una pantalla con título y buscador', async () => {
    enCelular();
    const u = userEvent.setup();
    render(
      <>
        <label htmlFor="mes">Mes</label>
        <Combo id="mes">
          {meses.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </Combo>
      </>,
    );
    expect(campo('Mes')).toHaveAttribute('inputmode', 'none');
    await u.click(campo('Mes'));
    expect(screen.getByRole('dialog', { name: 'Mes' })).toBeInTheDocument();
    await u.type(screen.getByRole('searchbox', { name: 'Buscar' }), '11');
    await u.click(screen.getByRole('option', { name: 'Mes 11' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Mes')).toHaveValue('Mes 11');
  });

  it('en celular, una lista corta no muestra buscador', async () => {
    enCelular();
    const u = userEvent.setup();
    render(
      <Combo aria-label="Estado">
        <option>Activo</option>
        <option>Inactivo</option>
      </Combo>,
    );
    await u.click(campo('Estado'));
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(screen.getAllByRole('option')).toHaveLength(2);
  });
});
