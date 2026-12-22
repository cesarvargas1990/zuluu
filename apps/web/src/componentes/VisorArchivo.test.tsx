import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { BotonVer } from './VisorArchivo';

beforeAll(() => {
  URL.createObjectURL = () => 'blob:prueba';
  URL.revokeObjectURL = () => undefined;
});

describe('BotonVer', () => {
  it('muestra la imagen en pantalla sin descargarla', async () => {
    const cargar = vi.fn(async () => new Blob(['x'], { type: 'image/png' }));
    render(<BotonVer nombre="consignacion.png" cargar={cargar} />);
    expect(cargar).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Ver consignacion.png' }));
    expect(await screen.findByAltText('consignacion.png')).toBeInTheDocument();
    expect(cargar).toHaveBeenCalledTimes(1);
  });

  it('muestra un PDF en un visor integrado', async () => {
    render(<BotonVer nombre="contrato.PDF" cargar={async () => new Blob(['x'])} />);
    await userEvent.click(screen.getByRole('button', { name: 'Ver contrato.PDF' }));
    expect(await screen.findByTitle('contrato.PDF')).toHaveAttribute('src', 'blob:prueba');
  });

  it('no ofrece «Ver» para otros tipos de archivo', () => {
    render(<BotonVer nombre="hoja.xlsx" cargar={async () => new Blob()} />);
    expect(screen.queryByRole('button', { name: /Ver/ })).not.toBeInTheDocument();
  });

  it('avisa si el archivo no se pudo abrir', async () => {
    render(<BotonVer nombre="a.jpg" cargar={async () => Promise.reject(new Error('x'))} />);
    await userEvent.click(screen.getByRole('button', { name: 'Ver a.jpg' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/No se pudo abrir/);
  });
});
