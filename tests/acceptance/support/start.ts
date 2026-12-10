import { expect, type Locator, type Page, type Response } from '@playwright/test';
import { COSTA_RICA, ISO_UTC_MS, startedLabel } from './dates';
import { actionPath, routeTaskAction, type ActionRoute, type ActionStep } from './task-action';
import { TASKS_PATH, type Task } from './tasks';

// Helpers de la pantalla y la API de «Iniciar una tarea» (US-008). Solo usan el contrato de
// specs/US-008/plan.md: la ruta de inicio, el botón del `listitem`, el `<time>` de inicio y el aviso.

/** Texto del aviso cuando los tres intentos de iniciar fallan (contrato de interfaz). */
export const START_FAILURE = 'No se pudo iniciar la tarea. Intentar de nuevo.';

/** La ruta de inicio de una tarea. */
export function startPath(id: number | string): string {
  return actionPath('start', id);
}

/**
 * El botón «Iniciar» (o «Iniciando…») de un elemento de la lista, por su nombre accesible según
 * US-008: `Iniciar: <texto>` en reposo e `Iniciando…: <texto>` mientras se intenta. No depende de que
 * sea el único botón del elemento (otras historias agregan los suyos, p. ej. «Editar»).
 */
export function startButton(item: Locator): Locator {
  return item.getByRole('button', { name: /^(Iniciar|Iniciando…): / });
}

/** La línea «Iniciada el …» (elemento `<time>`) de un elemento de la lista. */
export function startedTime(item: Locator): Locator {
  return item.locator('time').filter({ hasText: /^Iniciada el / });
}

/** El aviso de fallo dentro de un elemento de la lista (compartido: `actionFailure`). */
export { actionFailure as startFailure } from './task-action';

/** Espera la respuesta del próximo `POST /api/tasks/{id}/start` con ese estado. Crearla antes de actuar. */
export function waitForStart(page: Page, id: number, status = 200): Promise<Response> {
  return page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === startPath(id) &&
      r.request().method() === 'POST' &&
      r.status() === status,
  );
}

/** Qué hace la prueba con cada intento de iniciar (ver `ActionStep`). */
export type StartStep = ActionStep;

export type StartRoute = ActionRoute;

/** Intercepta `POST /api/tasks/{id}/start` y cuenta los intentos de la pantalla. */
export async function routeStart(page: Page, steps: StartStep[]): Promise<StartRoute> {
  return routeTaskAction(page, 'start', steps);
}

/** La tarea con ese id tal como la entrega ahora `GET /api/tasks` (sesión de la página). */
export async function listedTask(page: Page, id: number): Promise<Task> {
  const response = await page.request.get(TASKS_PATH);
  expect(response.status()).toBe(200);
  const found = ((await response.json()).tasks as Task[]).find((task) => task.id === id);
  expect(found, `la tarea ${id} debe estar en la lista`).toBeTruthy();
  return found as Task;
}

/** La tarea ya iniciada en la pantalla: su línea «Iniciada el …», con su `datetime`, y sin el botón. */
export async function expectStarted(item: Locator, iso: string, zone = COSTA_RICA): Promise<void> {
  await expect(startedTime(item)).toHaveCount(1);
  await expect(startedTime(item)).toHaveText(startedLabel(iso, zone));
  await expect(startedTime(item)).toHaveAttribute('datetime', iso);
  // Ausencia, después del ancla positiva (la línea de inicio ya está).
  await expect(startButton(item)).toHaveCount(0);
}

/** La tarea todavía sin iniciar en la pantalla: el botón «Iniciar» y ninguna línea de inicio. */
export async function expectNotStarted(item: Locator, text: string): Promise<void> {
  await expect(startButton(item)).toHaveText('Iniciar');
  await expect(startButton(item)).toHaveAccessibleName(`Iniciar: ${text}`);
  await expect(startedTime(item)).toHaveCount(0);
}

/** Pulsa «Iniciar» de un elemento (antes comprueba que está a la vista: sin él, falla de inmediato). */
export async function clickStart(item: Locator): Promise<void> {
  await expect(startButton(item)).toBeVisible();
  await startButton(item).click();
}

/** Pulsa «Iniciar» de un elemento y devuelve la tarea que respondió el servidor (exige el 200). */
export async function pressStart(page: Page, item: Locator, id: number): Promise<Task> {
  const response = waitForStart(page, id);
  await clickStart(item);
  const task = (await (await response).json()) as Task;
  expect(String(task.startedAt), 'startedAt de la respuesta 200').toMatch(ISO_UTC_MS);
  return task;
}
