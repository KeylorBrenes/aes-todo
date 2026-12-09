import { expect, type Locator, type Page, type Response } from '@playwright/test';
import { TASKS_PATH, type Task } from './tasks';

// Helpers de la pantalla y la API de «Iniciar una tarea» (US-008). Solo usan el contrato de
// specs/US-008/plan.md: la ruta de inicio, el botón del `listitem`, el `<time>` de inicio y el aviso.

/** Texto del aviso cuando los tres intentos de iniciar fallan (contrato de interfaz). */
export const START_FAILURE = 'No se pudo iniciar la tarea. Intentar de nuevo.';

const START_GLOB = '**/api/tasks/*/start';

/** La ruta de inicio de una tarea. */
export function startPath(id: number | string): string {
  return `${TASKS_PATH}/${id}/start`;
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

/** El aviso de fallo dentro de un elemento de la lista. */
export function startFailure(item: Locator): Locator {
  return item.getByRole('alert');
}

/** Espera la respuesta del próximo `POST /api/tasks/{id}/start` con ese estado. Crearla antes de actuar. */
export function waitForStart(page: Page, id: number, status = 200): Promise<Response> {
  return page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === startPath(id) &&
      r.request().method() === 'POST' &&
      r.status() === status,
  );
}

/**
 * Qué hace la prueba con cada intento de iniciar: `pass` lo deja llegar al servidor; `abort` corta la
 * conexión sin que llegue; `503` responde 503; `404` responde 404; `lost` lo deja llegar al servidor
 * (que guarda el inicio) y corta la conexión antes de que la respuesta llegue a la pantalla; `hold` lo
 * retiene hasta `release()` y después lo deja llegar.
 */
export type StartStep = 'pass' | 'abort' | '503' | '404' | 'lost' | 'hold';

export type StartRoute = {
  /** Cuántos intentos de iniciar (de la pantalla) han llegado al interceptor. */
  attempts: () => number;
  /** Qué hace con los intentos que no tienen paso en la lista (por defecto `pass`). */
  setFallback: (step: StartStep) => void;
  /** Suelta el intento retenido con `hold`. */
  release: () => void;
  /**
   * Una petición de sondeo, enviada desde la pantalla después de lo que se haya pulsado: cuando
   * vuelve, cualquier intento anterior a ella ya pasó por el interceptor y está contado.
   */
  settle: () => Promise<void>;
};

/**
 * Intercepta `POST /api/tasks/{id}/start` y cuenta los intentos de la pantalla. El paso de cada intento
 * es `steps[n]`; el que no tiene paso usa el de reserva.
 */
export async function routeStart(page: Page, steps: StartStep[]): Promise<StartRoute> {
  let attempts = 0;
  let fallback: StartStep = 'pass';
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(START_GLOB, async (route) => {
    const request = route.request();
    if (request.method() !== 'POST') return route.fallback();
    if (request.headers()['x-aes-probe']) return route.fulfill({ status: 204 });
    attempts += 1;
    const step = steps[attempts - 1] ?? fallback;
    switch (step) {
      case 'abort':
        return route.abort('connectionreset');
      case '503':
        return route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({
            error: { code: 'database_unavailable', message: 'Servicio no disponible.' },
          }),
        });
      case '404':
        return route.fulfill({
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'not_found', message: 'No existe.' } }),
        });
      case 'lost':
        await route.fetch();
        return route.abort('connectionreset');
      case 'hold':
        await gate;
        return route.continue();
      default:
        return route.continue();
    }
  });
  return {
    attempts: () => attempts,
    setFallback: (step) => {
      fallback = step;
    },
    release: () => release(),
    settle: async () => {
      const status = await page.evaluate(
        (path) =>
          fetch(path, { method: 'POST', headers: { 'x-aes-probe': '1' }, body: '{}' }).then(
            (response) => response.status,
          ),
        startPath(0),
      );
      expect(status).toBe(204);
    },
  };
}

/** La tarea con ese id tal como la entrega ahora `GET /api/tasks` (sesión de la página). */
export async function listedTask(page: Page, id: number): Promise<Task> {
  const response = await page.request.get(TASKS_PATH);
  expect(response.status()).toBe(200);
  const found = ((await response.json()).tasks as Task[]).find((task) => task.id === id);
  expect(found, `la tarea ${id} debe estar en la lista`).toBeTruthy();
  return found as Task;
}
