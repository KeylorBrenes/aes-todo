import { expect, type Locator, type Page } from '@playwright/test';
import { PASSWORD, USERNAME, loginHeading, submitLogin, usernameField } from './session';

// Textos y números del aviso de bloqueo de US-002, compartidos por sus pruebas y por la
// cuenta atrás de US-025 (contrato de specs/US-002/plan.md y specs/US-025/plan.md).

/** El aviso de bloqueo completo: «Demasiados intentos fallidos. Se puede intentar de nuevo en N segundos.». */
export const LOCKOUT_TEXT =
  /^Demasiados intentos fallidos\. Se puede intentar de nuevo en (\d+) segundos?\.$/;

/** El trozo del aviso que cambia con el tiempo: «N segundos» («1 segundo» en singular). */
export function secondsText(seconds: number): string {
  return `${seconds} segundo${seconds === 1 ? '' : 's'}`;
}

/** El aviso de bloqueo completo para un número de segundos concreto. */
export function lockoutText(seconds: number): string {
  return `Demasiados intentos fallidos. Se puede intentar de nuevo en ${secondsText(seconds)}.`;
}

/** Lee el número de segundos del aviso y falla si no sigue el contrato. */
export function parseLockoutSeconds(text: string): number {
  const match = text.match(LOCKOUT_TEXT);
  expect(match, `el aviso de bloqueo no sigue el contrato: «${text}»`).not.toBeNull();
  return Number(match![1]);
}

/** Cuerpo y cabeceras del 429 del contrato de POST /api/session (US-002). */
export function tooManyAttempts(retryAfter: number) {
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
export function serverFailure(status: 500 | 503) {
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
export async function openApp(page: Page): Promise<void> {
  // `install` no detiene el reloj: sigue en tiempo real. Se instala antes de `goto` y se
  // detiene después, en una hora posterior, como recomienda Playwright.
  await page.clock.install({ time: new Date('2026-12-07T12:00:00.000Z') });
  await page.goto('/');
  await expect(loginHeading(page)).toBeVisible();
  await page.clock.pauseAt(new Date('2026-12-07T12:00:01.000Z'));
}

/** Provoca el bloqueo con la primera respuesta 429 y devuelve el aviso ya visible. */
export async function startLockout(page: Page, retryAfter: number): Promise<Locator> {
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
export function finishRegion(page: Page): Locator {
  return page.locator('[aria-live="polite"]:not([role="status"])');
}
