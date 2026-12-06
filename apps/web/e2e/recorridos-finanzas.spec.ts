import { expect, test, type Page } from '@playwright/test';
import pg from 'pg';
import { configurarMfa, ingresar, verificarMfa } from './ayudas';

const marca = `E2E-${Date.now()}`;
const unidad = `E2E-${String(Date.now()).slice(-7)}`;
const propietario = `Propietario ${marca}`;
const correo = `${marca.toLowerCase()}@propietario.test`;
const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());

const AMBIENTAL = 'ambiental@demo.test';

/**
 * Los seis expedientes de REQ-007 solo existen para el piloto: se asegura una copropiedad ficticia
 * «Majagua E2E» con su administrador (misma clave del seed). Solo base local.
 */
async function prepararMajagua() {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    await db.query(`INSERT INTO condominio (id, razon_social, nit, updated_at)
      SELECT gen_random_uuid(), 'Majagua E2E', '900000000-E2E', now()
      WHERE NOT EXISTS (SELECT 1 FROM condominio WHERE razon_social = 'Majagua E2E')`);
    await db.query(
      `INSERT INTO usuario (id, email, nombre, password_hash, updated_at)
       SELECT gen_random_uuid(), $1, 'Amalia Ambiental', password_hash, now() FROM usuario WHERE email = 'administrador@demo.test'
       ON CONFLICT (email) DO NOTHING`,
      [AMBIENTAL],
    );
    await db.query(
      `INSERT INTO membresia (id, condominio_id, usuario_id, rol)
       SELECT gen_random_uuid(), c.id, u.id, 'ADMINISTRADOR' FROM condominio c, usuario u
       WHERE c.razon_social = 'Majagua E2E' AND u.email = $1
         AND NOT EXISTS (SELECT 1 FROM membresia m WHERE m.condominio_id = c.id AND m.usuario_id = u.id)`,
      [AMBIENTAL],
    );
  } finally {
    await db.end();
  }
}

async function entrar(page: Page, email = 'administrador@demo.test') {
  await ingresar(page, email);
  const destino = page.getByRole('heading', { name: /Proteja su cuenta|Verificación en dos pasos|¿Con qué copropiedad va a trabajar\?|Hola,/ });
  await expect(destino).toBeVisible();
  const titulo = await destino.innerText();
  if (titulo.startsWith('Proteja')) await configurarMfa(page);
  else if (titulo.startsWith('Verificación')) await verificarMfa(page, email);
  const elegir = page.getByRole('heading', { name: '¿Con qué copropiedad va a trabajar?' });
  await expect(page.getByRole('heading', { name: /¿Con qué copropiedad|Hola,/ })).toBeVisible();
  if (await elegir.isVisible()) await page.getByRole('button', { name: email === AMBIENTAL ? /Majagua E2E/ : /Condominio Demo Las Palmas/ }).click();
  await expect(page.getByRole('heading', { name: /^Hola,/ })).toBeVisible();
}

const ir = (page: Page, enlace: string | RegExp) =>
  page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: enlace }).click();

/** Falla la prueba si cualquier llamada de negocio responde con error. */
function vigilarErrores(page: Page) {
  const errores: string[] = [];
  page.on('response', (r) => {
    if (r.url().includes('/api/v1/') && !r.url().includes('/auth/') && r.status() >= 400)
      errores.push(`${r.status()} ${r.request().method()} ${r.url()}`);
  });
  return errores;
}

test('REQ-002 a REQ-005: propietario, unidad, obligación, pago, gestión y cuenta de cobro', async ({ page }) => {
  test.setTimeout(120_000);
  await entrar(page);
  const errores = vigilarErrores(page);

  await test.step('propietario, unidad y titularidad', async () => {
    await ir(page, /Propietarios/);
    await page.getByRole('button', { name: 'Nuevo propietario' }).click();
    const d = page.getByRole('dialog');
    await d.getByLabel('Nombre o razón social *').fill(propietario);
    await d.getByLabel('Correo electrónico').fill(correo);
    await d.getByRole('button', { name: 'Guardar propietario' }).click();
    await expect(d).toBeHidden();
    await page.getByRole('button', { name: 'Unidades', exact: true }).click();
    await page.getByRole('button', { name: 'Nueva unidad' }).click();
    await d.getByLabel('Código de unidad *').fill(unidad);
    await d.getByRole('button', { name: /^Guardar/ }).click();
    await expect(d).toBeHidden();
    await page.getByRole('button', { name: 'Vinculaciones' }).click();
    await page.getByRole('button', { name: 'Vincular propietario' }).click();
    await d.getByRole('combobox').filter({ hasText: propietario }).selectOption({ label: propietario });
    const selUnidad = d.getByRole('combobox').filter({ hasText: unidad });
    await selUnidad.selectOption((await selUnidad.locator('option', { hasText: unidad }).getAttribute('value'))!);
    await d.getByRole('button', { name: 'Crear vinculación' }).click();
    await expect(d).toBeHidden();
    const fila = page.getByRole('row').filter({ hasText: unidad });
    await fila.getByRole('button', { name: 'Validar' }).click();
    await expect(fila).toContainText('Validado');
  });

  await test.step('obligación en cartera', async () => {
    await ir(page, /cartera/i);
    await page.getByRole('button', { name: 'Obligaciones', exact: true }).click();
    await page.getByRole('button', { name: 'Registrar obligación' }).first().click();
    const d = page.getByRole('dialog');
    const sel = d.getByLabel('Villa o lote *');
    await sel.selectOption((await sel.locator('option', { hasText: unidad }).getAttribute('value'))!);
    await d.getByLabel('Periodo *').fill(hoy.slice(0, 7));
    await d.getByLabel('Emisión *').fill(hoy);
    await d.getByLabel('Vencimiento *').fill(hoy);
    await d.getByLabel('Valor *').fill('580.000');
    await d.locator('button[type="submit"]').click();
    await expect(d).toBeHidden();
    await expect(page.getByRole('row').filter({ hasText: unidad }).first()).toContainText('580.000');
  });

  await test.step('pago parcial y verificación', async () => {
    await ir(page, /recaudos/i);
    await page.getByRole('button', { name: 'Registrar pago' }).first().click();
    const d = page.getByRole('dialog');
    await d.getByLabel('Valor recibido (COP) *').fill('200.000');
    await d.getByLabel('Referencia de la operación').fill(marca);
    const sel = d.getByLabel('Villa o lote');
    await sel.selectOption((await sel.locator('option', { hasText: unidad }).getAttribute('value'))!);
    await d.getByRole('button', { name: 'Guardar pago' }).click();
    await expect(d).toBeHidden();
    await page.getByRole('row').filter({ hasText: unidad }).first().getByRole('button', { name: /Ver detalle|Revisar/ }).click();
    await d.getByRole('button', { name: 'Distribuir y verificar' }).click();
    await d.getByRole('button', { name: 'Verificar y aplicar' }).click();
    await expect(d.getByText('Pago verificado y aplicado correctamente.')).toBeVisible();
    await d.getByRole('button', { name: 'Cerrar' }).first().click();
  });

  await test.step('gestión de cobro y saldo', async () => {
    await ir(page, /cartera/i);
    await expect(page.getByRole('row').filter({ hasText: unidad }).first()).toContainText('380.000');
    await page.getByRole('button', { name: 'Registrar gestión' }).first().click();
    const d = page.getByRole('dialog');
    const sel = d.getByLabel('Villa o lote *');
    await sel.selectOption((await sel.locator('option', { hasText: unidad }).getAttribute('value'))!);
    await d.getByLabel('Resultado u observaciones *').fill(`Llamada ${marca}`);
    await d.locator('button[type="submit"]').click();
    await expect(d).toBeHidden();
  });

  await test.step('cuenta de cobro: periodo, borrador, aprobación, emisión, PDF, envío y anulación', async () => {
    const lista = page.waitForResponse((r) => r.url().endsWith('/cuentas-cobro') && r.request().method() === 'GET');
    await ir(page, 'Cuentas de cobro');
    const { periodos } = (await (await lista).json()) as { periodos: { periodo: string }[] };
    // El periodo es único por copropiedad: se toma el año siguiente al último usado.
    const anio = Math.max(2049, ...periodos.map((p) => Number(p.periodo.slice(0, 4)))) + 1;
    const periodo = `${anio}-01`;
    await page.getByRole('button', { name: 'Configurar periodo' }).click();
    await page.getByLabel('Periodo', { exact: true }).fill(periodo);
    await page.getByLabel('Vencimiento').fill(`${anio}-01-30`);
    await page.getByRole('button', { name: 'Guardar periodo' }).click();
    await expect(page.getByText(`Periodo ${periodo} configurado`)).toBeVisible();
    await page.getByRole('button', { name: 'Resumen y lotes' }).click();
    const sel = page.getByLabel('Unidad para cuenta individual');
    await sel.selectOption((await sel.locator('option', { hasText: unidad }).getAttribute('value'))!);
    await page.getByRole('button', { name: /individual/i }).click();
    const fila = page.getByRole('row').filter({ hasText: unidad });
    await fila.getByRole('button', { name: 'Aprobar' }).click();
    await fila.getByRole('button', { name: 'Emitir PDF' }).click();
    await expect(fila).toContainText('Emitido');
    const descarga = page.waitForEvent('download');
    await fila.getByRole('button', { name: 'PDF', exact: true }).click();
    expect((await descarga).suggestedFilename()).toMatch(/^cuenta-cobro-CC-\d+\.pdf$/);
    await fila.getByRole('button', { name: 'Enviar por correo' }).click();
    const d = page.getByRole('dialog');
    await expect(d.getByLabel('Correo del propietario')).toHaveValue(correo);
    await d.getByRole('button', { name: 'Enviar correo' }).click();
    await expect(fila).toContainText('Aceptado por el servidor de correo');
    await fila.getByRole('button', { name: 'Anular' }).click();
    await d.getByLabel('Justificación').fill('Anulación de prueba automática');
    await d.getByRole('button', { name: 'Anular cuenta' }).click();
    await expect(fila).toContainText('Anulado');
  });

  expect(errores).toEqual([]);
});

test('REQ-007: actuación, obligación, documento, costo, relación y ficha de un expediente', async ({ page }) => {
  test.setTimeout(90_000);
  await prepararMajagua();
  await entrar(page, AMBIENTAL);
  const errores = vigilarErrores(page);
  await ir(page, 'Gestión ambiental y aguas');
  await page.getByRole('button', { name: /Abrir expediente/ }).first().click();
  const pestana = (n: string) => page.getByRole('button', { name: n, exact: true }).click();

  await pestana('Cronología');
  await page.getByLabel('Asunto').fill(`Actuación ${marca}`);
  await page.getByLabel('Descripción y evidencia').fill('Radicado de prueba ficticio');
  await page.getByRole('button', { name: 'Registrar actuación' }).click();
  await expect(page.getByRole('row').filter({ hasText: `Actuación ${marca}` })).toBeVisible();

  await pestana('Obligaciones');
  await page.getByLabel('Obligación', { exact: true }).fill(`Obligación ${marca}`);
  await page.getByRole('button', { name: 'Crear obligación' }).click();
  await expect(page.getByText(`Obligación ${marca}`)).toBeVisible();

  await pestana('Documentos');
  await page.getByLabel(/^Archivo/).setInputFiles({ name: `${marca}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(`%PDF-1.4\n% ${marca}\n`) });
  await page.getByRole('button', { name: 'Cargar documento' }).click();
  await expect(page.getByText(`${marca}.pdf`).filter({ visible: true }).first()).toBeVisible();

  await pestana('Control financiero');
  await page.getByLabel('Concepto').fill(`Tasa ${marca}`);
  await page.getByLabel('Valor COP').fill('125000');
  await page.getByRole('button', { name: 'Registrar movimiento de control' }).click();
  await expect(page.getByRole('row').filter({ hasText: `Tasa ${marca}` })).toBeVisible();

  await pestana('Procesos relacionados');
  const destino = page.getByLabel('Expediente relacionado');
  // Con los cinco expedientes ya vinculados (corridas anteriores) no queda a quién relacionar.
  if ((await destino.locator('option').count()) > 1) {
    await destino.selectOption({ index: 1 });
    await page.getByLabel('Motivo de relación').fill(`Vínculo ${marca}`);
    await page.getByRole('button', { name: 'Vincular' }).click();
    await expect(page.getByText(`Vínculo ${marca}`)).toBeVisible();
  }

  await pestana('Datos del expediente');
  await page.getByLabel('Próximo paso').fill(`Paso ${marca}`);
  await page.getByRole('button', { name: 'Guardar ficha' }).click();
  await expect(page.getByText('Registro guardado con trazabilidad.')).toBeVisible();

  const descarga = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Informe individual' }).click();
  await descarga;
  expect(errores).toEqual([]);
});
