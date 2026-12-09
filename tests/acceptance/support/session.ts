import {
  type APIRequestContext,
  type APIResponse,
  type Cookie,
  expect,
  request as playwrightRequest,
  type Locator,
  type Page,
  type Response,
} from '@playwright/test';
import { BASE_URL } from '../fixtures/app';

// Helpers de cuenta y sesión compartidos por las suites de aceptación. Mismos
// comportamientos que las copias que había en cada archivo (CH-009, AC-01).

/** Credenciales de la cuenta que usan US-002 y US-003. */
export const USERNAME = 'Keylor';
export const LOWER_USERNAME = USERNAME.toLowerCase();
export const PASSWORD = 'Una frase larga 123';

export const SESSION_PATH = '/api/session';

/** Cliente HTTP sin cookies de sesión: simula a quien llega sin sesión iniciada. */
export function newApiContext(extraHeaders?: Record<string, string>) {
  return playwrightRequest.newContext({ baseURL: BASE_URL, extraHTTPHeaders: extraHeaders });
}

/** Crea la cuenta única antes de la prueba, desde un cliente aparte (contrato de US-001). */
export async function createAccount(
  username: string = USERNAME,
  password: string = PASSWORD,
): Promise<void> {
  const api = await newApiContext();
  try {
    const created = await api.post('/api/account', { data: { username, password } });
    expect(created.status(), 'la prueba necesita la cuenta ya creada').toBe(201);
  } finally {
    await api.dispose();
  }
}

/** Inicia sesión por la API (contrato de US-002) y devuelve el cliente con su cookie. */
export async function apiLogin(): Promise<APIRequestContext> {
  const api = await newApiContext();
  const response: Response = await api.post(SESSION_PATH, {
    data: { username: USERNAME, password: PASSWORD },
  });
  expect(response.status(), 'la prueba necesita la sesión iniciada').toBe(200);
  return api;
}

export function loginHeading(page: Page): Locator {
  return page.getByRole('heading', { name: 'Iniciar sesión' });
}
export function usernameField(page: Page): Locator {
  return page.getByLabel('Usuario', { exact: true });
}
export function passwordField(page: Page): Locator {
  return page.getByLabel('Contraseña', { exact: true });
}
export function showPasswordButton(page: Page): Locator {
  return page.getByRole('button', { name: 'Mostrar contraseña', exact: true });
}
export function loginButton(page: Page): Locator {
  return page.getByRole('button', { name: 'Iniciar sesión', exact: true });
}
export function logoutButton(page: Page): Locator {
  return page.getByRole('button', { name: 'Cerrar sesión', exact: true });
}
export function sessionText(page: Page): Locator {
  return page.getByText(`Sesión iniciada como ${LOWER_USERNAME}`, { exact: true });
}
/**
 * La línea de conexión de EN-001 («Conectado con el servidor»), entre los `status` de la pantalla:
 * con la sesión iniciada hay otras regiones vivas (p. ej. «Etiqueta creada», US-018), así que
 * `getByRole('status')` a secas sería ambiguo.
 */
export function connectionLine(page: Page): Locator {
  return page.getByRole('status').filter({ hasText: 'Conectado con el servidor' });
}
export function repeatField(page: Page): Locator {
  return page.getByLabel('Repetir la contraseña', { exact: true });
}
export function createButton(page: Page): Locator {
  return page.getByRole('button', { name: 'Crear cuenta', exact: true });
}

/** Nombre de la cookie de la sesión (contrato de US-002). */
export const COOKIE_NAME = 'aes_session';

/** La cookie de sesión que guardó el cliente; falla si no hay ninguna. */
export async function sessionCookieOf(api: APIRequestContext): Promise<Cookie> {
  const cookie = (await api.storageState()).cookies.find((c) => c.name === COOKIE_NAME);
  expect(cookie, 'la sesión iniciada debe dejar la cookie aes_session').toBeTruthy();
  return cookie as Cookie;
}

/** Todos los `Set-Cookie` de una respuesta HTTP (puede haber más de uno). */
export function setCookiesOf(response: Response | APIResponse): string[] {
  return response
    .headersArray()
    .filter((header) => header.name.toLowerCase() === 'set-cookie')
    .map((header) => header.value);
}

/**
 * Vence la sesión de `page` sin tocarla: en otra pestaña del mismo navegador se pulsa «Cerrar
 * sesión», que borra la sesión del servidor. La próxima petición de `page` recibe un 401.
 */
export async function closeSessionInOtherTab(page: Page): Promise<void> {
  const other = await page.context().newPage();
  try {
    await other.goto('/');
    await expect(logoutButton(other)).toBeVisible();
    await logoutButton(other).click();
    await expect(loginHeading(other)).toBeVisible();
  } finally {
    await other.close();
  }
}

/** Crea la cuenta por la pantalla «Crear la cuenta» y espera a ver la sesión iniciada. */
export async function createAccountOnScreen(
  page: Page,
  username: string = USERNAME,
  password: string = PASSWORD,
): Promise<void> {
  await expect(page.getByRole('heading', { name: 'Crear la cuenta' })).toBeVisible();
  await usernameField(page).fill(username);
  await passwordField(page).fill(password);
  await repeatField(page).fill(password);
  await createButton(page).click();
  await expect(sessionText(page)).toBeVisible();
}

/** Pulsa «Iniciar sesión» con la contraseña indicada y devuelve la respuesta del POST. */
export async function submitLogin(page: Page, password: string): Promise<Response> {
  await passwordField(page).fill(password);
  const response = page.waitForResponse(
    (candidate) =>
      new URL(candidate.url()).pathname === SESSION_PATH &&
      candidate.request().method() === 'POST',
  );
  await loginButton(page).click();
  return response;
}

/** Entra con las credenciales indicadas y espera a ver la sesión iniciada. */
export async function signIn(
  page: Page,
  username: string = USERNAME,
  password: string = PASSWORD,
): Promise<void> {
  await usernameField(page).fill(username);
  const response = await submitLogin(page, password);
  expect(response.status()).toBe(200);
  await expect(sessionText(page)).toBeVisible();
}
