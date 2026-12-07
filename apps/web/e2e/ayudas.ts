import { expect, type Locator, type Page } from '@playwright/test';
import { authenticator } from 'otplib';

export const PASSWORD = process.env.SEED_PASSWORD ?? '';
const secretosMfa = new Map<string, string>();
let correoActual = '';

export async function ingresar(page: Page, email: string) {
  correoActual = email;
  await page.goto('/ingresar');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Ingresar' }).click();
}

/** Completa el registro de MFA leyendo la clave de la pantalla. Devuelve el secreto. */
export async function configurarMfa(page: Page): Promise<string> {
  await expect(page.getByRole('heading', { name: 'Proteja su cuenta' })).toBeVisible();
  const secreto = (await page.locator('code').innerText()).trim();
  secretosMfa.set(correoActual, secreto);
  await page.getByLabel('Código de 6 dígitos').fill(authenticator.generate(secreto));
  await page.getByRole('button', { name: 'Activar verificación' }).click();
  await expect(page.getByRole('heading', { name: 'Guarde sus códigos de respaldo' })).toBeVisible();
  await page.getByLabel('Guardé mis códigos de respaldo en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  return secreto;
}

export async function verificarMfa(page: Page, email: string) {
  const secreto = secretosMfa.get(email);
  if (!secreto) throw new Error(`No hay una clave MFA de seed disponible para ${email}`);
  await expect(page.getByRole('heading', { name: 'Verificación en dos pasos' })).toBeVisible();
  await page.getByLabel('Código de 6 dígitos').fill(authenticator.generate(secreto));
  await page.getByRole('button', { name: 'Verificar' }).click();
}

export async function salir(page: Page) {
  await page.getByRole('button', { name: 'Salir' }).click();
  await expect(page.getByRole('heading', { name: 'Ingresar' })).toBeVisible();
}

/** Combo con buscador: lo abre y elige por texto, valor o posición. */
export async function elegir(
  campo: Locator,
  opcion: string | RegExp | { valor?: string; index?: number },
) {
  await campo.click();
  const lista = campo.page().getByRole('listbox');
  if (typeof opcion === 'string' || opcion instanceof RegExp)
    await lista.getByRole('option', { name: opcion }).click();
  else if (opcion.valor !== undefined)
    await lista.locator(`[data-valor="${opcion.valor}"]`).click();
  else
    await lista
      .getByRole('option')
      .nth(opcion.index ?? 0)
      .click();
}
