import { expect, type Locator, type Page } from '@playwright/test';
import { installClock, pauseClock } from './clock';
import { apiCreateTask, enterApp, taskItems, type Task } from './tasks';

// Puntos de partida y comprobaciones de pantalla compartidos por las suites de las acciones de una
// tarea (US-008 y US-009): una cuenta con tareas ya guardadas y a la vista, con o sin reloj simulado.

/**
 * Parte de una cuenta nueva con la sesión iniciada y las tareas guardadas por la API (en ese orden: la
 * última queda arriba), con la pantalla ya recargada y las tareas a la vista. Devuelve lo guardado.
 */
export async function seed(page: Page, texts: string[]): Promise<Task[]> {
  await enterApp(page);
  const saved: Task[] = [];
  for (const text of texts) saved.push(await apiCreateTask(page.request, text));
  await page.reload();
  await expect(taskItems(page)).toHaveCount(texts.length);
  return saved;
}

/** Lo mismo con el reloj simulado: instalado antes de abrir la app y detenido ya con las tareas a la vista. */
export async function seedWithClock(page: Page, texts: string[]): Promise<Task[]> {
  await installClock(page);
  const saved = await seed(page, texts);
  await pauseClock(page);
  return saved;
}

/** Cada elemento está entero dentro del ancho de la pantalla. */
export async function expectInsideViewport(page: Page, targets: Locator[]): Promise<void> {
  const width = await page.evaluate(() => document.documentElement.clientWidth);
  for (const target of targets) {
    const count = await target.count();
    expect(count).toBeGreaterThan(0);
    for (let index = 0; index < count; index += 1) {
      await expect(target.nth(index)).toBeVisible();
      const box = await target.nth(index).boundingBox();
      expect(box, 'el elemento tiene caja').not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    }
  }
}

/** Las dos pantallas de las pruebas de accesibilidad: escritorio y un celular de 360 px. */
export const VIEWPORTS = [
  { name: 'escritorio', size: { width: 1280, height: 800 } },
  { name: 'un celular de 360 px', size: { width: 360, height: 740 } },
] as const;
