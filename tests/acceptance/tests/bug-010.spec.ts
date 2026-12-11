import { type Locator, type Page } from '@playwright/test';
import { test, expect } from '../fixtures/app';
import { COSTA_RICA } from '../support/dates';
import { completePath, completedItemOf, completedTime, durationLine } from '../support/complete';
import { VIEWPORTS, seed } from '../support/seed';
import { startPath, startedTime } from '../support/start';
import { createdTime, uniqueText, type Task } from '../support/tasks';

// BUG-010: en la tarjeta de una tarea completada que se había iniciado, la línea «Duró …» queda a la
// misma distancia de «Completada el …» que la que hay entre «Creada el …», «Iniciada el …» y
// «Completada el …» (tolerancia de 1 px), y no tiene margen propio, ni encima ni debajo.
//
// Solo se usa lo que ya está a la vista según US-005, US-008 y US-009 (las líneas `<time>` y «Duró …»
// de una tarea de «Completadas»), medido en el navegador. La tarea se inicia y se completa por la API
// (el punto de partida) y la pantalla se recarga. Cada prueba arranca su servidor con una base vacía
// (fixtures/app.ts) y encuentra su tarea por un texto único: nunca compara totales.

test.use({ timezoneId: COSTA_RICA });

/** Tolerancia de la comparación de distancias, en px (la del criterio). */
const TOLERANCE_PX = 1;

type Box = { y: number; height: number };

async function boxOf(line: Locator, what: string): Promise<Box> {
  await expect(line, `${what} está a la vista`).toBeVisible();
  const box = await line.boundingBox();
  expect(box, `${what} tiene caja`).not.toBeNull();
  return { y: box!.y, height: box!.height };
}

/** La distancia vertical entre el final de `upper` y el principio de `lower`. */
function gapBetween(upper: Box, lower: Box): number {
  return lower.y - (upper.y + upper.height);
}

/** Los márgenes verticales calculados de la línea, en px. */
async function verticalMargins(line: Locator): Promise<{ top: string; bottom: string }> {
  return line.evaluate((el) => {
    const style = getComputedStyle(el);
    return { top: style.marginTop, bottom: style.marginBottom };
  });
}

/** Una tarea iniciada y completada (por la API), ya en «Completadas» en la pantalla. */
async function completedStartedItem(
  page: Page,
  label: string,
): Promise<{ item: Locator; text: string }> {
  const text = uniqueText(label);
  const [task] = await seed(page, [text]);
  const started = await page.request.post(startPath(task.id));
  expect(started.status(), 'iniciar la tarea').toBe(200);
  expect(((await started.json()) as Task).startedAt).not.toBeNull();
  const done = await page.request.post(completePath(task.id));
  expect(done.status(), 'completar la tarea').toBe(200);
  await page.reload();
  const item = completedItemOf(page, text);
  await expect(item).toHaveCount(1);
  // Ancla positiva: las cuatro líneas están a la vista antes de medir nada.
  await expect(createdTime(item)).toBeVisible();
  await expect(startedTime(item)).toBeVisible();
  await expect(completedTime(item)).toBeVisible();
  await expect(durationLine(item)).toBeVisible();
  return { item, text };
}

/** Mide la tarjeta y comprueba el criterio de BUG-010. */
async function expectDurationLineAligned(item: Locator): Promise<void> {
  const created = await boxOf(createdTime(item), '«Creada el …»');
  const started = await boxOf(startedTime(item), '«Iniciada el …»');
  const completed = await boxOf(completedTime(item), '«Completada el …»');
  const duration = await boxOf(durationLine(item), '«Duró …»');

  // Las líneas siguen en ese orden, de arriba abajo.
  expect(started.y, 'Iniciada debajo de Creada').toBeGreaterThanOrEqual(created.y + created.height - 1);
  expect(completed.y, 'Completada debajo de Iniciada').toBeGreaterThanOrEqual(
    started.y + started.height - 1,
  );
  expect(duration.y, 'Duró debajo de Completada').toBeGreaterThanOrEqual(
    completed.y + completed.height - 1,
  );

  const createdToStarted = gapBetween(created, started);
  const startedToCompleted = gapBetween(started, completed);
  const completedToDuration = gapBetween(completed, duration);

  // La separación de las fechas no cambia: las tres primeras quedan a la misma distancia entre sí.
  expect(
    Math.abs(startedToCompleted - createdToStarted),
    `Creada→Iniciada ${createdToStarted} px, Iniciada→Completada ${startedToCompleted} px`,
  ).toBeLessThanOrEqual(TOLERANCE_PX);

  // «Duró …» queda a la misma distancia de «Completada el …» que las otras entre sí.
  expect(
    Math.abs(completedToDuration - startedToCompleted),
    `Completada→Duró ${completedToDuration} px, Iniciada→Completada ${startedToCompleted} px`,
  ).toBeLessThanOrEqual(TOLERANCE_PX);
  expect(
    Math.abs(completedToDuration - createdToStarted),
    `Completada→Duró ${completedToDuration} px, Creada→Iniciada ${createdToStarted} px`,
  ).toBeLessThanOrEqual(TOLERANCE_PX);

  // Sin margen propio, ni encima ni debajo (el que da el navegador a los párrafos).
  expect(await verticalMargins(durationLine(item)), 'márgenes de «Duró …»').toEqual({
    top: '0px',
    bottom: '0px',
  });
}

test(
  'BUG-010 en una tarea completada que se había iniciado, «Duró …» queda a la misma distancia de «Completada el …» que las otras fechas entre sí (1 px) y no tiene margen propio, encima ni debajo',
  { tag: ['@BUG-010'] },
  async ({ page }) => {
    const { item } = await completedStartedItem(page, 'BUG-010 escritorio');
    await expectDurationLineAligned(item);
  },
);

for (const { name, size } of VIEWPORTS) {
  test(
    `BUG-010 en ${name}, «Duró …» queda a la misma distancia de «Completada el …» que las otras fechas entre sí (1 px) y sin margen propio, y se ve igual al recargar`,
    { tag: ['@BUG-010'] },
    async ({ page }) => {
      await page.setViewportSize(size);
      const { item, text } = await completedStartedItem(page, `BUG-010 ${name}`);
      await expectDurationLineAligned(item);

      // Al recargar, la misma medida.
      await page.reload();
      const reloaded = completedItemOf(page, text);
      await expect(reloaded).toHaveCount(1);
      await expect(durationLine(reloaded)).toBeVisible();
      await expectDurationLineAligned(reloaded);
    },
  );
}
