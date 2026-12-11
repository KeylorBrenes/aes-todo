import { expect, type Locator, type Page, type Response } from '@playwright/test';
import { clearTimers, expectRetryDelays, expectTimer, installClock, pauseClock } from './clock';
import { completePath, completedItems, taskTextOfItem } from './complete';
import { setTaskCompletedAt, setTaskStartedAt } from './database';
import { ISO_UTC_MS } from './dates';
import { seed } from './seed';
import { startPath } from './start';
import { actionPath, routeTaskAction, type ActionRoute, type ActionStep } from './task-action';
import { itemOf, normalized, taskItems, taskTextsOf, uniqueText, type Task } from './tasks';
import { tabTo } from './screen';

// Helpers de la pantalla y la API de «Eliminar una tarea (y deshacer)» (US-007). Solo usan el contrato
// de specs/US-007/plan.md: las rutas `delete` y `restore`, el botón «Eliminar» del `listitem`, el diálogo
// de confirmación, el aviso «Tarea eliminada.» con «Deshacer» y los avisos de fallo.

/** Textos del contrato de interfaz. */
export const DELETE_TITLE = '¿Eliminar la tarea?';
export const DELETE_TEXT = 'La tarea irá a la papelera.';
export const DELETE_FAILURE = 'No se pudo eliminar la tarea. Intentar de nuevo.';
export const DELETED_TEXT = 'Tarea eliminada.';
export const UNDO_DELETE_FAILURE = 'No se pudo deshacer. Intentar de nuevo.';

/** Lo que dura el aviso «Tarea eliminada.» (D-01), medido con `setTimeout`. */
export const NOTICE_MS = 8000;

/** Las rutas de eliminar y de recuperar una tarea. */
export function deletePath(id: number | string): string {
  return actionPath('delete', id);
}
export function restorePath(id: number | string): string {
  return actionPath('restore', id);
}

/** El botón «Eliminar» de la tarjeta, por su nombre accesible `Eliminar: <texto>` (el del diálogo no lo lleva). */
export function deleteButton(item: Locator): Locator {
  return item.getByRole('button', { name: /^Eliminar: / });
}

/** El diálogo de confirmación, por su nombre accesible (existe solo mientras está abierto). */
export function deleteDialog(page: Page): Locator {
  return page.getByRole('dialog', { name: DELETE_TITLE, exact: true });
}
/** «Cancelar» del diálogo. */
export function deleteCancel(page: Page): Locator {
  return deleteDialog(page).getByRole('button', { name: 'Cancelar', exact: true });
}
/** «Eliminar», el botón del diálogo que confirma, en reposo. */
export function deleteConfirm(page: Page): Locator {
  return deleteDialog(page).getByRole('button', { name: 'Eliminar', exact: true });
}
/** El botón del diálogo mientras se intenta: «Eliminando…». */
export function deleteBusy(page: Page): Locator {
  return deleteDialog(page).getByRole('button', { name: 'Eliminando…', exact: true });
}

/** El aviso de fallo dentro de un elemento de la lista (compartido: `actionFailure`). */
export { actionFailure as deleteFailure } from './task-action';

/** El botón «Deshacer» (o «Deshaciendo…») del aviso, por su texto: no se confunde con «Deshacer inicio». */
export function undoDelete(page: Page): Locator {
  return page.locator('button').filter({ hasText: /^(Deshacer|Deshaciendo…)$/ });
}

/**
 * Los elementos que no son una región `aria-live` ni están dentro de una. La copia de «Tarea eliminada.»
 * para lectores de pantalla vive en una región así, oculta con `visually-hidden` (1×1 px: Playwright la
 * cuenta como visible), así que el aviso que se ve y esa copia se separan por este selector, no por el tamaño.
 */
function outsideLiveRegion(page: Page): Locator {
  return page.locator(':not([aria-live]):not([aria-live] *)');
}

/** El texto «Tarea eliminada.» del aviso que se ve, sin la copia de una región `aria-live`. */
export function deletedText(page: Page): Locator {
  return page
    .getByText(DELETED_TEXT, { exact: true })
    .and(outsideLiveRegion(page))
    .filter({ visible: true });
}

/**
 * El aviso entero: el elemento más pequeño, fuera de toda región `aria-live`, que contiene el texto
 * «Tarea eliminada.» (también fuera de ellas) y el botón «Deshacer».
 */
export function deletedNotice(page: Page): Locator {
  return page
    .locator('*')
    .and(outsideLiveRegion(page))
    .filter({ has: undoDelete(page) })
    .filter({ has: page.getByText(DELETED_TEXT, { exact: true }).and(outsideLiveRegion(page)) })
    .last();
}

/** El aviso de fallo de «Deshacer» (`role="alert"`). */
export function undoDeleteFailure(page: Page): Locator {
  return page.getByRole('alert').filter({ hasText: UNDO_DELETE_FAILURE });
}

/** Espera la respuesta del próximo `POST /api/tasks/{id}/delete` con ese estado. Crearla antes de actuar. */
export function waitForDelete(page: Page, id: number, status = 200): Promise<Response> {
  return page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === deletePath(id) &&
      r.request().method() === 'POST' &&
      r.status() === status,
  );
}

/** Espera la respuesta del próximo `POST /api/tasks/{id}/restore` con ese estado. Crearla antes de actuar. */
export function waitForRestore(page: Page, id: number, status = 200): Promise<Response> {
  return page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === restorePath(id) &&
      r.request().method() === 'POST' &&
      r.status() === status,
  );
}

/** Intercepta `POST /api/tasks/{id}/delete` y cuenta los intentos de la pantalla. */
export async function routeDelete(page: Page, steps: ActionStep[]): Promise<ActionRoute> {
  return routeTaskAction(page, 'delete', steps);
}

/** Intercepta `POST /api/tasks/{id}/restore` y cuenta los intentos de la pantalla. */
export async function routeRestore(page: Page, steps: ActionStep[]): Promise<ActionRoute> {
  return routeTaskAction(page, 'restore', steps);
}

/** Pulsa «Eliminar» de una tarjeta y espera a ver el diálogo de confirmación abierto. */
export async function openDeleteDialog(page: Page, item: Locator): Promise<void> {
  await expect(deleteButton(item)).toBeVisible();
  await deleteButton(item).click();
  await expect(deleteDialog(page)).toBeVisible();
}

/** Abre el diálogo de una tarjeta y pulsa «Eliminar» dentro de él: empieza el intento. */
export async function confirmDelete(page: Page, item: Locator): Promise<void> {
  await openDeleteDialog(page, item);
  await deleteConfirm(page).click();
}

/** Elimina una tarjeta con su confirmación y devuelve la tarea que respondió el servidor (exige el 200). */
export async function pressDelete(page: Page, item: Locator, id: number): Promise<Task> {
  const response = waitForDelete(page, id);
  await confirmDelete(page, item);
  const task = (await (await response).json()) as Task;
  expect(String(task.deletedAt), 'deletedAt de la respuesta 200').toMatch(ISO_UTC_MS);
  return task;
}

/** Pulsa «Deshacer» del aviso y devuelve la tarea que respondió el servidor (exige el 200 con `deletedAt` nulo). */
export async function pressUndoDelete(page: Page, id: number): Promise<Task> {
  await expect(undoDelete(page)).toBeVisible();
  const response = waitForRestore(page, id);
  await undoDelete(page).click();
  const task = (await (await response).json()) as Task;
  expect(task.deletedAt, 'deletedAt de la respuesta 200').toBeNull();
  return task;
}

/**
 * Elimina una tarjeta solo con el teclado: Tab hasta su «Eliminar», Intro, el foco empieza en «Cancelar»,
 * Tab pasa a «Eliminar» del diálogo e Intro lo confirma. Devuelve la tarea que respondió el servidor.
 */
export async function deleteWithKeyboard(page: Page, item: Locator, id: number): Promise<Task> {
  await expect(deleteButton(item)).toBeVisible();
  await tabTo(page, deleteButton(item), 60);
  await expect(deleteButton(item)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(deleteDialog(page)).toBeVisible();
  await expect(deleteCancel(page)).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(deleteConfirm(page)).toBeFocused();
  await clearTimers(page);
  const response = waitForDelete(page, id);
  await page.keyboard.press('Enter');
  const task = (await (await response).json()) as Task;
  expect(String(task.deletedAt), 'deletedAt de la respuesta 200').toMatch(ISO_UTC_MS);
  return task;
}

/** Deja vencer el aviso: espera a que se programe su espera de 8 s, adelanta el reloj y espera a que se vaya. */
export async function expireNotice(page: Page): Promise<void> {
  await expectTimer(page, NOTICE_MS);
  await page.clock.runFor(NOTICE_MS);
  await expect(deletedText(page)).toHaveCount(0);
}

/** El nombre de cada botón de un elemento, en orden (`aria-label` o, si no, su texto). */
export async function buttonNames(item: Locator): Promise<string[]> {
  return item
    .getByRole('button')
    .evaluateAll((buttons) =>
      buttons.map((b) => b.getAttribute('aria-label') ?? (b.textContent ?? '').trim()),
    );
}

/** Color del texto, del fondo y del borde de un botón, tal como se ven. */
export async function buttonColors(button: Locator): Promise<string[]> {
  return button.evaluate((el) => {
    const style = getComputedStyle(el);
    return [style.color, style.backgroundColor, style.borderTopColor];
  });
}

/** Los textos de las tareas pendientes de la lista, en orden, sin fechas ni botones. */
export async function pendingTexts(page: Page): Promise<string[]> {
  return (await taskTextsOf(taskItems(page))).map(normalized);
}

/** Los textos de las tareas de «Completadas», en orden. */
export async function completedTexts(page: Page): Promise<string[]> {
  return (await taskTextOfItem(completedItems(page)).allInnerTexts()).map(normalized);
}

/** Las tareas completadas son exactamente estas, en este orden (con reintentos hasta el plazo). */
export async function expectCompletedTexts(page: Page, expected: string[]): Promise<void> {
  await expect.poll(() => completedTexts(page)).toEqual(expected.map(normalized));
}

/** Las tareas pendientes son exactamente estas, en este orden (con reintentos hasta el plazo). */
export async function expectPendingTexts(page: Page, expected: string[]): Promise<void> {
  await expect.poll(() => pendingTexts(page)).toEqual(expected.map(normalized));
}

/** La fila guardada de una tarea sin su `deleted_at`: lo demás no cambia al eliminar ni al recuperar. */
export function withoutDeletedAt(row: Record<string, unknown> | undefined): Record<string, unknown> {
  expect(row, 'la fila de la tarea debe seguir existiendo').toBeDefined();
  const { deleted_at: ignored, ...rest } = row as Record<string, unknown>;
  void ignored;
  return rest;
}

/** Dos elementos a la vista no se tapan uno a otro. */
export async function expectNoOverlap(first: Locator, second: Locator): Promise<void> {
  const a = await first.boundingBox();
  const b = await second.boundingBox();
  expect(a, 'el primer elemento tiene caja').not.toBeNull();
  expect(b, 'el segundo elemento tiene caja').not.toBeNull();
  const apart =
    a!.y + a!.height <= b!.y + 0.5 ||
    b!.y + b!.height <= a!.y + 0.5 ||
    a!.x + a!.width <= b!.x + 0.5 ||
    b!.x + b!.width <= a!.x + 0.5;
  expect(apart, `se tapan: ${JSON.stringify(a)} y ${JSON.stringify(b)}`).toBe(true);
}

/** El estado en que parte una tarea de la prueba. */
export type SeedState = 'new' | 'started' | 'completed';

/**
 * Parte de una cuenta nueva con estas tareas guardadas por la API, en este orden de creación (la última
 * queda arriba entre las pendientes), cada una sin iniciar, iniciada o completada. Las completadas llevan
 * horas fijas en la base de la prueba (inicio y fin distintos, para que tengan duración y un orden estable).
 * Con la pantalla recargada y las tareas a la vista; con `clock`, el reloj simulado va instalado antes de
 * abrir la app y detenido al final. Devuelve las tareas tal como quedaron.
 */
export async function seedStates(
  page: Page,
  dbPath: string,
  specs: { text: string; state: SeedState }[],
  clock = false,
): Promise<Task[]> {
  if (clock) await installClock(page);
  const saved = await seed(
    page,
    specs.map((spec) => spec.text),
  );
  const tasks: Task[] = [];
  for (const [index, spec] of specs.entries()) {
    const task = saved[index];
    if (spec.state === 'new') {
      tasks.push(task);
      continue;
    }
    const started = await page.request.post(startPath(task.id));
    expect(started.status(), `la prueba necesita la tarea ${task.id} iniciada`).toBe(200);
    if (spec.state === 'started') {
      tasks.push((await started.json()) as Task);
      continue;
    }
    const completed = await page.request.post(completePath(task.id));
    expect(completed.status(), `la prueba necesita la tarea ${task.id} completada`).toBe(200);
    const minute = String(index).padStart(2, '0');
    const startedAt = `2026-12-09T13:${minute}:00.000Z`;
    const completedAt = `2026-12-09T14:${minute}:07.000Z`;
    setTaskStartedAt(dbPath, task.id, startedAt);
    setTaskCompletedAt(dbPath, task.id, completedAt);
    tasks.push({ ...((await completed.json()) as Task), startedAt, completedAt });
  }
  await page.reload();
  await expect(completedItems(page)).toHaveCount(specs.filter((s) => s.state === 'completed').length);
  await expect(taskItems(page)).toHaveCount(specs.filter((s) => s.state !== 'completed').length);
  if (clock) await pauseClock(page);
  return tasks;
}

// Con la tarea A eliminada y su «Deshacer» en curso, se elimina la B (BUG-012).

export type UndoScene = {
  /** Los textos pendientes antes de eliminar nada, de arriba abajo. */
  before: string[];
  /** La tarea A (la del medio): se elimina primero y su «Deshacer» queda en curso. */
  a: { text: string; id: number };
  /** La tarea B (la de arriba): se elimina mientras «Deshaciendo…» sigue en curso. */
  b: { text: string; id: number };
  /** La que nunca se toca. */
  kept: string;
  net: Awaited<ReturnType<typeof routeRestore>>;
};

/**
 * Parte de tres tareas pendientes; elimina A y pulsa «Deshacer» con la respuesta de `steps` (el primer
 * intento queda en curso: retenido con `hold` o fallando, para que la app reintente); mientras se lee
 * «Deshaciendo…» elimina B con el teclado. Deja la pantalla con el aviso en B (su «Deshacer», con el
 * foco) y la petición de recuperar A todavía sin resolver.
 */
export async function undoInProgressThenDeleteOther(
  page: Page,
  dbPath: string,
  steps: ActionStep[],
): Promise<UndoScene> {
  const tasks = await seedStates(
    page,
    dbPath,
    [
      { text: uniqueText('BUG-012 abajo'), state: 'new' },
      { text: uniqueText('BUG-012 medio'), state: 'new' },
      { text: uniqueText('BUG-012 arriba'), state: 'new' },
    ],
    true,
  );
  const idOf = (text: string) => tasks.find((task) => task.text === text)!.id;
  const before = await pendingTexts(page);
  const [topText, middleText, kept] = before;
  const a = { text: middleText, id: idOf(middleText) };
  const b = { text: topText, id: idOf(topText) };
  const net = await routeRestore(page, steps);

  // Elimina A y pulsa «Deshacer»: la app intenta recuperarla.
  await pressDelete(page, itemOf(page, a.text), a.id);
  await expect(undoDelete(page)).toHaveAccessibleName(`Deshacer eliminación: ${a.text}`);
  await clearTimers(page);
  await undoDelete(page).click();
  await expect(undoDelete(page)).toHaveText('Deshaciendo…');
  await expect.poll(() => net.attempts()).toBe(1);
  if (steps[0] !== 'hold') await expectRetryDelays(page, [1000]);

  // Mientras tanto elimina B con el teclado: el aviso pasa a B, con el foco en su «Deshacer».
  await deleteWithKeyboard(page, itemOf(page, b.text), b.id);
  await expect(undoDelete(page)).toHaveCount(1);
  await expect(undoDelete(page)).toHaveAccessibleName(`Deshacer eliminación: ${b.text}`);
  await expect(undoDelete(page)).toHaveText('Deshacer');
  await expect(undoDelete(page)).toBeFocused();
  await expect(deletedText(page)).toHaveCount(1);
  await expectPendingTexts(page, [kept]);
  return { before, a, b, kept, net };
}

/** El aviso sigue siendo el de B: su «Deshacer» con el foco, «Tarea eliminada.» y ningún aviso de fallo. */
export async function expectNoticeStillB(page: Page, scene: UndoScene): Promise<void> {
  await expect(undoDelete(page)).toHaveCount(1);
  await expect(undoDelete(page)).toHaveAccessibleName(`Deshacer eliminación: ${scene.b.text}`);
  await expect(undoDelete(page)).toHaveText('Deshacer');
  await expect(undoDelete(page)).not.toHaveAttribute('aria-disabled', 'true');
  await expect(undoDelete(page)).toBeFocused();
  await expect(deletedText(page)).toHaveCount(1);
}
