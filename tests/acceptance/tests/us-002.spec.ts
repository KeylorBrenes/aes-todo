import AxeBuilder from '@axe-core/playwright';
import {
  request as playwrightRequest,
  type APIRequestContext,
  type Locator,
  type Page,
  type Response,
} from '@playwright/test';
import { test, expect, BASE_URL } from '../fixtures/app';

// Pruebas de aceptación de US-002. Hablan con la app solo a través del contrato de
// interfaz de specs/US-002/plan.md: los códigos y cuerpos de POST /api/session y los
// roles, textos y estados de la pantalla «Iniciar sesión».
//
// Cada prueba parte de una cuenta ya creada por la API desde un cliente aparte, sin
// sesión en el navegador de la prueba, y usa solo sus propios datos.

// Etiquetas WCAG 2.2 AA acordadas en el contrato de EN-001 (AC-05).
const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

// Textos del contrato de interfaz de US-002 (specs/US-002/plan.md).
const USER_ERROR = 'Escribir el usuario.';
const PASSWORD_ERROR = 'Escribir la contraseña.';
const CREDENTIALS_ERROR = 'Usuario o contraseña incorrectos.';
const FAILURE_ALERT = 'No se pudo iniciar sesión. Intentar de nuevo.';

const USERNAME = 'Keylor';
const LOWER_USERNAME = USERNAME.toLowerCase();
const PASSWORD = 'Una frase larga 123';
const WRONG_PASSWORD = 'otra frase larga 456';

const SESSION_PATH = '/api/session';

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function describeViolations(violations: { id: string; help: string; nodes: unknown[] }[]): string {
  return violations
    .map((v) => `${v.id} (${v.nodes.length} nodo(s)): ${v.help}`)
    .join('\n');
}

/** Cliente HTTP sin cookies de sesión: simula a quien llega sin sesión iniciada. */
function newApiContext() {
  return playwrightRequest.newContext({ baseURL: BASE_URL });
}

/** Crea la cuenta única antes de la prueba, desde un cliente aparte (contrato de US-001). */
async function createAccount(username = USERNAME, password = PASSWORD): Promise<void> {
  const api = await newApiContext();
  try {
    const created = await api.post('/api/account', { data: { username, password } });
    expect(created.status(), 'la prueba necesita la cuenta ya creada').toBe(201);
  } finally {
    await api.dispose();
  }
}

async function postSession(
  api: APIRequestContext,
  username: string,
  password: string,
): Promise<Response> {
  return api.post(SESSION_PATH, { data: { username, password } });
}

function loginHeading(page: Page): Locator {
  return page.getByRole('heading', { name: 'Iniciar sesión' });
}
function usernameField(page: Page): Locator {
  return page.getByLabel('Usuario', { exact: true });
}
function passwordField(page: Page): Locator {
  return page.getByLabel('Contraseña', { exact: true });
}
function showPasswordButton(page: Page): Locator {
  return page.getByRole('button', { name: 'Mostrar contraseña', exact: true });
}
function loginButton(page: Page): Locator {
  return page.getByRole('button', { name: 'Iniciar sesión', exact: true });
}
function sessionText(page: Page): Locator {
  return page.getByText(`Sesión iniciada como ${LOWER_USERNAME}`, { exact: true });
}

/** Pulsa «Iniciar sesión» con la contraseña indicada y devuelve la respuesta del POST. */
async function submitLogin(page: Page, password: string): Promise<Response> {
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
async function login(page: Page, username = USERNAME, password = PASSWORD): Promise<void> {
  await usernameField(page).fill(username);
  const response = await submitLogin(page, password);
  expect(response.status()).toBe(200);
  await expect(sessionText(page)).toBeVisible();
}

const LOCKOUT_TEXT = /^Demasiados intentos fallidos\. Se puede intentar de nuevo en (\d+) segundos?\.$/;

function parseLockoutSeconds(text: string): number {
  const match = text.match(LOCKOUT_TEXT);
  expect(match, `el aviso de bloqueo no sigue el contrato: «${text}»`).not.toBeNull();
  return Number(match![1]);
}

function lockoutText(seconds: number): string {
  return `Demasiados intentos fallidos. Se puede intentar de nuevo en ${seconds} segundo${
    seconds === 1 ? '' : 's'
  }.`;
}

async function expectNoHorizontalScroll(page: Page): Promise<void> {
  const widths = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
  }));
  expect(widths.document, `scrollWidth ${widths.document} > viewport ${widths.viewport}`).toBeLessThanOrEqual(
    widths.viewport,
  );
  expect(widths.body, `body.scrollWidth ${widths.body} > viewport ${widths.viewport}`).toBeLessThanOrEqual(
    widths.viewport,
  );
}

/** Lleva el foco al control con Tab, como el dueño que navega solo con el teclado. */
async function tabTo(page: Page, target: Locator): Promise<void> {
  for (let press = 0; press < 15; press += 1) {
    const focused = await target.evaluate((el) => el === document.activeElement);
    if (focused) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

test(
  'AC-01 con la cuenta ya creada y sin sesión se ve «Iniciar sesión» con sus campos y botones, sin el formulario de crear cuenta',
  { tag: ['@US-002', '@US-002-AC-01'] },
  async ({ page }) => {
    await createAccount();
    await page.goto('/');

    await expect(loginHeading(page)).toBeVisible();
    await expect(usernameField(page)).toBeVisible();
    await expect(passwordField(page)).toBeVisible();
    await expect(showPasswordButton(page)).toBeVisible();
    await expect(loginButton(page)).toBeVisible();

    // D-05: el estado «La cuenta ya está creada.» y el alta se reemplazan por esta pantalla.
    await expect(page.getByRole('heading', { name: 'Crear la cuenta' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Crear cuenta', exact: true })).toHaveCount(0);
    await expect(page.getByLabel('Repetir la contraseña', { exact: true })).toHaveCount(0);
    await expect(page.getByText('La cuenta ya está creada.', { exact: true })).toHaveCount(0);

    // La línea de conexión de EN-001 sigue visible con el servidor conectado.
    await expect(page.getByRole('status')).toHaveText('Conectado con el servidor');
  },
);

test(
  'AC-01 si la cuenta se crea mientras se llena el formulario, al pulsar «Crear cuenta» se muestra «Iniciar sesión» con el foco en «Usuario» y sin el formulario de crear cuenta',
  { tag: ['@US-002', '@US-002-AC-01'] },
  async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Crear la cuenta' })).toBeVisible();
    await page.getByLabel('Usuario', { exact: true }).fill(USERNAME);
    await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
    await page.getByLabel('Repetir la contraseña', { exact: true }).fill(PASSWORD);

    // Alguien creó la cuenta entre la carga de la pantalla y el envío: el servidor
    // responde 409 (contrato de POST /api/account) y la app lleva a «Iniciar sesión».
    await createAccount('dueno.original');
    await page.getByRole('button', { name: 'Crear cuenta', exact: true }).click();

    await expect(loginHeading(page)).toBeVisible();
    await expect(usernameField(page)).toBeFocused();
    await expect(page.getByRole('heading', { name: 'Crear la cuenta' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Crear cuenta', exact: true })).toHaveCount(0);
    await expect(page.getByLabel('Repetir la contraseña', { exact: true })).toHaveCount(0);
  },
);

test(
  'AC-02 con el usuario en mayúsculas o minúsculas y la contraseña correcta se entra, se ve el usuario en minúsculas, el foco va al texto y al recargar sigue dentro',
  { tag: ['@US-002', '@US-002-AC-02'] },
  async ({ page }) => {
    await createAccount();
    await page.goto('/');
    await expect(loginHeading(page)).toBeVisible();

    await login(page, 'KeYlOr', PASSWORD);

    // El usuario se compara sin distinguir mayúsculas y se muestra en minúsculas.
    await expect(page.getByText('Sesión iniciada como keylor', { exact: true })).toBeVisible();
    await expect(sessionText(page)).toBeFocused();
    await expect(loginButton(page)).toHaveCount(0);

    const session = await page.request.get(SESSION_PATH);
    expect(session.status()).toBe(200);
    expect(await session.json()).toEqual({ accountExists: true, username: 'keylor' });

    await page.reload();
    await expect(page.getByText('Sesión iniciada como keylor', { exact: true })).toBeVisible();
  },
);

test(
  'AC-02 la API inicia la sesión con el usuario en mayúsculas o minúsculas, devuelve el usuario en minúsculas y deja una cookie HttpOnly, SameSite=Strict y Path=/',
  { tag: ['@US-002', '@US-002-AC-02'] },
  async () => {
    await createAccount();
    const api = await newApiContext();
    try {
      const response = await postSession(api, 'KeYlOr', PASSWORD);
      expect(response.status()).toBe(200);
      expect(await response.json()).toEqual({ username: 'keylor' });

      const cookie = (await api.cookies()).find((candidate) => candidate.name === 'aes_session');
      expect(cookie, 'la respuesta debe dejar la cookie de sesión aes_session').toBeTruthy();
      expect(cookie!.httpOnly).toBe(true);
      expect(cookie!.sameSite).toBe('Strict');
      expect(cookie!.path).toBe('/');

      const session = await api.get(SESSION_PATH);
      expect(await session.json()).toEqual({ accountExists: true, username: 'keylor' });
    } finally {
      await api.dispose();
    }
  },
);

test(
  'AC-03 con un usuario que no es el de la cuenta o una contraseña incorrecta no se entra, se ve el mismo aviso sin decir cuál falló y el usuario se conserva',
  { tag: ['@US-002', '@US-002-AC-03'] },
  async ({ page }) => {
    await createAccount();
    await page.goto('/');
    await expect(loginHeading(page)).toBeVisible();

    const alert = page.getByRole('alert');

    // Usuario que no es el de la cuenta.
    await usernameField(page).fill('otro.usuario');
    expect((await submitLogin(page, PASSWORD)).status()).toBe(401);
    await expect(alert).toHaveText(CREDENTIALS_ERROR);
    await expect(usernameField(page)).toHaveValue('otro.usuario');
    await expect(passwordField(page)).toHaveValue('');
    await expect(loginHeading(page)).toBeVisible();
    await expect(page.getByText(`Sesión iniciada como ${LOWER_USERNAME}`, { exact: true })).toHaveCount(0);

    // Contraseña incorrecta con el usuario correcto: el mismo aviso, sin decir cuál falló.
    await usernameField(page).fill(USERNAME);
    expect((await submitLogin(page, WRONG_PASSWORD)).status()).toBe(401);
    await expect(alert).toHaveText(CREDENTIALS_ERROR);
    await expect(usernameField(page)).toHaveValue(USERNAME);
    await expect(passwordField(page)).toHaveValue('');
    await expect(loginHeading(page)).toBeVisible();
  },
);

test(
  'AC-03 la API responde lo mismo con el usuario incorrecto que con la contraseña incorrecta',
  { tag: ['@US-002', '@US-002-AC-03'] },
  async () => {
    await createAccount();
    const api = await newApiContext();
    try {
      const wrongUser = await postSession(api, 'otro.usuario', PASSWORD);
      const wrongPassword = await postSession(api, USERNAME, WRONG_PASSWORD);

      expect(wrongUser.status()).toBe(401);
      expect(wrongPassword.status()).toBe(401);
      expect((await wrongUser.json()).error?.code).toBe('invalid_credentials');
      expect((await wrongPassword.json()).error?.code).toBe('invalid_credentials');

      // La respuesta es la misma en los dos casos: no revela cuál de los dos falló.
      expect(await wrongPassword.json()).toEqual(await wrongUser.json());
      expect(wrongUser.headers()['set-cookie']).toBeUndefined();
      expect(wrongPassword.headers()['set-cookie']).toBeUndefined();
    } finally {
      await api.dispose();
    }
  },
);

test(
  'AC-04 con el usuario o la contraseña vacíos no se llama a la API, no se entra y cada campo vacío muestra junto a él que hay que completarlo',
  { tag: ['@US-002', '@US-002-AC-04'] },
  async ({ page }) => {
    await createAccount();
    await page.goto('/');
    await expect(loginHeading(page)).toBeVisible();

    const posts: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && new URL(request.url()).pathname === SESSION_PATH) {
        posts.push(request.url());
      }
    });

    // Los dos campos vacíos: un aviso junto a cada uno y ninguna llamada a la API.
    await loginButton(page).click();
    const userError = page.getByText(USER_ERROR, { exact: true });
    const passwordError = page.getByText(PASSWORD_ERROR, { exact: true });
    await expect(userError.first()).toBeVisible();
    await expect(passwordError.first()).toBeVisible();
    expect(posts).toEqual([]);
    await expect(page.getByText(CREDENTIALS_ERROR, { exact: true })).toHaveCount(0);
    await expect(loginHeading(page)).toBeVisible();

    // Cada aviso es la descripción accesible de su campo y el campo queda marcado como inválido.
    await expect(usernameField(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(passwordField(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(usernameField(page)).toHaveAccessibleDescription(
      new RegExp(escapeRegExp(USER_ERROR)),
    );
    await expect(passwordField(page)).toHaveAccessibleDescription(
      new RegExp(escapeRegExp(PASSWORD_ERROR)),
    );

    // Solo el campo que sigue vacío conserva el aviso.
    await usernameField(page).fill(USERNAME);
    await loginButton(page).click();
    await expect(passwordError.first()).toBeVisible();
    await expect(userError.first()).toBeHidden();
    expect(posts).toEqual([]);

    await passwordField(page).fill(PASSWORD);
    await loginButton(page).click();
    await expect(page.getByText(`Sesión iniciada como ${LOWER_USERNAME}`, { exact: true })).toBeVisible();
  },
);

test(
  'AC-04 los campos no se recortan: un espacio no cuenta como vacío y se envía tal cual',
  { tag: ['@US-002', '@US-002-AC-04'] },
  async ({ page }) => {
    await createAccount();
    await page.goto('/');
    await expect(loginHeading(page)).toBeVisible();

    const posted: { username: string; password: string }[] = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && new URL(request.url()).pathname === SESSION_PATH) {
        try {
          posted.push(request.postDataJSON() as { username: string; password: string });
        } catch {
          /* sin cuerpo JSON: no es una petición del formulario */
        }
      }
    });

    // Un espacio en el usuario no es «vacío»: se envía tal cual y el servidor no lo acepta.
    await usernameField(page).fill(' ');
    expect((await submitLogin(page, PASSWORD)).status()).toBe(401);
    expect(posted).toEqual([{ username: ' ', password: PASSWORD }]);
    await expect(page.getByRole('alert')).toHaveText(CREDENTIALS_ERROR);

    // Un espacio en la contraseña tampoco es «vacío» ni se recorta.
    await usernameField(page).fill(USERNAME);
    expect((await submitLogin(page, ' ')).status()).toBe(401);
    expect(posted[1]).toEqual({ username: USERNAME, password: ' ' });
    await expect(page.getByRole('alert')).toHaveText(CREDENTIALS_ERROR);
    await expect(page.getByText(PASSWORD_ERROR, { exact: true })).toHaveCount(0);
  },
);

test(
  'AC-05 tras 5 fallos seguidos no se puede intentar durante el minuto ni con la contraseña correcta, y se ve cuánto falta',
  { tag: ['@US-002', '@US-002-AC-05'] },
  async ({ page }) => {
    await createAccount();
    await page.goto('/');
    await expect(loginHeading(page)).toBeVisible();
    await usernameField(page).fill(USERNAME);

    const alert = page.getByRole('alert');

    for (let attempt = 0; attempt < 4; attempt += 1) {
      expect((await submitLogin(page, WRONG_PASSWORD)).status()).toBe(401);
      await expect(alert).toHaveText(CREDENTIALS_ERROR);
    }

    // El 5.º fallo seguido ya muestra el bloqueo, con el tiempo que falta.
    expect((await submitLogin(page, WRONG_PASSWORD)).status()).toBe(429);
    await expect(alert).toHaveText(LOCKOUT_TEXT);
    const seconds = parseLockoutSeconds((await alert.textContent()) ?? '');
    expect(seconds).toBeGreaterThanOrEqual(1);
    expect(seconds).toBeLessThanOrEqual(60);

    // Con la contraseña correcta tampoco se entra mientras dura el bloqueo.
    expect((await submitLogin(page, PASSWORD)).status()).toBe(429);
    await expect(alert).toHaveText(LOCKOUT_TEXT);
    const remaining = parseLockoutSeconds((await alert.textContent()) ?? '');
    expect(remaining).toBeGreaterThanOrEqual(1);
    expect(remaining).toBeLessThanOrEqual(seconds);
    await expect(loginHeading(page)).toBeVisible();

    // La API confirma que este navegador sigue sin sesión.
    const session = await page.request.get(SESSION_PATH);
    expect(await session.json()).toEqual({ accountExists: true, username: null });
  },
);

test(
  'AC-05 la API responde 429 en el 5.º fallo y en cualquier intento del bloqueo, con retryAfter y Retry-After iguales',
  { tag: ['@US-002', '@US-002-AC-05'] },
  async () => {
    await createAccount();
    const api = await newApiContext();
    try {
      for (let attempt = 1; attempt <= 4; attempt += 1) {
        expect((await postSession(api, USERNAME, WRONG_PASSWORD)).status()).toBe(401);
      }

      const fifth = await postSession(api, USERNAME, WRONG_PASSWORD);
      expect(fifth.status()).toBe(429);
      const body = await fifth.json();
      expect(body.error?.code).toBe('too_many_attempts');
      expect(Number.isInteger(body.error?.retryAfter)).toBe(true);
      expect(body.error.retryAfter).toBeGreaterThanOrEqual(1);
      expect(body.error.retryAfter).toBeLessThanOrEqual(60);
      expect(fifth.headers()['retry-after']).toBe(String(body.error.retryAfter));

      // Durante el bloqueo se rechaza sin comprobar las credenciales, también las correctas.
      const correct = await postSession(api, USERNAME, PASSWORD);
      expect(correct.status()).toBe(429);
      const correctBody = await correct.json();
      expect(correctBody.error?.code).toBe('too_many_attempts');
      expect(Number.isInteger(correctBody.error?.retryAfter)).toBe(true);
      expect(correctBody.error.retryAfter).toBeGreaterThanOrEqual(1);
      expect(correctBody.error.retryAfter).toBeLessThanOrEqual(body.error.retryAfter);
      expect(correct.headers()['retry-after']).toBe(String(correctBody.error.retryAfter));
      expect(correct.headers()['set-cookie']).toBeUndefined();
    } finally {
      await api.dispose();
    }
  },
);

test(
  'AC-05 el aviso de bloqueo usa «1 segundo» en singular y el número que indica el servidor en plural',
  { tag: ['@US-002', '@US-002-AC-05'] },
  async ({ page }) => {
    await createAccount();
    await page.goto('/');
    await expect(loginHeading(page)).toBeVisible();
    await usernameField(page).fill(USERNAME);

    let retryAfter = 1;
    await page.route('**/api/session', (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      return route.fulfill({
        status: 429,
        contentType: 'application/json',
        headers: { 'Retry-After': String(retryAfter) },
        body: JSON.stringify({
          error: {
            code: 'too_many_attempts',
            message: 'Demasiados intentos fallidos.',
            retryAfter,
          },
        }),
      });
    });

    // 1 segundo: singular.
    expect((await submitLogin(page, PASSWORD)).status()).toBe(429);
    await expect(page.getByRole('alert')).toHaveText(lockoutText(1));

    // El número de segundos que dice el servidor se muestra en plural y el botón sigue disponible.
    retryAfter = 45;
    expect((await submitLogin(page, PASSWORD)).status()).toBe(429);
    await expect(page.getByRole('alert')).toHaveText(lockoutText(45));
    await expect(loginButton(page)).toBeEnabled();
    await expect(loginHeading(page)).toBeVisible();
  },
);

test.describe('AC-05 con LOGIN_LOCKOUT_SECONDS=4', () => {
  test.use({ loginLockoutSeconds: 4 });

  test(
    'AC-05 el aviso dice cuánto falta, no se actualiza solo y, pasado el tiempo, se entra con la contraseña correcta',
    { tag: ['@US-002', '@US-002-AC-05'] },
    async ({ page }) => {
      await createAccount();
      await page.goto('/');
      await expect(loginHeading(page)).toBeVisible();
      await usernameField(page).fill(USERNAME);

      const alert = page.getByRole('alert');

      for (let attempt = 0; attempt < 4; attempt += 1) {
        expect((await submitLogin(page, WRONG_PASSWORD)).status()).toBe(401);
      }
      expect((await submitLogin(page, WRONG_PASSWORD)).status()).toBe(429);
      await expect(alert).toHaveText(LOCKOUT_TEXT);

      const first = parseLockoutSeconds((await alert.textContent()) ?? '');
      expect(first).toBeGreaterThanOrEqual(1);
      expect(first).toBeLessThanOrEqual(4);

      // El número no se actualiza solo.
      await page.waitForTimeout(1_200);
      expect(parseLockoutSeconds((await alert.textContent()) ?? '')).toBe(first);

      // Otro intento antes de tiempo, con la contraseña correcta, vuelve a mostrar el tiempo restante.
      expect((await submitLogin(page, PASSWORD)).status()).toBe(429);
      await expect(alert).toHaveText(LOCKOUT_TEXT);
      const remaining = parseLockoutSeconds((await alert.textContent()) ?? '');
      expect(remaining).toBeGreaterThanOrEqual(1);
      expect(remaining).toBeLessThan(first);

      // Pasado el bloqueo, con la contraseña correcta, se entra.
      await page.waitForTimeout((first + 1) * 1_000);
      expect((await submitLogin(page, PASSWORD)).status()).toBe(200);
      await expect(page.getByText(`Sesión iniciada como ${LOWER_USERNAME}`, { exact: true })).toBeVisible();
    },
  );
});

test(
  'AC-05 entrar bien vuelve a contar desde cero: tras 4 fallos y un inicio correcto, otros 4 fallos no bloquean',
  { tag: ['@US-002', '@US-002-AC-05'] },
  async () => {
    await createAccount();
    const api = await newApiContext();
    try {
      for (let attempt = 0; attempt < 4; attempt += 1) {
        expect((await postSession(api, USERNAME, WRONG_PASSWORD)).status()).toBe(401);
      }
      expect((await postSession(api, USERNAME, PASSWORD)).status()).toBe(200);

      for (let attempt = 0; attempt < 4; attempt += 1) {
        expect((await postSession(api, USERNAME, WRONG_PASSWORD)).status()).toBe(401);
      }
      expect((await postSession(api, USERNAME, PASSWORD)).status()).toBe(200);
    } finally {
      await api.dispose();
    }
  },
);

test(
  'AC-06 si el servidor falla o no hay conexión se ve «No se pudo iniciar sesión. Intentar de nuevo.», lo escrito se conserva y al reintentar se entra',
  { tag: ['@US-002', '@US-002-AC-06'] },
  async ({ page }) => {
    await createAccount();
    await page.goto('/');
    await expect(loginHeading(page)).toBeVisible();

    type Mode = 'pass' | '500' | '503' | 'abort';
    let mode: Mode = 'pass';
    await page.route('**/api/session', (route) => {
      if (route.request().method() !== 'POST' || mode === 'pass') return route.continue();
      if (mode === 'abort') return route.abort('failed');
      const status = mode === '503' ? 503 : 500;
      const code = status === 503 ? 'database_unavailable' : 'internal';
      return route.fulfill({
        status,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code, message: 'Fallo del servidor.' } }),
      });
    });

    const alert = page.getByRole('alert');
    await usernameField(page).fill(USERNAME);

    // 503: fallo de la base.
    mode = '503';
    expect((await submitLogin(page, PASSWORD)).status()).toBe(503);
    await expect(alert).toHaveText(FAILURE_ALERT);
    await expect(usernameField(page)).toHaveValue(USERNAME);
    await expect(passwordField(page)).toHaveValue(PASSWORD);
    await expect(loginHeading(page)).toBeVisible();

    // 500: otro fallo del servidor.
    mode = '500';
    expect((await submitLogin(page, PASSWORD)).status()).toBe(500);
    await expect(alert).toHaveText(FAILURE_ALERT);
    await expect(usernameField(page)).toHaveValue(USERNAME);
    await expect(passwordField(page)).toHaveValue(PASSWORD);

    // Sin conexión: la petición no llega.
    mode = 'abort';
    const failed = page.waitForEvent(
      'requestfailed',
      (request) => new URL(request.url()).pathname === SESSION_PATH,
    );
    await loginButton(page).click();
    await failed;
    await expect(alert).toHaveText(FAILURE_ALERT);
    await expect(usernameField(page)).toHaveValue(USERNAME);
    await expect(passwordField(page)).toHaveValue(PASSWORD);

    // Con el servidor disponible, al volver a pulsar el aviso desaparece y se entra.
    mode = 'pass';
    expect((await submitLogin(page, PASSWORD)).status()).toBe(200);
    await expect(alert).toHaveCount(0);
    await expect(page.getByText(`Sesión iniciada como ${LOWER_USERNAME}`, { exact: true })).toBeVisible();
  },
);

test(
  'AC-07 cada navegador tiene su sesión: entrar en otro no cierra la del primero y esta sigue al recargar',
  { tag: ['@US-002', '@US-002-AC-07'] },
  async ({ browser }) => {
    await createAccount();

    const first = await browser.newContext({ baseURL: BASE_URL });
    const second = await browser.newContext({ baseURL: BASE_URL });
    try {
      const firstPage = await first.newPage();
      await firstPage.goto('/');
      await expect(loginHeading(firstPage)).toBeVisible();
      await login(firstPage);

      const firstCookie = (await first.cookies()).find((cookie) => cookie.name === 'aes_session');
      expect(firstCookie, 'el primer navegador debe tener su cookie de sesión').toBeTruthy();

      // Entrar en el segundo navegador no cierra la sesión del primero.
      const secondPage = await second.newPage();
      await secondPage.goto('/');
      await expect(loginHeading(secondPage)).toBeVisible();
      await login(secondPage);

      const secondCookie = (await second.cookies()).find((cookie) => cookie.name === 'aes_session');
      expect(secondCookie, 'el segundo navegador debe tener su propia cookie de sesión').toBeTruthy();
      expect(secondCookie!.value).not.toBe(firstCookie!.value);

      // La sesión del primero sigue valiendo para la API y sigue al recargar.
      const firstSession = await first.request.get(SESSION_PATH);
      expect(await firstSession.json()).toEqual({ accountExists: true, username: 'keylor' });
      await firstPage.reload();
      await expect(sessionText(firstPage)).toBeVisible();

      const secondSession = await second.request.get(SESSION_PATH);
      expect(await secondSession.json()).toEqual({ accountExists: true, username: 'keylor' });
    } finally {
      await first.close();
      await second.close();
    }
  },
);

test(
  'AC-08 en escritorio la pantalla vacía, con errores y con un aviso no tiene incumplimientos WCAG 2.2 AA',
  { tag: ['@US-002', '@US-002-AC-08'] },
  async ({ page }) => {
    await createAccount();
    await page.goto('/');
    await expect(loginHeading(page)).toBeVisible();

    const empty = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
    expect(empty.violations, describeViolations(empty.violations)).toEqual([]);

    // Con los avisos de los campos vacíos.
    await loginButton(page).click();
    await expect(page.getByText(USER_ERROR, { exact: true }).first()).toBeVisible();
    const withErrors = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
    expect(withErrors.violations, describeViolations(withErrors.violations)).toEqual([]);

    // Con el aviso de datos incorrectos.
    await usernameField(page).fill(USERNAME);
    expect((await submitLogin(page, WRONG_PASSWORD)).status()).toBe(401);
    await expect(page.getByRole('alert')).toHaveText(CREDENTIALS_ERROR);
    const withAlert = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
    expect(withAlert.violations, describeViolations(withAlert.violations)).toEqual([]);
  },
);

test(
  'AC-08 en un celular de 360 px la pantalla vacía, con errores y con un aviso no tiene incumplimientos WCAG 2.2 AA ni desplazamiento horizontal',
  { tag: ['@US-002', '@US-002-AC-08'] },
  async ({ page }) => {
    await createAccount();
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('/');
    await expect(loginHeading(page)).toBeVisible();

    await expectNoHorizontalScroll(page);
    const empty = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
    expect(empty.violations, describeViolations(empty.violations)).toEqual([]);

    // Con los avisos de los campos vacíos.
    await loginButton(page).click();
    await expect(page.getByText(USER_ERROR, { exact: true }).first()).toBeVisible();
    await expectNoHorizontalScroll(page);
    const withErrors = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
    expect(withErrors.violations, describeViolations(withErrors.violations)).toEqual([]);

    // Con el aviso de datos incorrectos.
    await usernameField(page).fill(USERNAME);
    expect((await submitLogin(page, WRONG_PASSWORD)).status()).toBe(401);
    await expect(page.getByRole('alert')).toHaveText(CREDENTIALS_ERROR);
    await expectNoHorizontalScroll(page);
    const withAlert = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
    expect(withAlert.violations, describeViolations(withAlert.violations)).toEqual([]);
  },
);

test(
  'AC-08 todo el inicio de sesión se puede hacer solo con el teclado',
  { tag: ['@US-002', '@US-002-AC-08'] },
  async ({ page }) => {
    await createAccount();
    await page.goto('/');
    await expect(loginHeading(page)).toBeVisible();

    // Enviar vacío solo con el teclado: aparecen los avisos de los campos.
    await tabTo(page, loginButton(page));
    await page.keyboard.press('Enter');
    await expect(page.getByText(USER_ERROR, { exact: true }).first()).toBeVisible();
    await expect(page.getByText(PASSWORD_ERROR, { exact: true }).first()).toBeVisible();

    // Escribir unas credenciales incorrectas y mostrar/ocultar la contraseña con el teclado.
    await tabTo(page, usernameField(page));
    await page.keyboard.type(USERNAME);
    await tabTo(page, passwordField(page));
    await page.keyboard.type(WRONG_PASSWORD);

    await tabTo(page, showPasswordButton(page));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Ocultar contraseña', exact: true })).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(showPasswordButton(page)).toBeVisible();

    await tabTo(page, loginButton(page));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('alert')).toHaveText(CREDENTIALS_ERROR);

    // Corregir la contraseña y entrar, todo con el teclado.
    await tabTo(page, passwordField(page));
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type(PASSWORD);
    await tabTo(page, loginButton(page));
    await page.keyboard.press('Enter');

    await expect(sessionText(page)).toBeVisible();
    await expect(sessionText(page)).toBeFocused();
  },
);
