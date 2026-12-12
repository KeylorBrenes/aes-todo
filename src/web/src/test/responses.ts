import { vi } from 'vitest';

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export function stubResponse(response: Response) {
  const fetchMock = vi.fn(() => Promise.resolve(response));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

export function stubResponses(responses: Array<Response | (() => Promise<Response>)>) {
  const fetchMock = vi.fn(() => {
    const response = responses.shift();
    return typeof response === 'function' ? response() : Promise.resolve(response as Response);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

export type ResponseHandler = () => Promise<Response>;

export const TASK_DATE = '2026-12-08T19:44:05.123Z';

/** Una tarea tal como la entrega la API, con una fecha por defecto. */
export function apiTask(
  id: number,
  text: string,
  createdAt = TASK_DATE,
  startedAt: string | null = null,
  completedAt: string | null = null,
  deletedAt: string | null = null,
) {
  return { id, text, createdAt, startedAt, completedAt, deletedAt };
}

export const START_DATE = '2026-12-09T14:57:10.456Z';

/** La respuesta 200 de iniciar una tarea: la tarea con su hora de inicio. */
export function startedTask(id: number, text: string, startedAt = START_DATE): ResponseHandler {
  return () => Promise.resolve(jsonResponse(apiTask(id, text, TASK_DATE, startedAt)));
}

export const COMPLETE_DATE = '2026-12-09T16:15:02.789Z';

/** La respuesta 200 de completar una tarea: la tarea con su hora de fin. */
export function completedTask(
  id: number,
  text: string,
  completedAt = COMPLETE_DATE,
  startedAt: string | null = null,
): ResponseHandler {
  return () => Promise.resolve(jsonResponse(apiTask(id, text, TASK_DATE, startedAt, completedAt)));
}

/** La respuesta 200 de guardar el texto de una tarea: la tarea con su texto nuevo. */
export function savedTask(
  id: number,
  text: string,
  startedAt: string | null = null,
): ResponseHandler {
  return () => Promise.resolve(jsonResponse(apiTask(id, text, TASK_DATE, startedAt)));
}

export function createdTask(id: number, text: string, createdAt = TASK_DATE): ResponseHandler {
  return () => Promise.resolve(jsonResponse(apiTask(id, text, createdAt), 201));
}

/** Una etiqueta tal como la entrega la API, con el color por defecto de la paleta. */
export function apiLabel(id: number, name: string, color = 'tomato') {
  return { id, name, color };
}

export function createdLabel(id: number, name: string, color = 'tomato'): ResponseHandler {
  return () => Promise.resolve(jsonResponse(apiLabel(id, name, color), 201));
}

export const serverError: ResponseHandler = () =>
  Promise.resolve(jsonResponse({ error: { code: 'internal' } }, 500));

export const unauthorized: ResponseHandler = () =>
  Promise.resolve(jsonResponse({ error: { code: 'unauthorized' } }, 401));

export const DELETE_DATE = '2026-12-10T09:30:00.000Z';

/** La respuesta 200 de eliminar una tarea: la tarea con su hora de eliminación. */
export function deletedTask(
  id: number,
  text: string,
  startedAt: string | null = null,
  completedAt: string | null = null,
): ResponseHandler {
  return () =>
    Promise.resolve(
      jsonResponse(apiTask(id, text, TASK_DATE, startedAt, completedAt, DELETE_DATE)),
    );
}

/** La respuesta 200 de recuperar una tarea eliminada: la tarea con `deletedAt` nulo. */
export function restoredTask(
  id: number,
  text: string,
  startedAt: string | null = null,
  completedAt: string | null = null,
): ResponseHandler {
  return () => Promise.resolve(jsonResponse(apiTask(id, text, TASK_DATE, startedAt, completedAt)));
}

/** La respuesta 200 de deshacer el inicio de una tarea: la tarea sin hora de inicio. */
export function unstartedTask(id: number, text: string): ResponseHandler {
  return () => Promise.resolve(jsonResponse(apiTask(id, text, TASK_DATE)));
}
