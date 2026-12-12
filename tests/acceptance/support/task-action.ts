import { expect, type Locator, type Page } from '@playwright/test';
import { TASKS_PATH } from './tasks';

// Interceptor de las acciones de una tarea con reintentos (`POST /api/tasks/{id}/start`, US-008,
// `POST /api/tasks/{id}/complete`, US-009, `POST /api/tasks/{id}/unstart`, US-027, y
// `POST /api/tasks/{id}/delete` y `…/restore`, US-007): cuenta los
// intentos de la pantalla y decide qué hace con cada uno. Lo comparten `routeStart` (support/start.ts),
// `routeComplete` (support/complete.ts) y `routeUnstart` (support/unstart.ts).

/** Las acciones de una tarea que la pantalla reintenta. */
export type TaskAction = 'start' | 'complete' | 'unstart' | 'delete' | 'restore';

/**
 * Qué hace la prueba con cada intento: `pass` lo deja llegar al servidor; `abort` corta la conexión sin
 * que llegue; `503` responde 503; `404` responde 404; `lost` lo deja llegar al servidor (que guarda el
 * cambio) y corta la conexión antes de que la respuesta llegue a la pantalla; `hold` lo retiene hasta
 * `release()` y después lo deja llegar; `noTask` responde 200 con un cuerpo que no es una tarea.
 */
export type ActionStep = 'pass' | 'abort' | '503' | '404' | 'lost' | 'hold' | 'noTask';

export type ActionRoute = {
  /** Cuántos intentos (de la pantalla) han llegado al interceptor. */
  attempts: () => number;
  /** Qué hace con los intentos que no tienen paso en la lista (por defecto `pass`). */
  setFallback: (step: ActionStep) => void;
  /** Suelta el intento retenido con `hold`. */
  release: () => void;
  /**
   * Una petición de sondeo, enviada desde la pantalla después de lo que se haya pulsado: cuando
   * vuelve, cualquier intento anterior a ella ya pasó por el interceptor y está contado.
   */
  settle: () => Promise<void>;
};

/** La ruta de una acción sobre una tarea. */
export function actionPath(action: TaskAction, id: number | string): string {
  return `${TASKS_PATH}/${id}/${action}`;
}

/** El aviso de fallo (`role="alert"`) dentro de un elemento de la lista, para cualquier acción. */
export function actionFailure(item: Locator): Locator {
  return item.getByRole('alert');
}

/**
 * Intercepta `POST /api/tasks/{id}/<acción>` y cuenta los intentos de la pantalla. El paso de cada
 * intento es `steps[n]`; el que no tiene paso usa el de reserva.
 */
export async function routeTaskAction(
  page: Page,
  action: TaskAction,
  steps: ActionStep[],
): Promise<ActionRoute> {
  let attempts = 0;
  let fallback: ActionStep = 'pass';
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(`**/api/tasks/*/${action}`, async (route) => {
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
      case 'noTask':
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true }),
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
        actionPath(action, 0),
      );
      expect(status).toBe(204);
    },
  };
}
