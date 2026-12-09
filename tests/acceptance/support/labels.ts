import { randomUUID } from 'node:crypto';
import { type APIRequestContext, expect, type Locator, type Page, type Response } from '@playwright/test';
import { EXPECT_TIMEOUT, interceptApi, type TasksMode } from './tasks';

// Helpers de la sección «Etiquetas» y de la API de etiquetas (US-018). Solo usan el contrato de
// specs/US-018/plan.md: roles, nombres accesibles, `data-color` de cada píldora y rutas. Toda
// búsqueda va dentro de la región «Etiquetas»: la pantalla ya tiene otra lista, otros avisos y
// otro «Reintentar» (el de las tareas).

export const LABELS_PATH = '/api/labels';

// Textos del contrato de interfaz de US-018.
export const NAME_REQUIRED = 'Escribir el nombre de la etiqueta.';
export const NAME_TOO_LONG = 'El nombre de la etiqueta no puede pasar de 30 caracteres.';
export const NAME_TAKEN = 'Ya hay una etiqueta con ese nombre.';
export const CREATE_FAILURE = 'No se pudo crear la etiqueta. Intentar de nuevo.';
export const LABELS_LOAD_FAILURE = 'No se pudieron cargar las etiquetas.';
export const NO_LABELS = 'No hay etiquetas.';

/** La paleta, en el orden de la pantalla: nombre visible y clave de la API (D-06). */
export const PALETTE = [
  { name: 'Tomate', key: 'tomato' },
  { name: 'Ámbar', key: 'amber' },
  { name: 'Oliva', key: 'olive' },
  { name: 'Verde azulado', key: 'teal' },
  { name: 'Azul', key: 'blue' },
  { name: 'Violeta', key: 'violet' },
  { name: 'Rosa', key: 'pink' },
  { name: 'Pizarra', key: 'slate' },
] as const;

/** Una etiqueta tal como la entrega la API. */
export type Label = { id: number; name: string; color: string };

/** Lo que se ve de una píldora: el nombre y la clave del color (`data-color`). */
export type Pill = { name: string; color: string | null };

/** Un nombre único (de 30 caracteres como máximo) para la prueba: `prefix` debe medir 21 o menos. */
export function uniqueName(prefix: string): string {
  return `${prefix} ${randomUUID().slice(0, 8)}`;
}

export function labelsRegion(page: Page): Locator {
  return page.getByRole('region', { name: 'Etiquetas', exact: true });
}
export function labelField(page: Page): Locator {
  return labelsRegion(page).getByRole('textbox', { name: 'Nueva etiqueta', exact: true });
}
export function createLabelButton(page: Page): Locator {
  return labelsRegion(page).getByRole('button', { name: 'Crear etiqueta', exact: true });
}
export function colorGroup(page: Page): Locator {
  return labelsRegion(page).getByRole('group', { name: 'Color', exact: true });
}
export function colorRadio(page: Page, colorName: string): Locator {
  return labelsRegion(page).getByRole('radio', { name: colorName, exact: true });
}
export function labelList(page: Page): Locator {
  return labelsRegion(page).getByRole('list', { name: 'Etiquetas', exact: true });
}
export function labelItems(page: Page): Locator {
  return labelList(page).getByRole('listitem');
}
export function noLabelsMessage(page: Page): Locator {
  return labelsRegion(page).getByText(NO_LABELS, { exact: true });
}
export function labelsAlert(page: Page): Locator {
  return labelsRegion(page).getByRole('alert');
}
export function labelsRetryButton(page: Page): Locator {
  return labelsRegion(page).getByRole('button', { name: 'Reintentar', exact: true });
}

/** Elige un color por su nombre visible (clic en lo que se ve, sirva el radio o su etiqueta). */
export async function chooseColor(page: Page, colorName: string): Promise<void> {
  await colorGroup(page).getByText(colorName, { exact: true }).click();
  await expect(colorRadio(page, colorName)).toBeChecked();
}

export function isLabelsRequest(url: string, method: string, expected: string): boolean {
  return new URL(url).pathname === LABELS_PATH && method === expected;
}

/** Espera la respuesta del próximo `POST /api/labels`. Crear la promesa antes de pulsar. */
export function waitForLabelPost(page: Page): Promise<Response> {
  return page.waitForResponse((r) => isLabelsRequest(r.url(), r.request().method(), 'POST'));
}

/** Pulsa «Crear etiqueta» y devuelve la respuesta del POST. */
export async function pressCreateLabel(page: Page): Promise<Response> {
  const response = waitForLabelPost(page);
  await createLabelButton(page).click();
  return response;
}

/** Escribe el nombre, elige el color (si se indica) y pulsa «Crear etiqueta»; exige el 201. */
export async function createLabelOnScreen(
  page: Page,
  name: string,
  colorName?: string,
): Promise<Label> {
  await labelField(page).fill(name);
  if (colorName) await chooseColor(page, colorName);
  const response = await pressCreateLabel(page);
  expect(response.status(), `crear «${name}» por la pantalla`).toBe(201);
  return (await response.json()) as Label;
}

/** Crea una etiqueta por la API con la sesión del cliente y devuelve lo guardado. */
export async function apiCreateLabel(
  api: APIRequestContext,
  name: string,
  color = 'tomato',
): Promise<Label> {
  const response = await api.post(LABELS_PATH, { data: { name, color } });
  expect(response.status(), `la prueba necesita la etiqueta «${name}» creada`).toBe(201);
  return (await response.json()) as Label;
}

/** Las etiquetas guardadas, en el orden en que las entrega la API (GET /api/labels con sesión). */
export async function apiLabels(api: APIRequestContext): Promise<Label[]> {
  const response = await api.get(LABELS_PATH);
  expect(response.status()).toBe(200);
  return (await response.json()).labels as Label[];
}

function normalized(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** Lo que se ve de cada píldora de la lista, en orden (nombre y `data-color`). */
export async function readPills(page: Page): Promise<Pill[]> {
  return labelItems(page).evaluateAll((items) =>
    items.map((item) => ({
      name: (item.textContent ?? '').replace(/\s+/g, ' ').trim(),
      color: item.getAttribute('data-color'),
    })),
  );
}

/** Los nombres de la lista, en orden, con reintentos hasta el plazo. */
export async function expectLabelNames(page: Page, expected: string[]): Promise<void> {
  await expect
    .poll(async () => (await readPills(page)).map((pill) => pill.name), { timeout: EXPECT_TIMEOUT })
    .toEqual(expected.map(normalized));
}

/** Los nombres y colores de la lista, en orden, con reintentos hasta el plazo. */
export async function expectPills(
  page: Page,
  expected: { name: string; color: string }[],
): Promise<void> {
  await expect
    .poll(async () => readPills(page), { timeout: EXPECT_TIMEOUT })
    .toEqual(expected.map(({ name, color }) => ({ name: normalized(name), color })));
}

/** Intercepta `/api/labels` solo para el método indicado (ver `interceptApi`). */
export function interceptLabels(
  page: Page,
  method: 'GET' | 'POST',
  initial: TasksMode,
): Promise<(mode: TasksMode) => void> {
  return interceptApi(page, LABELS_PATH, method, initial);
}

/**
 * Pulsa dos veces «Crear etiqueta» con la respuesta del POST retenida y devuelve cuántos POST
 * de la pantalla salieron. Sin esperar tiempo real: el sondeo es una petición enviada después de los
 * dos pulsos al mismo interceptor; cuando vuelve, todo POST anterior ya está contado.
 */
export async function pressCreateTwiceHeld(page: Page): Promise<{ posts: () => number; release: () => void }> {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let screenPosts = 0;
  await page.route(`**${LABELS_PATH}`, async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    if (route.request().headers()['x-aes-probe']) return route.fulfill({ status: 204 });
    screenPosts += 1;
    await gate;
    return route.continue();
  });

  await createLabelButton(page).click();
  // El segundo pulso es un intento: si el botón ya no admite clics, no pasa nada.
  await createLabelButton(page)
    .click({ force: true, timeout: 2_000 })
    .catch(() => undefined);

  const probe = await page.evaluate(
    (path) =>
      fetch(path, { method: 'POST', headers: { 'x-aes-probe': '1' }, body: '{}' }).then(
        (response) => response.status,
      ),
    LABELS_PATH,
  );
  expect(probe).toBe(204);
  return { posts: () => screenPosts, release };
}
