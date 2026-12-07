import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { test, expect } from '../fixtures/app';
import {
  LOCKOUT_TEXT,
  lockoutText,
  parseLockoutSeconds,
  secondsText,
} from '../support/lockout';
import {
  WCAG_22_AA,
  describeViolations,
  expectNoHorizontalScroll,
  tabTo,
} from '../support/screen';
import {
  LOWER_USERNAME,
  PASSWORD,
  SESSION_PATH,
  USERNAME,
  createAccount,
  loginButton,
  loginHeading,
  passwordField,
  sessionText,
  submitLogin,
  usernameField,
} from '../support/session';

// Pruebas de aceptación de US-025. Hablan con la app solo a través del contrato de
// interfaz de specs/US-025/plan.md: el aviso role="alert" con «N segundos», la región
// aria-live="polite" sin role="status" para el final y los textos de la pantalla.
//
// La cuenta atrás se comprueba con el reloj simulado de Playwright (page.clock): se
// instala antes de `goto` y se detiene con `pauseAt` en una hora posterior (instalar no
// detiene el reloj: sigue en tiempo real) antes de provocar el 429, para que los números
// exactos no dependan de lo que tarde la CI. Se avanza con `runFor` (segundos que pasan)
// y se salta con `fastForward` (pestaña dormida o equipo suspendido). Las respuestas 429
// se interceptan en el navegador porque el servidor usa el reloj real. Una prueba de
// AC-02 va de punta a punta con el servidor real y LOGIN_LOCKOUT_SECONDS=4.

const WRONG_PASSWORD = 'otra frase larga 456';
const FINISH_TEXT = 'Ya se puede intentar de nuevo.';
const FAILURE_ALERT = 'No se pudo iniciar sesión. Intentar de nuevo.';
const PASSWORD_ERROR = 'Escribir la contraseña.';

/** Cuerpo y cabeceras del 429 del contrato de POST /api/session (US-002). */
function tooManyAttempts(retryAfter: number) {
  return {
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
  };
}

/** Fallo del servidor del contrato de POST /api/session (US-002). */
function serverFailure(status: 500 | 503) {
  return {
    status,
    contentType: 'application/json',
    body: JSON.stringify({
      error: {
        code: status === 503 ? 'database_unavailable' : 'internal',
        message: 'Fallo del servidor.',
      },
    }),
  };
}

/** Instala y detiene el reloj simulado, y abre la pantalla de inicio de sesión. */
async function openApp(page: Page): Promise<void> {
  // `install` no detiene el reloj: sigue en tiempo real. Se instala antes de `goto` y se
  // detiene después, en una hora posterior, como recomienda Playwright.
  await page.clock.install({ time: new Date('2026-12-07T12:00:00.000Z') });
  await page.goto('/');
  await expect(loginHeading(page)).toBeVisible();
  await page.clock.pauseAt(new Date('2026-12-07T12:00:01.000Z'));
}

/** Provoca el bloqueo con la primera respuesta 429 y devuelve el aviso ya visible. */
async function startLockout(page: Page, retryAfter: number): Promise<Locator> {
  await usernameField(page).fill(USERNAME);
  const response = await submitLogin(page, PASSWORD);
  expect(response.status()).toBe(429);
  const alert = page.getByRole('alert');
  await expect(alert).toHaveText(lockoutText(retryAfter));
  return alert;
}

/**
 * Región viva del final de la espera: aria-live="polite" y sin role="status" (ese papel
 * lo tiene solo la línea de conexión). El contrato la describe dentro del formulario.
 */
function finishRegion(page: Page): Locator {
  return page.locator('[aria-live="polite"]:not([role="status"])');
}

/** Texto del aviso sin el trozo que cambia cada segundo (el que va bajo aria-live="off"). */
async function fixedTextOf(alert: Locator): Promise<string> {
  return alert.evaluate((element) => {
    const clone = element.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('[aria-live="off"]').forEach((node) => node.remove());
    return (clone.textContent ?? '').trim();
  });
}

/**
 * Analiza la accesibilidad con el reloj en marcha: `axe` usa temporizadores que el reloj
 * detenido nunca dispararía (se comprobó: el análisis no termina). Se reanuda solo durante
 * el análisis y se vuelve a detener en una hora posterior, para no depender del tiempo real.
 */
async function analyzeClockPaused(page: Page) {
  await page.clock.resume();
  try {
    return await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  } finally {
    const now = await page.evaluate(() => Date.now());
    await page.clock.pauseAt(new Date(now + 1_000));
  }
}

test(
  'AC-01 el número baja de uno en uno cada segundo, con «1 segundo» en singular, sin recargar la página y conservando lo escrito y el cursor',
  { tag: ['@US-025', '@US-025-AC-01'] },
  async ({ page }) => {
    await createAccount();
    await page.route('**/api/session', (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      return route.fulfill(tooManyAttempts(3));
    });

    await openApp(page);
    // Marca en la ventana que solo sobrevive si no se recarga la página.
    await page.evaluate(() => {
      (window as unknown as { __aesNoReload?: string }).__aesNoReload = 'sigue';
    });

    const alert = await startLockout(page, 3);

    // Lo que se escribe mientras corre la cuenta y la posición del cursor.
    await usernameField(page).fill(USERNAME);
    await page.keyboard.press('Home');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    const cursor = await usernameField(page).evaluate((input: HTMLInputElement) => input.selectionStart);

    await page.clock.runFor(1_000);
    await expect(alert).toHaveText(lockoutText(2));
    await expect(usernameField(page)).toHaveValue(USERNAME);
    await expect(usernameField(page)).toHaveJSProperty('selectionStart', cursor);
    await expect(usernameField(page)).toBeFocused();

    // Al segundo siguiente queda «1 segundo», en singular.
    await page.clock.runFor(1_000);
    await expect(alert).toHaveText(lockoutText(1));
    await expect(usernameField(page)).toHaveValue(USERNAME);
    await expect(usernameField(page)).toHaveJSProperty('selectionStart', cursor);

    // La página no se recargó: la marca de la ventana sigue ahí.
    expect(
      await page.evaluate(() => (window as unknown as { __aesNoReload?: string }).__aesNoReload),
    ).toBe('sigue');
  },
);

test(
  'AC-02 al llegar a 0 el aviso desaparece y se entra con la contraseña correcta',
  { tag: ['@US-025', '@US-025-AC-02'] },
  async ({ page }) => {
    await createAccount();
    let posts = 0;
    await page.route('**/api/session', (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      posts += 1;
      // El primer intento simula el bloqueo; al terminar, el servidor real atiende.
      if (posts === 1) return route.fulfill(tooManyAttempts(2));
      return route.continue();
    });

    await openApp(page);
    const alert = await startLockout(page, 2);

    await page.clock.runFor(1_000);
    await expect(alert).toHaveText(lockoutText(1));

    // Ancla positiva (el aviso estaba con 1 segundo) antes de comprobar su ausencia.
    await page.clock.runFor(1_000);
    await expect(alert).toHaveCount(0);

    expect((await submitLogin(page, PASSWORD)).status()).toBe(200);
    await expect(sessionText(page)).toBeVisible();
  },
);

test.describe('AC-02 con LOGIN_LOCKOUT_SECONDS=4', () => {
  test.use({ loginLockoutSeconds: 4 });

  test(
    'AC-02 de punta a punta, al terminar la espera real el aviso desaparece y se entra con la contraseña correcta',
    { tag: ['@US-025', '@US-025-AC-02'] },
    async ({ page }) => {
      await createAccount();
      await page.goto('/');
      await expect(loginHeading(page)).toBeVisible();
      await usernameField(page).fill(USERNAME);

      for (let attempt = 0; attempt < 4; attempt += 1) {
        expect((await submitLogin(page, WRONG_PASSWORD)).status()).toBe(401);
      }
      expect((await submitLogin(page, WRONG_PASSWORD)).status()).toBe(429);

      const alert = page.getByRole('alert');
      await expect(alert).toHaveText(LOCKOUT_TEXT);
      const seconds = parseLockoutSeconds((await alert.textContent()) ?? '');
      expect(seconds).toBeGreaterThanOrEqual(1);
      expect(seconds).toBeLessThanOrEqual(4);

      // La cuenta atrás termina sola: el aviso desaparece. Se le da una espera propia y
      // suficiente (la cuenta es de 4 s, con el tic de cada segundo); el navegador empieza
      // a contar después que el servidor, así que al llegar a 0 el servidor ya permite entrar.
      await expect(alert).toHaveCount(0, { timeout: 10_000 });

      expect((await submitLogin(page, PASSWORD)).status()).toBe(200);
      await expect(sessionText(page)).toBeVisible();
    },
  );
});

test(
  'AC-03 con los campos completos, pulsar «Iniciar sesión» durante la espera no entra y la cuenta sigue visible hasta la respuesta, que la reinicia con el tiempo del servidor',
  { tag: ['@US-025', '@US-025-AC-03'] },
  async ({ page }) => {
    await createAccount();
    let posts = 0;
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/api/session', async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      posts += 1;
      if (posts === 1) return route.fulfill(tooManyAttempts(10));
      await gate;
      return route.fulfill(tooManyAttempts(30));
    });

    await openApp(page);
    const alert = await startLockout(page, 10);

    await page.clock.runFor(2_000);
    await expect(alert).toHaveText(lockoutText(8));

    // Envía con los campos completos, pero el servidor tarda en responder.
    const answered = page.waitForResponse(
      (candidate) =>
        new URL(candidate.url()).pathname === SESSION_PATH &&
        candidate.request().method() === 'POST',
    );
    await passwordField(page).fill(PASSWORD);
    await loginButton(page).click();

    // Hasta la respuesta, no entra y la cuenta sigue desde donde iba.
    await expect(alert).toHaveText(lockoutText(8));
    await expect(page.getByText(`Sesión iniciada como ${LOWER_USERNAME}`, { exact: true })).toHaveCount(0);

    release();
    expect((await answered).status()).toBe(429);

    // La respuesta 429 reinicia la cuenta con el tiempo que dice el servidor.
    await expect(alert).toHaveText(lockoutText(30));
    await page.clock.runFor(1_000);
    await expect(alert).toHaveText(lockoutText(29));
    await expect(page.getByText(`Sesión iniciada como ${LOWER_USERNAME}`, { exact: true })).toHaveCount(0);
  },
);

test(
  'AC-03 con un campo vacío, pulsar «Iniciar sesión» durante la espera no envía nada, avisa del campo y la cuenta sigue desde donde iba',
  { tag: ['@US-025', '@US-025-AC-03'] },
  async ({ page }) => {
    await createAccount();
    const posts: string[] = [];
    await page.route('**/api/session', (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      posts.push(route.request().url());
      return route.fulfill(tooManyAttempts(60));
    });

    await openApp(page);
    const alert = await startLockout(page, 60);

    await page.clock.runFor(1_000);
    await expect(alert).toHaveText(lockoutText(59));

    const sentBefore = posts.length;
    await passwordField(page).fill('');
    await loginButton(page).click();

    // Aviso junto al campo vacío, sin petición y sin borrar la cuenta: al pasar otro
    // segundo la cuenta sigue bajando desde donde iba (59 → 58).
    await expect(page.getByText(PASSWORD_ERROR, { exact: true }).first()).toBeVisible();
    expect(posts.length).toBe(sentBefore);
    await page.clock.runFor(1_000);
    await expect(alert).toHaveText(lockoutText(58));
    await expect(usernameField(page)).toHaveValue(USERNAME);
    await expect(page.getByText(`Sesión iniciada como ${LOWER_USERNAME}`, { exact: true })).toHaveCount(0);
  },
);

test(
  'AC-04 al volver a la pestaña tras una pausa se ve el tiempo que falta de verdad y, si la espera ya pasó, no hay aviso',
  { tag: ['@US-025', '@US-025-AC-04'] },
  async ({ page }) => {
    await createAccount();
    await page.route('**/api/session', (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      return route.fulfill(tooManyAttempts(60));
    });

    await openApp(page);
    const alert = await startLockout(page, 60);

    await page.clock.runFor(5_000);
    await expect(alert).toHaveText(lockoutText(55));

    // El equipo se suspende 10 s: los temporizadores intermedios no se ejecutan.
    await page.clock.fastForward(10_000);
    await expect(alert).toHaveText(lockoutText(45));

    // Pasa de largo el final de la espera mientras la pestaña no se actualiza.
    await page.clock.fastForward(50_000);
    await expect(alert).toHaveCount(0);
    await expect(loginHeading(page)).toBeVisible();
  },
);

test(
  'AC-05 el aviso se anuncia al aparecer, no cada segundo y, al terminar, se anuncia «Ya se puede intentar de nuevo.» sin verse en pantalla',
  { tag: ['@US-025', '@US-025-AC-05'] },
  async ({ page }) => {
    await createAccount();
    await page.route('**/api/session', (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      return route.fulfill(tooManyAttempts(2));
    });

    await openApp(page);

    // Desde que se muestra el formulario existe la región del final, vacía.
    const finish = finishRegion(page);
    await expect(finish).toHaveCount(1);
    await expect(finish).toHaveText('');

    const alert = await startLockout(page, 2);
    // El aviso es una región viva: se anuncia al aparecer.
    await expect(alert).toHaveAttribute('role', 'alert');
    // Solo cambia el número, que va bajo aria-live="off" para no anunciarse cada segundo.
    const counter = alert.locator('[aria-live="off"]');
    await expect(counter).toHaveText(secondsText(2));
    const fixed = await fixedTextOf(alert);
    expect(fixed).toContain('Demasiados intentos fallidos. Se puede intentar de nuevo en');
    expect(fixed).not.toMatch(/\d/);

    // (a) Cada respuesta 429 inserta un `alert` nuevo para que se anuncie otra vez: se
    // marca el nodo actual y, tras el siguiente 429, ese nodo ya no está en la página.
    await alert.evaluate((node) => node.setAttribute('data-alerta-anterior', '1'));
    expect((await submitLogin(page, PASSWORD)).status()).toBe(429);
    await expect(page.locator('[data-alerta-anterior="1"]')).toHaveCount(0);
    // Ancla positiva: el aviso nuevo sigue con la cuenta desde el tiempo del servidor.
    await expect(alert).toHaveText(lockoutText(2));
    await expect(counter).toHaveText(secondsText(2));
    expect(await fixedTextOf(alert)).toBe(fixed);

    await page.clock.runFor(1_000);
    await expect(alert).toHaveText(lockoutText(1));
    await expect(counter).toHaveText(secondsText(1));
    expect(await fixedTextOf(alert)).toBe(fixed);

    // Ancla positiva (el aviso estaba) antes de comprobar que desaparece.
    await page.clock.runFor(1_000);
    await expect(alert).toHaveCount(0);
    await expect(finish).toHaveText(FINISH_TEXT);

    // El texto final no se ve en pantalla: la región está recortada a 1 px.
    const box = await finish.boundingBox();
    expect(box, 'la región del final debe existir para que el lector de pantalla la anuncie').not.toBeNull();
    expect(box!.width).toBeLessThanOrEqual(1);
    expect(box!.height).toBeLessThanOrEqual(1);

    // (b) El siguiente envío del formulario vacía la región del final.
    expect((await submitLogin(page, PASSWORD)).status()).toBe(429);
    // Ancla positiva: el 429 ya repuso el aviso antes de mirar la región.
    await expect(alert).toHaveText(lockoutText(2));
    await expect(finish).toHaveText('');
  },
);

test(
  'AC-06 en escritorio, con la cuenta en marcha y terminada, no hay incumplimientos de WCAG 2.2 AA',
  { tag: ['@US-025', '@US-025-AC-06'] },
  async ({ page }) => {
    await createAccount();
    await page.route('**/api/session', (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      return route.fulfill(tooManyAttempts(60));
    });

    await openApp(page);
    const alert = await startLockout(page, 60);

    const running = await analyzeClockPaused(page);
    expect(running.violations, describeViolations(running.violations)).toEqual([]);

    await page.clock.runFor(60_000);
    await expect(alert).toHaveCount(0);
    await expect(finishRegion(page)).toHaveText(FINISH_TEXT);

    const finished = await analyzeClockPaused(page);
    expect(finished.violations, describeViolations(finished.violations)).toEqual([]);
  },
);

test(
  'AC-06 en un celular de 360 px, con la cuenta en marcha y terminada, no hay incumplimientos de WCAG 2.2 AA ni desplazamiento horizontal',
  { tag: ['@US-025', '@US-025-AC-06'] },
  async ({ page }) => {
    await createAccount();
    await page.route('**/api/session', (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      return route.fulfill(tooManyAttempts(60));
    });

    await page.setViewportSize({ width: 360, height: 740 });
    await openApp(page);
    const alert = await startLockout(page, 60);

    await expectNoHorizontalScroll(page);
    const running = await analyzeClockPaused(page);
    expect(running.violations, describeViolations(running.violations)).toEqual([]);

    await page.clock.runFor(60_000);
    await expect(alert).toHaveCount(0);
    await expect(finishRegion(page)).toHaveText(FINISH_TEXT);

    await expectNoHorizontalScroll(page);
    const finished = await analyzeClockPaused(page);
    expect(finished.violations, describeViolations(finished.violations)).toEqual([]);
  },
);

test(
  'AC-06 la cuenta atrás se puede completar solo con el teclado',
  { tag: ['@US-025', '@US-025-AC-06'] },
  async ({ page }) => {
    await createAccount();
    let posts = 0;
    await page.route('**/api/session', (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      posts += 1;
      if (posts === 1) return route.fulfill(tooManyAttempts(2));
      return route.continue();
    });

    await openApp(page);

    await tabTo(page, usernameField(page));
    await page.keyboard.type(USERNAME);
    await tabTo(page, passwordField(page));
    await page.keyboard.type(PASSWORD);
    await tabTo(page, loginButton(page));
    await page.keyboard.press('Enter');

    const alert = page.getByRole('alert');
    await expect(alert).toHaveText(lockoutText(2));

    await page.clock.runFor(2_000);
    await expect(alert).toHaveCount(0);
    await expect(finishRegion(page)).toHaveText(FINISH_TEXT);

    // Al terminar, se vuelve a escribir la contraseña y se envía, todo con el teclado.
    await tabTo(page, passwordField(page));
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type(PASSWORD);
    await tabTo(page, loginButton(page));
    await page.keyboard.press('Enter');

    await expect(sessionText(page)).toBeVisible();
  },
);

test(
  'AC-07 durante la espera, si el servidor falla o no hay conexión se ve «No se pudo iniciar sesión. Intentar de nuevo.» en lugar de la cuenta, lo escrito se conserva y la cuenta reemplazada no vuelve',
  { tag: ['@US-025', '@US-025-AC-07'] },
  async ({ page }) => {
    await createAccount();
    let posts = 0;
    await page.route('**/api/session', (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      posts += 1;
      if (posts === 1) return route.fulfill(tooManyAttempts(60));
      if (posts === 2) return route.fulfill(serverFailure(503));
      if (posts === 3) return route.fulfill(serverFailure(500));
      return route.abort('failed');
    });

    await openApp(page);
    const alert = await startLockout(page, 60);

    // 503 de la base de datos.
    expect((await submitLogin(page, PASSWORD)).status()).toBe(503);
    await expect(alert).toHaveText(FAILURE_ALERT);
    await expect(alert).not.toContainText('segundo');
    await expect(usernameField(page)).toHaveValue(USERNAME);
    await expect(passwordField(page)).toHaveValue(PASSWORD);

    // 500 del servidor.
    expect((await submitLogin(page, PASSWORD)).status()).toBe(500);
    await expect(alert).toHaveText(FAILURE_ALERT);
    await expect(usernameField(page)).toHaveValue(USERNAME);
    await expect(passwordField(page)).toHaveValue(PASSWORD);

    // Sin conexión: la petición no llega.
    const failed = page.waitForEvent(
      'requestfailed',
      (request) => new URL(request.url()).pathname === SESSION_PATH,
    );
    await passwordField(page).fill(PASSWORD);
    await loginButton(page).click();
    await failed;
    await expect(alert).toHaveText(FAILURE_ALERT);
    await expect(usernameField(page)).toHaveValue(USERNAME);
    await expect(passwordField(page)).toHaveValue(PASSWORD);

    // La cuenta reemplazada no vuelve ni anuncia su final, aunque pase su plazo.
    await page.clock.runFor(60_000);
    await expect(alert).toHaveText(FAILURE_ALERT);
    await expect(finishRegion(page)).toHaveText('');
  },
);
