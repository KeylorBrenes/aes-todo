import { type Locator, type Page, type Response } from '@playwright/test';
import { actionPath, routeTaskAction, type ActionRoute, type ActionStep } from './task-action';

// Helpers de la pantalla y la API de «Completar una tarea y ver cuánto duró» (US-009). Solo usan el
// contrato de specs/US-009/plan.md: la ruta de completar, el botón del `listitem`, la sección
// «Completadas», la línea «Completada el …» (`<time>`), «Duró …» y el aviso de fallo.

/** Texto del aviso cuando los tres intentos de completar fallan (contrato de interfaz). */
export const COMPLETE_FAILURE = 'No se pudo completar la tarea. Intentar de nuevo.';

/** La ruta de completar de una tarea. */
export function completePath(id: number | string): string {
  return actionPath('complete', id);
}

/**
 * El botón «Completar» (o «Completando…») de un elemento de la lista, por su nombre accesible según
 * US-009: `Completar: <texto>` en reposo y `Completando…: <texto>` mientras se intenta.
 */
export function completeButton(item: Locator): Locator {
  return item.getByRole('button', { name: /^(Completar|Completando…): / });
}

/** La línea «Completada el …» (elemento `<time>`) de un elemento de la lista. */
export function completedTime(item: Locator): Locator {
  return item.locator('time').filter({ hasText: /^Completada el / });
}

/** La línea «Duró …» de un elemento de la lista. */
export function durationLine(item: Locator): Locator {
  return item.getByText(/^Duró /);
}

/** El aviso de fallo dentro de un elemento de la lista (compartido: `actionFailure`). */
export { actionFailure as completeFailure } from './task-action';

/** El texto de la tarea de un elemento de la lista (el que se tacha al completarla). */
export function taskTextOfItem(item: Locator): Locator {
  return item.locator('.task-text');
}

/** El encabezado «Completadas» (aparece solo si hay alguna tarea completada). */
export function completedHeading(page: Page): Locator {
  return page.getByRole('heading', { name: 'Completadas', exact: true });
}

/** La lista de las tareas completadas, debajo de las pendientes. */
export function completedList(page: Page): Locator {
  return page.getByRole('list', { name: 'Completadas', exact: true });
}

/** Los elementos de la lista de completadas. */
export function completedItems(page: Page): Locator {
  return completedList(page).getByRole('listitem');
}

/** El elemento de la lista de completadas de la tarea con ese texto (se busca por su marca única). */
export function completedItemOf(page: Page, text: string): Locator {
  return completedItems(page).filter({ hasText: text });
}

/** Espera la respuesta del próximo `POST /api/tasks/{id}/complete` con ese estado. Crearla antes de actuar. */
export function waitForComplete(page: Page, id: number, status = 200): Promise<Response> {
  return page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === completePath(id) &&
      r.request().method() === 'POST' &&
      r.status() === status,
  );
}

/** Intercepta `POST /api/tasks/{id}/complete` y cuenta los intentos de la pantalla. */
export async function routeComplete(page: Page, steps: ActionStep[]): Promise<ActionRoute> {
  return routeTaskAction(page, 'complete', steps);
}
