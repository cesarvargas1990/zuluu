import { expect, test, type Page } from '@playwright/test';
import { configurarMfa, elegir, ingresar, verificarMfa } from './ayudas';

async function entrarComo(page: Page, correo: string, copropiedad = 'Condominio Demo Las Palmas') {
  await ingresar(page, correo);
  await expect(
    page.getByRole('heading', {
      name: /Proteja su cuenta|Verificación en dos pasos|¿Con qué copropiedad va a trabajar\?|Hola,/,
    }),
  ).toBeVisible();
  if (
    await page
      .getByRole('heading', { name: 'Proteja su cuenta' })
      .isVisible()
      .catch(() => false)
  ) {
    await configurarMfa(page);
  } else if (
    await page
      .getByRole('heading', { name: 'Verificación en dos pasos' })
      .isVisible()
      .catch(() => false)
  ) {
    await verificarMfa(page, correo);
  }
  const hola = page.getByRole('heading', { name: /^Hola,/ });
  const elegirCopropiedad = page.getByRole('heading', {
    name: '¿Con qué copropiedad va a trabajar?',
  });
  await expect(hola.or(elegirCopropiedad)).toBeVisible();
  if (await elegirCopropiedad.isVisible()) {
    await page.getByRole('button', { name: new RegExp(copropiedad) }).click();
  }
  await expect(page.getByRole('heading', { name: /^Hola,/ })).toBeVisible();
}

test('REQ-023: el administrador consulta, filtra, verifica la integridad y exporta; la asistente no ve la auditoría', async ({
  page,
}) => {
  await entrarComo(page, 'administrador@demo.test');
  await page.getByRole('link', { name: 'Auditoría' }).click();
  await expect(page.getByRole('heading', { name: 'Auditoría', exact: true })).toBeVisible();

  await page.getByRole('tab', { name: 'Eventos' }).click();
  await expect(page.getByRole('table').getByRole('row').nth(1)).toBeVisible();
  await elegir(page.getByRole('combobox', { name: 'Criticidad' }), 'Alto');
  await page.getByRole('button', { name: 'Aplicar filtros' }).click();
  await expect(page.getByText(/Mostrando \d+ de \d+ eventos/)).toBeVisible();

  const descarga = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar Excel' }).click();
  expect((await descarga).suggestedFilename()).toMatch(/\.xlsx$/);

  await page.getByRole('tab', { name: 'Integridad y conservación' }).click();
  await page.getByRole('button', { name: 'Verificar integridad' }).click();
  await expect(page.getByText('Registros íntegros')).toBeVisible();

  await page.getByRole('button', { name: 'Salir' }).click();
  await entrarComo(page, 'asistente@demo.test');
  await expect(page.getByRole('link', { name: 'Auditoría' })).toHaveCount(0);
  await page.goto('/auditoria');
  await expect(page.getByRole('heading', { name: 'No tiene acceso a esta sección' })).toBeVisible();
});
