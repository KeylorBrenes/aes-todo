import { expect, type Page } from '@playwright/test';

// El reloj simulado del navegador para lo que espera la pantalla (US-008: los reintentos a 1 s y a
// 2 s) sin esperar tiempo real (AES 05 §2.7). `install` no detiene el reloj: sigue en tiempo real.
// Se instala antes de abrir la app y se detiene después, en una hora posterior (`pauseAt`); desde
// ahí solo avanza con `page.clock.runFor`.
//
// Además registra cada espera que pide la pantalla con `setTimeout` (su duración), para tener un
// ancla positiva de «ya se programó el reintento» antes de adelantar el reloj: sin ella, adelantar
// el reloj antes de que la pantalla programe la espera no dispararía nada.

const CLOCK_START = new Date('2026-12-09T12:00:00.000Z');

type TimerLog = { __aesTimers?: number[] };

/** Instala el reloj simulado y el registro de esperas. Va antes de abrir la app. */
export async function installClock(page: Page): Promise<void> {
  await page.clock.install({ time: CLOCK_START });
  // Se registra después de `install`: envuelve el `setTimeout` simulado.
  await page.addInitScript(() => {
    const log = window as unknown as TimerLog;
    log.__aesTimers = [];
    const original = window.setTimeout;
    window.setTimeout = function (handler: TimerHandler, timeout?: number, ...args: unknown[]) {
      log.__aesTimers?.push(Number(timeout ?? 0));
      return original.call(window, handler, timeout, ...args);
    } as typeof window.setTimeout;
  });
}

/** Detiene el reloj un segundo después de la hora que marca ahora. Desde aquí solo avanza `runFor`. */
export async function pauseClock(page: Page): Promise<void> {
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(new Date(now + 1_000));
}

/** Olvida las esperas registradas hasta ahora (para contar solo las que siguen a un clic). */
export async function clearTimers(page: Page): Promise<void> {
  await page.evaluate(() => {
    (window as unknown as TimerLog).__aesTimers = [];
  });
}

/** Las esperas de 1 s y de 2 s que la pantalla programó desde el último `clearTimers`, en orden. */
export async function retryDelays(page: Page): Promise<number[]> {
  const all = await page.evaluate(() => (window as unknown as TimerLog).__aesTimers ?? []);
  return all.filter((delay) => delay === 1_000 || delay === 2_000);
}

/** Cuántas esperas de exactamente `ms` programó la pantalla desde el último `clearTimers`. */
export async function timersOf(page: Page, ms: number): Promise<number> {
  const all = await page.evaluate(() => (window as unknown as TimerLog).__aesTimers ?? []);
  return all.filter((delay) => delay === ms).length;
}

/** Espera (ancla positiva) a que la pantalla haya programado una espera de `ms` desde el último `clearTimers`. */
export async function expectTimer(page: Page, ms: number): Promise<void> {
  await expect.poll(() => timersOf(page, ms)).toBeGreaterThan(0);
}

/** Espera (ancla positiva) a que la pantalla haya programado exactamente estas esperas. */
export async function expectRetryDelays(page: Page, expected: number[]): Promise<void> {
  await expect.poll(() => retryDelays(page)).toEqual(expected);
}
