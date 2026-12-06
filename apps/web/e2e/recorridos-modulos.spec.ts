import { expect, test, type Page } from '@playwright/test';
import { configurarMfa, ingresar, verificarMfa } from './ayudas';

const marca = `E2E-${Date.now()}`;
const hoyBogota = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
const fechaEn = (dias: number) =>
  new Date(Date.parse(`${hoyBogota()}T00:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10);

async function entrarComo(page: Page, correo: string, copropiedad: string) {
  await ingresar(page, correo);
  await expect(
    page.getByRole('heading', {
      name: /Proteja su cuenta|Verificación en dos pasos|¿Con qué copropiedad va a trabajar\?|Hola,/,
    }),
  ).toBeVisible();
  if (await page.getByRole('heading', { name: 'Proteja su cuenta' }).isVisible().catch(() => false)) {
    await configurarMfa(page);
  } else if (
    await page.getByRole('heading', { name: 'Verificación en dos pasos' }).isVisible().catch(() => false)
  ) {
    await verificarMfa(page, correo);
  }
  await expect(page.getByRole('heading', { name: '¿Con qué copropiedad va a trabajar?' })).toBeVisible();
  await page.getByRole('button', { name: new RegExp(copropiedad) }).click();
  await expect(page.getByRole('heading', { name: /^Hola,/ })).toBeVisible();
}

test.describe.serial('recorridos autenticados de módulos', () => {
  test('completa flujos mínimos de PQRS, contratos, jurídico, reservas y reglamento', async ({ page }) => {
    await entrarComo(page, 'administradora@demo.test', 'Condominio Demo Las Palmas');

    // REQ-009: radicar, asignar, responder y cerrar.
    await page.getByRole('link', { name: 'PQRS', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'PQRS' })).toBeVisible();
    await page.getByRole('button', { name: 'Nueva solicitud' }).click();
    const pqrs = page.getByRole('form', { name: 'Nueva solicitud PQRS' });
    await pqrs.getByLabel('Tipo').selectOption({ label: 'Petición' });
    await pqrs.getByLabel('Nombre del solicitante').fill(`Solicitante ${marca}`);
    await pqrs.getByLabel('Asunto').fill(`Consulta ${marca}`);
    await pqrs.getByLabel('Descripción').fill(`Solicitud ficticia para recorrido E2E ${marca}.`);
    await pqrs.getByRole('button', { name: 'Radicar solicitud' }).click();
    await expect(page.getByRole('alert')).toContainText('Radicado PQRS-');
    const codigoPqrs = (await page.getByRole('alert').innerText()).match(/PQRS-\d+/)?.[0];
    expect(codigoPqrs).toBeTruthy();
    await page.getByRole('link', { name: codigoPqrs! }).click();
    await page.getByLabel('Responsable', { exact: true }).selectOption({ label: 'Ana Administradora' });
    const asignar = page.getByRole('form', { name: 'Asignar responsable' });
    await asignar.getByLabel('Motivo').fill(`Asignación de prueba ${marca}`);
    await asignar.getByRole('button', { name: 'Asignar' }).click();
    await expect(page.locator('dd').filter({ hasText: 'Ana Administradora' })).toBeVisible();
    const responder = page.getByRole('form', { name: 'Responder solicitud' });
    await responder.getByLabel('Canal de respuesta').selectOption('FISICO');
    await responder.getByRole('textbox', { name: 'Respuesta' }).fill(`Respuesta ficticia de prueba ${marca}.`);
    await responder.getByLabel('Evidencia (obligatoria si no es correo)').fill(`Constancia de entrega ${marca}`);
    await responder.getByRole('button', { name: 'Enviar respuesta' }).click();
    await expect(page.getByText('Registrada', { exact: true })).toBeVisible();
    const cerrar = page.getByRole('form', { name: 'Cerrar solicitud' });
    await cerrar.getByLabel('Evidencia de comunicación').fill(`Cierre comunicado ${marca}`);
    await cerrar.getByRole('button', { name: 'Cerrar solicitud' }).click();
    await expect(page.getByText('Cerrada', { exact: true })).toBeVisible();

    // REQ-010: registrar proveedor y dejar un contrato en borrador.
    await page.getByRole('link', { name: 'Contratos de proveedores', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Contratos de proveedores' })).toBeVisible();
    await page.getByRole('tab', { name: 'Proveedores' }).click();
    const proveedor = page.getByRole('form', { name: 'Registrar proveedor' });
    const nitProveedor = `901${Date.now().toString().slice(-9)}`;
    await proveedor.getByLabel('Nombre del proveedor').fill(`Proveedor ${marca}`);
    await proveedor.getByLabel('NIT').fill(nitProveedor);
    await proveedor.getByRole('button', { name: 'Registrar proveedor' }).click();
    await expect(page.getByText(`Proveedor ${marca}`, { exact: true })).toBeVisible();
    await page.getByRole('tab', { name: 'Contratos' }).click();
    await page.getByRole('button', { name: 'Nuevo contrato' }).click();
    const contrato = page.getByRole('form', { name: 'Registrar contrato' });
    await contrato.getByLabel('Número contractual').fill(`CT-${marca}`);
    await contrato.getByLabel('Proveedor').selectOption({ label: `Proveedor ${marca} · ${nitProveedor}` });
    await contrato.getByLabel('Objeto').fill(`Mantenimiento ficticio ${marca}`);
    await contrato.getByLabel('Valor (COP)').fill('100000');
    await contrato.getByLabel('Inicio').fill(fechaEn(1));
    await contrato.getByLabel('Fin').fill(fechaEn(30));
    await contrato.getByRole('button', { name: 'Guardar borrador' }).click();
    await expect(page.getByText(`CT-${marca}`)).toBeVisible();

    // REQ-008: abrir expediente jurídico.
    await page.getByRole('link', { name: 'Gestión jurídica', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Gestión jurídica' })).toBeVisible();
    await page.getByRole('button', { name: 'Nuevo expediente' }).click();
    const expediente = page.getByRole('form', { name: 'Nuevo expediente jurídico' });
    await expediente.getByLabel('Tipo').selectOption({ index: 1 });
    await expediente.getByLabel('Asunto').fill(`Consulta jurídica ${marca}`);
    await expediente.getByLabel('Descripción').fill(`Expediente ficticio ${marca}`);
    await expediente.getByRole('button', { name: 'Crear expediente' }).click();
    await page.getByRole('tab', { name: 'Expedientes' }).click();
    await expect(page.getByText(`Consulta jurídica ${marca}`)).toBeVisible();

    // REQ-016: crear zona, radicar y autorizar una reserva sin cobro.
    await page.getByRole('link', { name: 'Reservas', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Reservas' })).toBeVisible();
    await page.getByRole('tab', { name: 'Zonas' }).click();
    await page.getByRole('button', { name: 'Crear zona' }).click();
    const zona = page.getByRole('form', { name: 'Nueva zona' });
    await zona.locator('[name="nombre"]').fill(`Salón ${marca}`);
    await zona.locator('[name="capacidad"]').fill('20');
    await zona.locator('[name="horaApertura"]').fill('08:00');
    await zona.locator('[name="horaCierre"]').fill('22:00');
    await zona.locator('[name="duracionMinMin"]').fill('60');
    await zona.locator('[name="duracionMaxMin"]').fill('240');
    await zona.locator('[name="anticipacionMinDias"]').fill('0');
    await zona.locator('[name="anticipacionMaxDias"]').fill('365');
    await zona.locator('[name="tarifa"]').fill('0');
    await zona.locator('[name="deposito"]').fill('0');
    await zona.getByRole('button', { name: 'Guardar zona' }).click();
    await expect(page.getByRole('cell', { name: `Salón ${marca}`, exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Nueva solicitud' }).click();
    const reserva = page.getByRole('form', { name: 'Nueva solicitud' });
    await reserva.locator('[name="zonaId"]').selectOption({ label: `Salón ${marca}` });
    await reserva.locator('[name="solicitante"]').fill(`Residente ${marca}`);
    await reserva.locator('[name="solicitanteCorreo"]').fill('residente@demo.test');
    await reserva.locator('[name="fecha"]').fill(fechaEn(3));
    await reserva.locator('[name="horaInicio"]').fill('10:00');
    await reserva.locator('[name="horaFin"]').fill('11:00');
    await reserva.locator('[name="asistentes"]').fill('5');
    await reserva.locator('[name="aceptoCondiciones"]').check();
    await reserva.getByRole('button', { name: 'Radicar solicitud' }).click();
    await expect(page.getByRole('heading', { name: /RES-/ })).toBeVisible();
    await page.getByRole('button', { name: 'Autorizar' }).click();
    await expect(page.getByText('Autorizada', { exact: true })).toBeVisible();

    // REQ-017: crear norma, agregar artículo, aprobar, publicar y radicar caso.
    await page.getByRole('link', { name: 'Reglamento', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Reglamento y cumplimiento' })).toBeVisible();
    await page.getByRole('tab', { name: 'Normativa' }).click();
    await page.getByPlaceholder('Título').first().fill(`Norma ${marca}`);
    await page.getByRole('button', { name: 'Crear norma' }).click();
    const tarjetaNorma = page.locator('.card').filter({ hasText: `Norma ${marca}` });
    await expect(tarjetaNorma).toBeVisible();
    await tarjetaNorma.getByPlaceholder('Número').fill('1');
    await tarjetaNorma.getByPlaceholder('Título', { exact: true }).last().fill('Uso de zonas');
    await tarjetaNorma.getByPlaceholder('Texto').fill('Mantener las zonas comunes limpias.');
    await tarjetaNorma.getByRole('button', { name: 'Agregar artículo' }).click();
    await tarjetaNorma.getByPlaceholder('Acto de aprobación').fill(`Acta ${marca}`);
    await tarjetaNorma.locator('[name="fechaAprobacion"]').fill(hoyBogota());
    await tarjetaNorma.locator('[name="vigenciaDesde"]').fill(hoyBogota());
    await tarjetaNorma.getByRole('button', { name: 'Aprobar versión' }).click();
    await expect(tarjetaNorma.getByText('Aprobada', { exact: true })).toBeVisible();
    await tarjetaNorma.getByRole('button', { name: 'Publicar versión' }).click();
    await expect(tarjetaNorma.getByText('Publicada', { exact: true })).toBeVisible();
    await page.getByRole('tab', { name: 'Casos' }).click();
    await page.locator('input[name="involucrados"]').fill(`Residente ${marca}`);
    await page.locator('input[name="fechaHechos"]').fill(hoyBogota());
    const articulo = page.locator('select[name="articuloId"] option').filter({ hasText: `Norma ${marca}` });
    await expect(articulo).toHaveCount(1);
    await page.locator('select[name="articuloId"]').selectOption(await articulo.getAttribute('value') ?? '');
    await page.locator('textarea[name="hechos"]').fill(`Hechos ficticios para el caso de prueba ${marca}.`);
    await page.getByRole('button', { name: 'Radicar denuncia' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Caso radicado' })).toBeVisible();
  });

  test('la administradora de otra copropiedad no ve los registros del recorrido', async ({ page }) => {
    await entrarComo(page, 'admin.lago@demo.test', 'Condominio Demo El Lago');

    await page.getByRole('link', { name: 'PQRS', exact: true }).click();
    await page.getByLabel('Buscar solicitud').fill(`Consulta ${marca}`);
    await expect(page.getByRole('row').filter({ hasText: marca })).toHaveCount(0);

    await page.getByRole('link', { name: 'Contratos de proveedores', exact: true }).click();
    await page.getByLabel('Buscar contrato').fill(`CT-${marca}`);
    await expect(page.getByRole('row').filter({ hasText: marca })).toHaveCount(0);

    await page.getByRole('link', { name: 'Gestión jurídica', exact: true }).click();
    await page.getByRole('tab', { name: 'Expedientes' }).click();
    await page.getByLabel('Buscar expediente').fill(`Consulta jurídica ${marca}`);
    await expect(page.getByRole('row').filter({ hasText: marca })).toHaveCount(0);

    await page.getByRole('link', { name: 'Reservas', exact: true }).click();
    await page.getByRole('tab', { name: 'Solicitudes' }).click();
    await page.getByLabel('Buscar solicitud').fill(`Residente ${marca}`);
    await expect(page.getByRole('row').filter({ hasText: marca })).toHaveCount(0);
    await page.getByRole('tab', { name: 'Zonas' }).click();
    await expect(page.getByRole('row').filter({ hasText: `Salón ${marca}` })).toHaveCount(0);

    await page.getByRole('link', { name: 'Reglamento', exact: true }).click();
    await page.getByRole('tab', { name: 'Normativa' }).click();
    await expect(page.getByRole('heading', { name: `Norma ${marca}` })).toHaveCount(0);
    await page.getByRole('tab', { name: 'Casos' }).click();
    await page.getByLabel('Buscar').fill(`Residente ${marca}`);
    await expect(page.getByRole('row').filter({ hasText: marca })).toHaveCount(0);
  });
});
