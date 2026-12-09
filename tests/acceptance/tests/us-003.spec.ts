import AxeBuilder from '@axe-core/playwright';
import {
  type APIRequestContext,
  type BrowserContext,
  type Cookie,
  type Locator,
  type Page,
  type Response,
} from '@playwright/test';
import { test, expect, BASE_URL } from '../fixtures/app';
import { BrowserProfile } from '../support/browser';
import { breakSessionTable } from '../support/database';
import {
  WCAG_22_AA,
  describeViolations,
  expectNoHorizontalScroll,
  tabTo,
} from '../support/screen';
import {
  COOKIE_NAME,
  LOWER_USERNAME,
  PASSWORD,
  SESSION_PATH,
  USERNAME,
  apiLogin,
  createAccount,
  loginButton,
  loginHeading,
  logoutButton,
  passwordField,
  usernameField,
  newApiContext,
  sessionCookieOf,
  sessionText,
  signIn,
} from '../support/session';

// Pruebas de aceptación de US-003 («Cerrar sesión»). Hablan con la app solo a través del
// contrato de interfaz de specs/US-003/plan.md: DELETE /api/session y los roles, textos y
// estados de la pantalla con la sesión iniciada. El inicio de sesión (US-002) se usa solo
// como punto de partida de cada prueba.
//
// Cada prueba arranca su propio servidor con una base vacía (fixtures/app.ts), crea su cuenta
// y usa solo sus propios datos.

// Textos del contrato de interfaz de US-003.
const LOGOUT_FAILURE = 'No se pudo cerrar la sesión. Intentar de nuevo.';

function connectionLine(page: Page): Locator {
  return page.getByRole('status');
}

/**
 * Entra por la pantalla «Iniciar sesión» (US-002) y espera a ver la sesión iniciada. A
 * diferencia de US-002, abre la pantalla y comprueba que quedó el botón de cerrar sesión.
 */
async function login(page: Page): Promise<void> {
  await page.goto('/');
  await expect(loginHeading(page)).toBeVisible();
  await signIn(page, USERNAME, PASSWORD);
  await expect(logoutButton(page)).toBeVisible();
}

/** Pulsa «Cerrar sesión» y devuelve la respuesta del DELETE. */
async function pressLogout(page: Page): Promise<Response> {
  const response = page.waitForResponse(
    (candidate) =>
      new URL(candidate.url()).pathname === SESSION_PATH &&
      candidate.request().method() === 'DELETE',
  );
  await logoutButton(page).click();
  return response;
}

/** Hace fallar `DELETE /api/session` con un 500 mientras la prueba no lo deje pasar. */
async function failLogoutWith500(page: Page): Promise<void> {
  await page.route('**/api/session', (route) => {
    if (route.request().method() !== 'DELETE') return route.continue();
    return route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ error: { code: 'internal', message: 'Fallo del servidor.' } }),
    });
  });
}

/** La cookie que borra `aes_session`, tal como la fija el contrato de DELETE /api/session. */
function expectClearingCookie(response: Response): void {
  const setCookies = response
    .headersArray()
    .filter((header) => header.name.toLowerCase() === 'set-cookie')
    .map((header) => header.value);
  expect(setCookies, 'la respuesta debe traer un solo Set-Cookie').toHaveLength(1);
  const value = setCookies[0];
  expect(value).toMatch(/^aes_session=;/);
  expect(value).toMatch(/;\s*HttpOnly(;|$)/i);
  expect(value).toMatch(/;\s*SameSite=Strict(;|$)/i);
  expect(value).toMatch(/;\s*Path=\/(;|$)/i);
  expect(value).toMatch(/;\s*Max-Age=0(;|$)/i);
}

test(
  'AC-01 con la sesión iniciada se ve con qué usuario se está dentro y el botón «Cerrar sesión», y al recargar el foco no se mueve',
  { tag: ['@US-003', '@US-003-AC-01'] },
  async ({ page }) => {
    await createAccount();
    await login(page);

    await expect(page.getByText('Sesión iniciada como keylor', { exact: true })).toBeVisible();
    await expect(logoutButton(page)).toBeVisible();
    await expect(logoutButton(page)).toBeEnabled();
    // La línea de conexión de EN-001 sigue visible.
    await expect(connectionLine(page)).toHaveText('Conectado con el servidor');
    await expect(page.getByRole('alert')).toHaveCount(0);

    // Al abrir la app de nuevo con la sesión iniciada, el foco no va al botón.
    await page.reload();
    await expect(sessionText(page)).toBeVisible();
    await expect(logoutButton(page)).toBeVisible();
    await expect(logoutButton(page)).not.toBeFocused();
  },
);

test(
  'AC-02 al pulsar «Cerrar sesión» se ve de inmediato «Iniciar sesión» con los campos vacíos y el foco en «Usuario», ya no se ve el usuario, al recargar sigue fuera y se puede volver a entrar',
  { tag: ['@US-003', '@US-003-AC-02'] },
  async ({ page }) => {
    await createAccount();
    await login(page);

    // Sin pedir confirmación: un solo clic.
    const response = await pressLogout(page);
    expect(response.status()).toBe(204);

    await expect(loginHeading(page)).toBeVisible();
    await expect(usernameField(page)).toHaveValue('');
    await expect(passwordField(page)).toHaveValue('');
    await expect(usernameField(page)).toBeFocused();
    // Ausencias, después del ancla positiva «Iniciar sesión».
    await expect(sessionText(page)).toHaveCount(0);
    await expect(page.getByText(LOWER_USERNAME)).toHaveCount(0);
    await expect(logoutButton(page)).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(connectionLine(page)).toHaveText('Conectado con el servidor');

    // Al recargar sigue fuera, y la API lo confirma.
    await page.reload();
    await expect(loginHeading(page)).toBeVisible();
    await expect(sessionText(page)).toHaveCount(0);
    const session = await page.request.get(SESSION_PATH);
    expect(await session.json()).toEqual({ accountExists: true, username: null });

    // Puede volver a entrar con su usuario y contraseña.
    await usernameField(page).fill(USERNAME);
    await passwordField(page).fill(PASSWORD);
    await loginButton(page).click();
    await expect(sessionText(page)).toBeVisible();
    await expect(logoutButton(page)).toBeVisible();
  },
);

test(
  'AC-02 la API cierra la sesión con 204 sin cuerpo, borra la cookie aes_session y la sesión deja de valer',
  { tag: ['@US-003', '@US-003-AC-02'] },
  async () => {
    await createAccount();
    const api = await apiLogin();
    try {
      const before = await api.get(SESSION_PATH);
      expect(await before.json()).toEqual({ accountExists: true, username: 'keylor' });

      const response = await api.delete(SESSION_PATH);
      expect(response.status()).toBe(204);
      expect(await response.text()).toBe('');
      expectClearingCookie(response);

      const after = await api.get(SESSION_PATH);
      expect(after.status()).toBe(200);
      expect(await after.json()).toEqual({ accountExists: true, username: null });
    } finally {
      await api.dispose();
    }
  },
);

test(
  'AC-03 la copia de la cookie de sesión de ese navegador deja de servir al cerrar la sesión: quien la usa ve «Iniciar sesión»',
  { tag: ['@US-003', '@US-003-AC-03'] },
  async ({ browser, page }) => {
    await createAccount();
    await login(page);
    const copied = (await page.context().cookies()).find((c) => c.name === COOKIE_NAME);
    expect(copied, 'el navegador debe tener la cookie aes_session').toBeTruthy();

    const before: BrowserContext = await browser.newContext({ baseURL: BASE_URL });
    const after: BrowserContext = await browser.newContext({ baseURL: BASE_URL });
    try {
      // Control positivo: antes de cerrar, la copia sí sirve para entrar.
      await before.addCookies([copied as Cookie]);
      const controlPage = await before.newPage();
      await controlPage.goto('/');
      await expect(sessionText(controlPage)).toBeVisible();

      const response = await pressLogout(page);
      expect(response.status()).toBe(204);
      await expect(loginHeading(page)).toBeVisible();

      // Quien usa la copia después de cerrar no entra.
      await after.addCookies([copied as Cookie]);
      const copyPage = await after.newPage();
      await copyPage.goto('/');
      await expect(loginHeading(copyPage)).toBeVisible();
      await expect(sessionText(copyPage)).toHaveCount(0);
      await expect(logoutButton(copyPage)).toHaveCount(0);

      const session = await after.request.get(SESSION_PATH);
      expect(await session.json()).toEqual({ accountExists: true, username: null });
    } finally {
      await before.close();
      await after.close();
    }
  },
);

test(
  'AC-03 la API no reconoce la sesión cerrada aunque se envíe la cookie copiada antes de cerrarla',
  { tag: ['@US-003', '@US-003-AC-03'] },
  async () => {
    await createAccount();
    const api = await apiLogin();
    let copy: APIRequestContext | undefined;
    try {
      const cookie = await sessionCookieOf(api);
      copy = await newApiContext({ Cookie: `${COOKIE_NAME}=${cookie.value}` });

      // Control positivo: antes de cerrar, la copia vale.
      const before = await copy.get(SESSION_PATH);
      expect(await before.json()).toEqual({ accountExists: true, username: 'keylor' });

      expect((await api.delete(SESSION_PATH)).status()).toBe(204);

      const after = await copy.get(SESSION_PATH);
      expect(after.status()).toBe(200);
      expect(await after.json()).toEqual({ accountExists: true, username: null });
    } finally {
      await copy?.dispose();
      await api.dispose();
    }
  },
);

test(
  'AC-04 con la sesión iniciada en dos navegadores, al cerrarla en uno se sale de ese y en el otro se sigue dentro al recargar',
  { tag: ['@US-003', '@US-003-AC-04'] },
  async ({ browser }) => {
    await createAccount();

    const first = await browser.newContext({ baseURL: BASE_URL });
    const second = await browser.newContext({ baseURL: BASE_URL });
    try {
      const firstPage = await first.newPage();
      await login(firstPage);
      const secondPage = await second.newPage();
      await login(secondPage);

      const response = await pressLogout(firstPage);
      expect(response.status()).toBe(204);
      await expect(loginHeading(firstPage)).toBeVisible();
      await expect(sessionText(firstPage)).toHaveCount(0);

      // El otro navegador sigue dentro al recargar.
      await secondPage.reload();
      await expect(sessionText(secondPage)).toBeVisible();
      await expect(logoutButton(secondPage)).toBeVisible();
      await expect(loginHeading(secondPage)).toHaveCount(0);

      const secondSession = await second.request.get(SESSION_PATH);
      expect(await secondSession.json()).toEqual({ accountExists: true, username: 'keylor' });
      const firstSession = await first.request.get(SESSION_PATH);
      expect(await firstSession.json()).toEqual({ accountExists: true, username: null });
    } finally {
      await first.close();
      await second.close();
    }
  },
);

test(
  'AC-04 la API cierra solo la sesión de la cookie enviada: las demás sesiones guardadas siguen valiendo',
  { tag: ['@US-003', '@US-003-AC-04'] },
  async () => {
    await createAccount();
    const first = await apiLogin();
    const second = await apiLogin();
    try {
      expect((await first.delete(SESSION_PATH)).status()).toBe(204);

      expect(await (await first.get(SESSION_PATH)).json()).toEqual({
        accountExists: true,
        username: null,
      });
      expect(await (await second.get(SESSION_PATH)).json()).toEqual({
        accountExists: true,
        username: 'keylor',
      });
    } finally {
      await first.dispose();
      await second.dispose();
    }
  },
);

test(
  'AC-05 si el servidor falla o no hay conexión se sigue dentro con «No se pudo cerrar la sesión. Intentar de nuevo.», el foco queda en el botón y al reintentar con el servidor disponible el aviso desaparece y se sale',
  { tag: ['@US-003', '@US-003-AC-05'] },
  async ({ page }) => {
    await createAccount();
    await login(page);

    type Mode = 'pass' | '500' | '503' | '200' | 'abort';
    let mode: Mode = 'pass';
    await page.route('**/api/session', (route) => {
      if (route.request().method() !== 'DELETE' || mode === 'pass') return route.continue();
      if (mode === 'abort') return route.abort('failed');
      if (mode === '200') {
        return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
      }
      const status = mode === '503' ? 503 : 500;
      const code = status === 503 ? 'database_unavailable' : 'internal';
      return route.fulfill({
        status,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code, message: 'Fallo del servidor.' } }),
      });
    });

    const alert = page.getByRole('alert');

    async function expectStillInside(): Promise<void> {
      // Ancla positiva: el aviso; después, las ausencias.
      await expect(alert).toHaveText(LOGOUT_FAILURE);
      await expect(sessionText(page)).toBeVisible();
      await expect(logoutButton(page)).toBeVisible();
      await expect(logoutButton(page)).toBeFocused();
      await expect(loginHeading(page)).toHaveCount(0);
      await expect(usernameField(page)).toHaveCount(0);
      await expect(connectionLine(page)).toHaveText('Conectado con el servidor');
    }

    // 503: fallo de la base.
    mode = '503';
    expect((await pressLogout(page)).status()).toBe(503);
    await expectStillInside();

    // 500: otro fallo del servidor.
    mode = '500';
    expect((await pressLogout(page)).status()).toBe(500);
    await expectStillInside();

    // Cualquier respuesta que no sea 204 es un fallo, también un 200.
    mode = '200';
    expect((await pressLogout(page)).status()).toBe(200);
    await expectStillInside();

    // Sin conexión: la petición no llega.
    mode = 'abort';
    const failed = page.waitForEvent(
      'requestfailed',
      (request) => new URL(request.url()).pathname === SESSION_PATH,
    );
    await logoutButton(page).click();
    await failed;
    await expectStillInside();

    // Como la sesión no se cerró, al recargar sigue dentro.
    mode = 'pass';
    await page.reload();
    await expect(sessionText(page)).toBeVisible();
    await expect(alert).toHaveCount(0);

    // Provocar de nuevo el fallo y reintentar con el servidor disponible.
    mode = '500';
    expect((await pressLogout(page)).status()).toBe(500);
    await expectStillInside();

    mode = 'pass';
    expect((await pressLogout(page)).status()).toBe(204);
    await expect(loginHeading(page)).toBeVisible();
    await expect(alert).toHaveCount(0);
    await expect(sessionText(page)).toHaveCount(0);
    await expect(usernameField(page)).toHaveValue('');
    await expect(usernameField(page)).toBeFocused();

    const session = await page.request.get(SESSION_PATH);
    expect(await session.json()).toEqual({ accountExists: true, username: null });
  },
);

test(
  'AC-06 con la app abierta en dos pestañas del mismo navegador, al cerrar la sesión en la otra después de cerrarla en una se ve «Iniciar sesión» sin ningún aviso',
  { tag: ['@US-003', '@US-003-AC-06'] },
  async ({ page, context }) => {
    await createAccount();
    await login(page);

    const other = await context.newPage();
    await other.goto('/');
    await expect(sessionText(other)).toBeVisible();
    await expect(logoutButton(other)).toBeVisible();

    // Se cierra la sesión en la primera pestaña.
    expect((await pressLogout(page)).status()).toBe(204);
    await expect(loginHeading(page)).toBeVisible();

    // La otra pestaña todavía muestra la sesión (no cambia sola) y pulsa «Cerrar sesión».
    await expect(sessionText(other)).toBeVisible();
    const response = await pressLogout(other);
    expect(response.status()).toBe(204);

    await expect(loginHeading(other)).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(other.getByRole('alert')).toHaveCount(0);
    await expect(other.getByText(LOGOUT_FAILURE)).toHaveCount(0);
    await expect(sessionText(other)).toHaveCount(0);
    await expect(usernameField(other)).toHaveValue('');
  },
);

test(
  'AC-06 la API responde el mismo 204 con la cookie borrada si no hay sesión: sin cookie, con una cookie desconocida o con una ya cerrada',
  { tag: ['@US-003', '@US-003-AC-06'] },
  async () => {
    await createAccount();

    // Sin cookie.
    const anonymous = await newApiContext();
    // Con una cookie que no corresponde a ninguna sesión guardada.
    const unknown = await newApiContext({ Cookie: `${COOKIE_NAME}=cookie-que-no-existe` });
    // Con una cookie de una sesión ya cerrada.
    const closed = await apiLogin();
    try {
      expect((await closed.delete(SESSION_PATH)).status()).toBe(204);

      for (const [label, api] of [
        ['sin cookie', anonymous],
        ['con una cookie desconocida', unknown],
        ['con una sesión ya cerrada', closed],
      ] as const) {
        const response = await api.delete(SESSION_PATH);
        expect(response.status(), label).toBe(204);
        expect(await response.text(), label).toBe('');
        expectClearingCookie(response);
      }
    } finally {
      await anonymous.dispose();
      await unknown.dispose();
      await closed.dispose();
    }
  },
);

// Prueba de caracterización de US-026 (AC-06): lo que ya hace el código y debe seguir igual cuando
// la sesión se recuerda 400 días. Es de US-003 porque «Cerrar sesión» nació allí; no tiene la
// etiqueta de US-026 porque pasa antes del cambio.
test(
  'AC-02 (US-026 AC-06) tras pulsar «Cerrar sesión», al cerrar el navegador por completo y volver a abrir la app se ve «Iniciar sesión»',
  { tag: ['@US-003', '@US-003-AC-02'] },
  async () => {
    await createAccount();
    const profile = new BrowserProfile();
    try {
      const first = await profile.open();
      await first.page.goto('/');
      await expect(loginHeading(first.page)).toBeVisible();
      await signIn(first.page, USERNAME, PASSWORD);
      const closed = (await first.context.cookies()).find((c) => c.name === COOKIE_NAME);
      expect(closed, 'el navegador debe tener la cookie aes_session').toBeTruthy();
      expect((await pressLogout(first.page)).status()).toBe(204);
      await expect(loginHeading(first.page)).toBeVisible();
      await profile.close();

      const second = await profile.open();
      await second.page.goto('/');
      await expect(loginHeading(second.page)).toBeVisible();
      // Ausencias, después del ancla positiva.
      await expect(sessionText(second.page)).toHaveCount(0);
      await expect(logoutButton(second.page)).toHaveCount(0);
      expect((await second.context.cookies()).some((c) => c.name === COOKIE_NAME)).toBe(false);

      const session = await second.context.request.get(SESSION_PATH);
      expect(await session.json()).toEqual({ accountExists: true, username: null });

      // Una sesión cerrada deja de servir para siempre: ni siquiera con una cookie de 400 días.
      await second.context.addCookies([
        {
          name: COOKIE_NAME,
          value: (closed as Cookie).value,
          url: BASE_URL,
          httpOnly: true,
          sameSite: 'Strict',
          expires: Math.floor(Date.now() / 1000) + 400 * 86_400,
        },
      ]);
      const consulted = second.page.waitForResponse(
        (candidate) =>
          new URL(candidate.url()).pathname === SESSION_PATH &&
          candidate.request().method() === 'GET',
      );
      await second.page.reload();
      expect(await (await consulted).json()).toEqual({ accountExists: true, username: null });
      await expect(loginHeading(second.page)).toBeVisible();
      await expect(sessionText(second.page)).toHaveCount(0);
    } finally {
      await profile.dispose();
    }
  },
);

// Prueba de caracterización de ST-002 (BUG-006): lo que ya hace el código y debe seguir igual
// tras el arreglo. Es de US-003 porque la consulta de la sesión nació allí; no tiene la etiqueta
// del lote porque pasa antes del arreglo.
test(
  'BUG-006 si la base falla al consultar la sesión, el registro sigue diciendo «no se pudo consultar la sesión» y la respuesta es 503 database_unavailable',
  { tag: ['@US-003'] },
  async ({ app }) => {
    await createAccount();
    const api = await apiLogin();
    try {
      breakSessionTable(app.dbPath);

      const response = await api.get(SESSION_PATH);
      expect(response.status()).toBe(503);
      expect((await response.json()).error.code).toBe('database_unavailable');

      await expect.poll(() => app.logs()).toContain('no se pudo consultar la sesión');
      // Ausencia, después del ancla positiva.
      expect(app.logs()).not.toContain('no se pudo cerrar la sesión');
    } finally {
      await api.dispose();
    }
  },
);

test(
  'AC-07 en escritorio la pantalla con la sesión iniciada, con y sin el aviso, no tiene incumplimientos WCAG 2.2 AA',
  { tag: ['@US-003', '@US-003-AC-07'] },
  async ({ page }) => {
    await createAccount();
    await login(page);

    const clean = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
    expect(clean.violations, describeViolations(clean.violations)).toEqual([]);

    // Con el aviso de que no se pudo cerrar la sesión.
    await failLogoutWith500(page);
    expect((await pressLogout(page)).status()).toBe(500);
    await expect(page.getByRole('alert')).toHaveText(LOGOUT_FAILURE);
    const withAlert = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
    expect(withAlert.violations, describeViolations(withAlert.violations)).toEqual([]);
  },
);

test(
  'AC-07 en un celular de 360 px la pantalla con la sesión iniciada, con y sin el aviso, no tiene incumplimientos WCAG 2.2 AA ni desplazamiento horizontal',
  { tag: ['@US-003', '@US-003-AC-07'] },
  async ({ page }) => {
    await createAccount();
    await page.setViewportSize({ width: 360, height: 740 });
    await login(page);

    await expect(logoutButton(page)).toBeVisible();
    await expectNoHorizontalScroll(page);
    const clean = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
    expect(clean.violations, describeViolations(clean.violations)).toEqual([]);

    // Con el aviso de que no se pudo cerrar la sesión.
    await failLogoutWith500(page);
    expect((await pressLogout(page)).status()).toBe(500);
    await expect(page.getByRole('alert')).toHaveText(LOGOUT_FAILURE);
    await expect(logoutButton(page)).toBeVisible();
    await expectNoHorizontalScroll(page);
    const withAlert = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
    expect(withAlert.violations, describeViolations(withAlert.violations)).toEqual([]);
  },
);

test(
  'AC-07 la sesión se puede cerrar solo con el teclado y después el foco queda en «Usuario»',
  { tag: ['@US-003', '@US-003-AC-07'] },
  async ({ page }) => {
    await createAccount();
    await login(page);

    await tabTo(page, logoutButton(page));
    await expect(logoutButton(page)).toBeFocused();
    await page.keyboard.press('Enter');

    await expect(loginHeading(page)).toBeVisible();
    await expect(usernameField(page)).toBeFocused();
    await expect(sessionText(page)).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);
  },
);

test(
  'AC-07 con el aviso visible se puede reintentar solo con el teclado (barra espaciadora) y salir',
  { tag: ['@US-003', '@US-003-AC-07'] },
  async ({ page }) => {
    await createAccount();
    await login(page);

    let failing = true;
    await page.route('**/api/session', (route) => {
      if (route.request().method() !== 'DELETE' || !failing) return route.continue();
      return route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'internal', message: 'Fallo del servidor.' } }),
      });
    });

    await tabTo(page, logoutButton(page));
    const failedResponse = page.waitForResponse(
      (candidate) =>
        new URL(candidate.url()).pathname === SESSION_PATH &&
        candidate.request().method() === 'DELETE',
    );
    await page.keyboard.press('Enter');
    expect((await failedResponse).status()).toBe(500);
    await expect(page.getByRole('alert')).toHaveText(LOGOUT_FAILURE);

    // El foco se queda en el botón: se reintenta sin volver a buscarlo.
    await expect(logoutButton(page)).toBeFocused();
    failing = false;
    await page.keyboard.press('Space');

    await expect(loginHeading(page)).toBeVisible();
    await expect(usernameField(page)).toBeFocused();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(sessionText(page)).toHaveCount(0);
  },
);
