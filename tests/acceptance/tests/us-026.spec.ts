import type { APIRequestContext, APIResponse, Cookie } from '@playwright/test';
import { test, expect, BASE_URL } from '../fixtures/app';
import { BrowserProfile } from '../support/browser';
import { breakSessionTable } from '../support/database';
import {
  COOKIE_NAME,
  PASSWORD,
  SESSION_PATH,
  USERNAME,
  apiLogin,
  createAccount,
  createAccountOnScreen,
  loginHeading,
  logoutButton,
  newApiContext,
  passwordField,
  sessionCookieOf,
  sessionText,
  setCookiesOf,
  signIn,
  usernameField,
} from '../support/session';
import { TASKS_PATH } from '../support/tasks';

// Pruebas de aceptación de US-026 («Seguir dentro aunque se cierre el navegador»). Hablan con la
// app solo a través del contrato de interfaz de specs/US-026/plan.md: la cookie `aes_session` y
// la pantalla, que no cambia. «Cerrar el navegador por completo» es cerrar un perfil de Chromium
// y abrir otro con la misma carpeta de datos (support/browser.ts).
//
// Cada prueba arranca su propio servidor con una base vacía (fixtures/app.ts), crea su cuenta y
// usa solo sus propios datos. Ninguna espera tiempo real. AC-06 es una prueba de caracterización
// y vive en us-003.spec.ts.

/** 400 días en segundos: el máximo que aceptan los navegadores (contrato de interfaz). */
const FOUR_HUNDRED_DAYS = 34_560_000;
const ONE_DAY = 86_400;

/** El `Set-Cookie` de la sesión recordada, con su valor opcional, tal como fija el contrato. */
function expectRememberingCookie(setCookies: string[], value?: string): string {
  expect(setCookies, 'la respuesta debe traer un solo Set-Cookie').toHaveLength(1);
  const header = setCookies[0];
  if (value === undefined) {
    expect(header).toMatch(new RegExp(`^${COOKIE_NAME}=[^;]+;`));
  } else {
    expect(header.startsWith(`${COOKIE_NAME}=${value};`), `el valor debe ser el mismo: ${header}`).toBe(
      true,
    );
  }
  expect(header).toMatch(new RegExp(`;\\s*Max-Age=${FOUR_HUNDRED_DAYS}(;|$)`, 'i'));
  expect(header).toMatch(/;\s*HttpOnly(;|$)/i);
  expect(header).toMatch(/;\s*SameSite=Strict(;|$)/i);
  expect(header).toMatch(/;\s*Path=\/(;|$)/i);
  return header.slice(COOKIE_NAME.length + 1).split(';')[0];
}

function expectNoSetCookie(response: APIResponse, label: string): void {
  expect(setCookiesOf(response), label).toEqual([]);
}

test(
  'AC-01 con la sesión iniciada con usuario y contraseña, al cerrar el navegador por completo y volver a abrir la app se sigue dentro, sin escribir la contraseña',
  { tag: ['@US-026', '@US-026-AC-01'] },
  async () => {
    await createAccount();
    const profile = new BrowserProfile();
    try {
      const first = await profile.open();
      await first.page.goto('/');
      await expect(loginHeading(first.page)).toBeVisible();
      await signIn(first.page, USERNAME, PASSWORD);
      await profile.close();

      const second = await profile.open();
      await second.page.goto('/');
      await expect(sessionText(second.page)).toBeVisible();
      await expect(logoutButton(second.page)).toBeVisible();
      // Ausencias, después del ancla positiva.
      await expect(loginHeading(second.page)).toHaveCount(0);
      await expect(usernameField(second.page)).toHaveCount(0);
      await expect(passwordField(second.page)).toHaveCount(0);

      const session = await second.context.request.get(SESSION_PATH);
      expect(await session.json()).toEqual({ accountExists: true, username: 'keylor' });
    } finally {
      await profile.dispose();
    }
  },
);

test(
  'AC-01 la API recuerda la sesión: al iniciar sesión, la cookie aes_session trae una caducidad de 400 días (Max-Age=34560000), HttpOnly, SameSite=Strict y Path=/',
  { tag: ['@US-026', '@US-026-AC-01'] },
  async () => {
    await createAccount();
    const api = await newApiContext();
    try {
      const response = await api.post(SESSION_PATH, {
        data: { username: USERNAME, password: PASSWORD },
      });
      expect(response.status()).toBe(200);
      expect(await response.json()).toEqual({ username: 'keylor' });
      expectRememberingCookie(setCookiesOf(response));

      // La caducidad llega al almacén de cookies del cliente.
      const stored = await sessionCookieOf(api);
      const now = Date.now() / 1000;
      expect(stored.expires).toBeGreaterThan(now + FOUR_HUNDRED_DAYS - ONE_DAY);
      expect(stored.expires).toBeLessThan(now + FOUR_HUNDRED_DAYS + ONE_DAY);
    } finally {
      await api.dispose();
    }
  },
);

test(
  'AC-02 con la cuenta recién creada, al cerrar el navegador por completo y volver a abrir la app se sigue dentro, sin escribir la contraseña',
  { tag: ['@US-026', '@US-026-AC-02'] },
  async () => {
    const profile = new BrowserProfile();
    try {
      const first = await profile.open();
      await first.page.goto('/');
      await createAccountOnScreen(first.page);
      await profile.close();

      const second = await profile.open();
      await second.page.goto('/');
      await expect(sessionText(second.page)).toBeVisible();
      await expect(logoutButton(second.page)).toBeVisible();
      // Ausencias, después del ancla positiva: ni «Iniciar sesión» ni «Crear la cuenta».
      await expect(loginHeading(second.page)).toHaveCount(0);
      await expect(second.page.getByRole('heading', { name: 'Crear la cuenta' })).toHaveCount(0);
      await expect(passwordField(second.page)).toHaveCount(0);

      const session = await second.context.request.get(SESSION_PATH);
      expect(await session.json()).toEqual({ accountExists: true, username: 'keylor' });
    } finally {
      await profile.dispose();
    }
  },
);

test(
  'AC-02 la API recuerda la sesión de la cuenta recién creada: POST /api/account responde 201 con la cookie de 400 días (Max-Age=34560000), HttpOnly, SameSite=Strict y Path=/',
  { tag: ['@US-026', '@US-026-AC-02'] },
  async () => {
    const api = await newApiContext();
    try {
      const response = await api.post('/api/account', {
        data: { username: USERNAME, password: PASSWORD },
      });
      expect(response.status()).toBe(201);
      expectRememberingCookie(setCookiesOf(response));

      const stored = await sessionCookieOf(api);
      const now = Date.now() / 1000;
      expect(stored.expires).toBeGreaterThan(now + FOUR_HUNDRED_DAYS - ONE_DAY);
      expect(stored.expires).toBeLessThan(now + FOUR_HUNDRED_DAYS + ONE_DAY);
    } finally {
      await api.dispose();
    }
  },
);

test(
  'AC-03 con una sesión a la que le queda poco tiempo en el navegador, al abrir la app el plazo empieza de nuevo: unos 400 días y la misma cookie',
  { tag: ['@US-026', '@US-026-AC-03'] },
  async ({ context, page }) => {
    await createAccount();
    const api = await apiLogin();
    try {
      const original = await sessionCookieOf(api);

      // La sesión válida, con una caducidad corta en el navegador: una hora.
      const startedAt = Date.now() / 1000;
      await context.addCookies([
        {
          name: COOKIE_NAME,
          value: original.value,
          url: BASE_URL,
          httpOnly: true,
          sameSite: 'Strict',
          expires: Math.floor(startedAt) + 3_600,
        },
      ]);
      const before = (await context.cookies()).find((c) => c.name === COOKIE_NAME) as Cookie;
      expect(before.expires, 'control: la cookie parte con una caducidad corta').toBeLessThan(
        startedAt + 2 * 3_600,
      );

      await page.goto('/');
      // Ancla positiva: la sesión sirve y la pantalla es la de siempre.
      await expect(sessionText(page)).toBeVisible();
      await expect(logoutButton(page)).toBeVisible();

      const renewed = (await context.cookies()).find((c) => c.name === COOKIE_NAME) as Cookie;
      expect(renewed, 'la cookie de sesión sigue en el navegador').toBeTruthy();
      expect(renewed.value, 'el valor no cambia: es la misma sesión').toBe(original.value);
      const now = Date.now() / 1000;
      expect(renewed.expires).toBeGreaterThan(now + FOUR_HUNDRED_DAYS - ONE_DAY);
      expect(renewed.expires).toBeLessThan(now + FOUR_HUNDRED_DAYS + ONE_DAY);
    } finally {
      await api.dispose();
    }
  },
);

test(
  'AC-03 la API renueva el plazo solo al consultar una sesión guardada: GET /api/session devuelve la misma cookie con Max-Age=34560000, y sin sesión, con una cookie desconocida, en /api/tasks o con la base caída no trae Set-Cookie',
  { tag: ['@US-026', '@US-026-AC-03'] },
  async ({ app }) => {
    await createAccount();
    const api = await apiLogin();
    let copy: APIRequestContext | undefined;
    let anonymous: APIRequestContext | undefined;
    let unknown: APIRequestContext | undefined;
    try {
      const { value } = await sessionCookieOf(api);
      copy = await newApiContext({ Cookie: `${COOKIE_NAME}=${value}` });

      // Una sesión guardada: el mismo 200 y el mismo cuerpo, y además la cookie renovada.
      const renewed = await copy.get(SESSION_PATH);
      expect(renewed.status()).toBe(200);
      expect(await renewed.json()).toEqual({ accountExists: true, username: 'keylor' });
      expect(expectRememberingCookie(setCookiesOf(renewed), value)).toBe(value);

      // Renovar una y otra vez da siempre el mismo valor.
      const again = await copy.get(SESSION_PATH);
      expect(await again.json()).toEqual({ accountExists: true, username: 'keylor' });
      expectRememberingCookie(setCookiesOf(again), value);

      // Otras rutas no renuevan la cookie.
      const tasks = await copy.get(TASKS_PATH);
      expect(tasks.status()).toBe(200);
      expectNoSetCookie(tasks, 'GET /api/tasks no renueva la cookie');

      // Sin cookie: igual que antes, sin Set-Cookie.
      anonymous = await newApiContext();
      const withoutCookie = await anonymous.get(SESSION_PATH);
      expect(withoutCookie.status()).toBe(200);
      expect(await withoutCookie.json()).toEqual({ accountExists: true, username: null });
      expectNoSetCookie(withoutCookie, 'sin cookie no se fija ninguna');

      // Con una cookie que no corresponde a ninguna sesión guardada: sin Set-Cookie.
      unknown = await newApiContext({ Cookie: `${COOKIE_NAME}=cookie-que-no-existe` });
      const unknownCookie = await unknown.get(SESSION_PATH);
      expect(unknownCookie.status()).toBe(200);
      expect(await unknownCookie.json()).toEqual({ accountExists: true, username: null });
      expectNoSetCookie(unknownCookie, 'una cookie desconocida no se renueva');

      // Con la base caída: el 503 de siempre, sin Set-Cookie.
      breakSessionTable(app.dbPath);
      const down = await copy.get(SESSION_PATH);
      expect(down.status()).toBe(503);
      expect((await down.json()).error.code).toBe('database_unavailable');
      expectNoSetCookie(down, 'con la base caída no se renueva');
    } finally {
      await copy?.dispose();
      await anonymous?.dispose();
      await unknown?.dispose();
      await api.dispose();
    }
  },
);

test(
  'AC-04 con una sesión abierta de antes (cookie sin caducidad), al abrir la app, cerrar el navegador por completo y volver a abrirla se sigue dentro, sin escribir la contraseña',
  { tag: ['@US-026', '@US-026-AC-04'] },
  async () => {
    await createAccount();
    const api = await apiLogin();
    const profile = new BrowserProfile();
    try {
      const { value } = await sessionCookieOf(api);

      const first = await profile.open();
      // Lo que tenían las sesiones de antes: una cookie de sesión, sin caducidad.
      await first.context.addCookies([
        {
          name: COOKIE_NAME,
          value,
          url: BASE_URL,
          httpOnly: true,
          sameSite: 'Strict',
          expires: -1,
        },
      ]);
      const legacy = (await first.context.cookies()).find((c) => c.name === COOKIE_NAME) as Cookie;
      expect(legacy.expires, 'control: la cookie parte sin caducidad').toBe(-1);

      await first.page.goto('/');
      await expect(sessionText(first.page)).toBeVisible();
      await profile.close();

      const second = await profile.open();
      await second.page.goto('/');
      await expect(sessionText(second.page)).toBeVisible();
      await expect(logoutButton(second.page)).toBeVisible();
      // Ausencias, después del ancla positiva.
      await expect(loginHeading(second.page)).toHaveCount(0);
      await expect(passwordField(second.page)).toHaveCount(0);

      const stored = (await second.context.cookies()).find((c) => c.name === COOKIE_NAME);
      expect(stored?.value, 'sigue siendo la misma sesión').toBe(value);
    } finally {
      await profile.dispose();
      await api.dispose();
    }
  },
);

test(
  'AC-05 al abrir la app tras cerrar el navegador por completo con el servidor fallando, la sesión no se pierde: al recargar cuando ya responde se está dentro, sin escribir la contraseña',
  { tag: ['@US-026', '@US-026-AC-05'] },
  async () => {
    await createAccount();
    const profile = new BrowserProfile();
    try {
      const first = await profile.open();
      await first.page.goto('/');
      await expect(loginHeading(first.page)).toBeVisible();
      await signIn(first.page, USERNAME, PASSWORD);
      await profile.close();

      const second = await profile.open();
      let failing = true;
      await second.context.route('**/api/session', (route) => {
        if (route.request().method() !== 'GET' || !failing) return route.fallback();
        return route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'internal', message: 'Fallo del servidor.' } }),
        });
      });

      // Se abre la app con el servidor fallando: la consulta de la sesión recibe el 500.
      const failed = second.page.waitForResponse(
        (candidate) =>
          new URL(candidate.url()).pathname === SESSION_PATH &&
          candidate.request().method() === 'GET' &&
          candidate.status() === 500,
      );
      await second.page.goto('/');
      await failed;
      expect(
        (await second.context.cookies()).some((c) => c.name === COOKIE_NAME),
        'el fallo del servidor no debe dejar al navegador sin la cookie de sesión',
      ).toBe(true);

      // El servidor ya responde: se recarga y se está dentro.
      failing = false;
      await second.page.reload();
      await expect(sessionText(second.page)).toBeVisible();
      await expect(logoutButton(second.page)).toBeVisible();
      // Ausencias, después del ancla positiva.
      await expect(loginHeading(second.page)).toHaveCount(0);
      await expect(passwordField(second.page)).toHaveCount(0);
    } finally {
      await profile.dispose();
    }
  },
);
