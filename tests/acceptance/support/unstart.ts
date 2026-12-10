import { expect, type Locator, type Page, type Response } from '@playwright/test';
import { installClock, pauseClock } from './clock';
import { seed } from './seed';
import { startPath } from './start';
import { actionPath, routeTaskAction, type ActionRoute, type ActionStep } from './task-action';
import { taskItems, type Task } from './tasks';

// Helpers de la pantalla y la API de «Deshacer el inicio de una tarea» (US-027). Solo usan el contrato
// de specs/US-027/plan.md: la ruta `unstart`, el botón «Deshacer inicio» del `listitem`, el diálogo de
// confirmación y el aviso de fallo.

/** Texto del aviso cuando los tres intentos de deshacer el inicio fallan (contrato de interfaz). */
export const UNSTART_FAILURE = 'No se pudo deshacer el inicio. Intentar de nuevo.';

/** Título y texto del diálogo de confirmación (D-02). */
export const UNDO_TITLE = '¿Deshacer el inicio?';
export const UNDO_TEXT = 'Se perderá la hora de inicio.';

/** La ruta para deshacer el inicio de una tarea. */
export function unstartPath(id: number | string): string {
  return actionPath('unstart', id);
}

/**
 * El botón «Deshacer inicio» (o «Deshaciendo…») de un elemento de la lista, por su nombre accesible:
 * `Deshacer inicio: <texto>` en reposo y `Deshaciendo…: <texto>` mientras se intenta. El botón del
 * diálogo se llama solo «Deshacer inicio» (sin `: <texto>`), así que no se confunde con este.
 */
export function unstartButton(item: Locator): Locator {
  return item.getByRole('button', { name: /^(Deshacer inicio|Deshaciendo…): / });
}

/** El diálogo de confirmación, por su nombre accesible (existe solo mientras está abierto). */
export function undoDialog(page: Page): Locator {
  return page.getByRole('dialog', { name: UNDO_TITLE, exact: true });
}

/** El botón «Cancelar» del diálogo. */
export function undoCancel(page: Page): Locator {
  return undoDialog(page).getByRole('button', { name: 'Cancelar', exact: true });
}

/** El botón «Deshacer inicio» que confirma, dentro del diálogo. */
export function undoConfirm(page: Page): Locator {
  return undoDialog(page).getByRole('button', { name: 'Deshacer inicio', exact: true });
}

/** El aviso de fallo dentro de un elemento de la lista (compartido: `actionFailure`). */
export { actionFailure as unstartFailure } from './task-action';

/** Espera la respuesta del próximo `POST /api/tasks/{id}/unstart` con ese estado. Crearla antes de actuar. */
export function waitForUnstart(page: Page, id: number, status = 200): Promise<Response> {
  return page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === unstartPath(id) &&
      r.request().method() === 'POST' &&
      r.status() === status,
  );
}

/** Intercepta `POST /api/tasks/{id}/unstart` y cuenta los intentos de la pantalla. */
export async function routeUnstart(page: Page, steps: ActionStep[]): Promise<ActionRoute> {
  return routeTaskAction(page, 'unstart', steps);
}

/** Pulsa «Deshacer inicio» de un elemento y espera a ver el diálogo de confirmación abierto. */
export async function openUndoDialog(page: Page, item: Locator): Promise<void> {
  await expect(unstartButton(item)).toBeVisible();
  await unstartButton(item).click();
  await expect(undoDialog(page)).toBeVisible();
}

/** Abre el diálogo de un elemento y pulsa «Deshacer inicio» dentro de él: empieza el intento. */
export async function confirmUndo(page: Page, item: Locator): Promise<void> {
  await openUndoDialog(page, item);
  await undoConfirm(page).click();
}

/** Deshace el inicio de un elemento con su confirmación y devuelve la tarea que respondió el servidor. */
export async function pressUnstart(page: Page, item: Locator, id: number): Promise<Task> {
  const response = waitForUnstart(page, id);
  await confirmUndo(page, item);
  const task = (await (await response).json()) as Task;
  expect(task.startedAt, 'startedAt de la respuesta 200').toBeNull();
  return task;
}

/**
 * Parte de una cuenta nueva con estas tareas guardadas e **iniciadas** por la API (la última queda
 * arriba), con la pantalla recargada y las tareas a la vista. Con `clock`, el reloj simulado va instalado
 * antes de abrir la app y detenido al final. Devuelve las tareas tal como quedaron iniciadas.
 */
export async function seedStarted(page: Page, texts: string[], clock = false): Promise<Task[]> {
  if (clock) await installClock(page);
  const saved = await seed(page, texts);
  const started: Task[] = [];
  for (const task of saved) {
    const response = await page.request.post(startPath(task.id));
    expect(response.status(), `la prueba necesita la tarea ${task.id} iniciada`).toBe(200);
    started.push((await response.json()) as Task);
  }
  await page.reload();
  await expect(taskItems(page)).toHaveCount(texts.length);
  if (clock) await pauseClock(page);
  return started;
}
