import { expect, test, type Page } from '@playwright/test';
import { configurarMfa, ingresar, salir, verificarMfa } from './ayudas';

const marca = `E2E-${Date.now()}`;
// La vigencia es única por copropiedad: se toma la siguiente a las que ya existan.
let vigencia = 2050;

async function entrar(page: Page, correo: string) {
  await ingresar(page, correo);
  const destino = page.getByRole('heading', { name: /Proteja su cuenta|Verificación en dos pasos|¿Con qué copropiedad va a trabajar\?|Hola,/ });
  await expect(destino).toBeVisible();
  const titulo = await destino.innerText();
  if (titulo.startsWith('Proteja')) await configurarMfa(page);
  else if (titulo.startsWith('Verificación')) await verificarMfa(page, correo);
  const elegir = page.getByRole('heading', { name: '¿Con qué copropiedad va a trabajar?' });
  await expect(page.getByRole('heading', { name: /¿Con qué copropiedad|Hola,/ })).toBeVisible();
  if (await elegir.isVisible()) await page.getByRole('button', { name: /Condominio Demo Las Palmas/ }).click();
  await expect(page.getByRole('heading', { name: /^Hola,/ })).toBeVisible();
}

async function irAGastos(page: Page) {
  await page.getByRole('link', { name: 'Gastos y presupuestos', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Gastos y presupuestos' })).toBeVisible();
}

test('REQ-011: presupuesto, solicitud con soporte, aprobación, ejecución, traslado e historial', async ({ page }) => {
  test.setTimeout(90_000);
  await entrar(page, 'administradora@demo.test');
  const lista = page.waitForResponse((r) => r.url().endsWith('/gastos/presupuestos') && r.request().method() === 'GET');
  await irAGastos(page);
  const existentes = (await (await lista).json()) as { vigencia: number }[];
  vigencia = Math.max(2049, ...existentes.map((x) => x.vigencia)) + 1;

  const alta = page.getByRole('form', { name: 'Nueva vigencia' });
  await alta.getByLabel('Año de la vigencia').fill(String(vigencia));
  await alta.getByLabel('Nombre del presupuesto').fill(`Presupuesto ${marca}`);
  await alta.getByRole('button', { name: 'Crear vigencia' }).click();
  await expect(page.getByRole('combobox', { name: 'Vigencia' }).locator('option:checked')).toHaveText(`Vigencia ${vigencia} · En formulación`);

  const rubro = page.getByRole('form', { name: 'Agregar rubro' });
  for (const [codigo, nombre, inicial] of [['1', 'Mantenimiento', '10.000.000'], ['2', 'Servicios', '5.000.000']] as const) {
    await rubro.getByLabel('Código del rubro').fill(codigo);
    await rubro.getByLabel('Nombre del rubro').fill(nombre);
    await rubro.getByLabel('Presupuesto inicial').fill(inicial);
    await rubro.getByRole('button', { name: 'Agregar' }).click();
    await expect(page.getByRole('cell', { name: `${codigo} · ${nombre}` })).toBeVisible();
  }
  await page.getByRole('button', { name: 'Aprobar presupuesto inicial' }).click();
  await expect(page.getByText('Presupuesto aprobado')).toBeVisible();

  await page.getByRole('button', { name: 'Nueva solicitud' }).click();
  const solicitud = page.getByRole('form', { name: 'Nueva solicitud de gasto' });
  await solicitud.getByLabel('Rubro').selectOption({ label: '1 · Mantenimiento' });
  await solicitud.getByLabel('Importe (COP)').fill('3.000.000');
  await solicitud.getByLabel('Responsable').selectOption({ label: 'Ana Administradora' });
  await solicitud.getByLabel('Concepto').fill(`Reparación de bomba ${marca}`);
  await solicitud.getByRole('button', { name: 'Guardar borrador' }).click();
  await expect(page.getByRole('heading', { name: new RegExp(marca) })).toBeVisible();
  const urlSolicitud = new URL(page.url()).pathname;
  const codigo = (await page.getByRole('heading', { name: new RegExp(marca) }).innerText()).match(/GAS-\d+/)![0];

  // Soporte en el expediente digital de la solicitud.
  await page.getByRole('link', { name: 'Adjuntar soporte (0)' }).click();
  await page.getByPlaceholder('Nombre documental').fill(`Cotización ${marca}`);
  await page.getByPlaceholder('Categoría').fill('Soporte');
  await page.locator('input[type="file"][required]').setInputFiles({ name: 'cotizacion.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%ficticio\n') });
  await page.getByRole('button', { name: 'Cargar archivo' }).click();
  await expect(page.getByText(`Cotización ${marca}`).first()).toBeVisible();

  await irAGastos(page);
  await page.getByRole('combobox', { name: 'Vigencia' }).selectOption({ label: `Vigencia ${vigencia} · Aprobado` });
  await page.getByRole('tab', { name: 'Solicitudes y aprobación' }).click();
  await page.getByRole('link', { name: codigo }).click();
  await page.getByRole('button', { name: 'Enviar a aprobación' }).click();
  await expect(page.getByText('Solicitud enviada a aprobación')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Aprobar' })).toBeDisabled(); // sin autoaprobación
  await salir(page);

  // Otra persona aprueba, ejecuta parcialmente y registra un traslado.
  await entrar(page, 'contadora@demo.test');
  await irAGastos(page);
  await page.getByRole('combobox', { name: 'Vigencia' }).selectOption({ label: `Vigencia ${vigencia} · Aprobado` });
  await page.getByRole('tab', { name: 'Solicitudes y aprobación' }).click();
  await page.getByRole('link', { name: codigo }).click();
  expect(new URL(page.url()).pathname).toBe(urlSolicitud);
  await page.getByRole('button', { name: 'Aprobar' }).click();
  await expect(page.getByText('Decisión registrada')).toBeVisible();
  const ejecucion = page.getByRole('form', { name: 'Registrar ejecución' });
  await ejecucion.getByLabel('Importe a ejecutar').fill('1.000.000');
  await ejecucion.getByLabel('Referencia (factura, comprobante)').fill(`FAC-${marca}`);
  await ejecucion.getByRole('button', { name: 'Registrar ejecución' }).click();
  await expect(page.getByText('Ejecución registrada')).toBeVisible();

  await irAGastos(page);
  await page.getByRole('combobox', { name: 'Vigencia' }).selectOption({ label: `Vigencia ${vigencia} · Aprobado` });
  await page.getByRole('tab', { name: 'Modificaciones y traslados' }).click();
  const traslado = page.getByRole('form', { name: 'Solicitar modificación' });
  await traslado.getByLabel('Rubro de origen').selectOption({ label: '2 · Servicios' });
  await traslado.getByLabel('Rubro de destino').selectOption({ label: '1 · Mantenimiento' });
  await traslado.getByLabel('Importe de la modificación').fill('500.000');
  await traslado.getByLabel('Motivo de la modificación').fill(`Refuerzo ${marca}`);
  await traslado.getByRole('button', { name: 'Registrar modificación' }).click();
  await expect(page.getByRole('row').filter({ hasText: `Refuerzo ${marca}` })).toBeVisible();

  await page.getByRole('tab', { name: 'Historial' }).click();
  await expect(page.getByRole('row').filter({ hasText: `FAC-${marca}` })).toBeVisible();
  const descarga = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar matriz' }).click();
  expect((await descarga).suggestedFilename()).toBe('matriz-presupuestal.xlsx');
});
