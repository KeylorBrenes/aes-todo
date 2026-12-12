import { afterEach, describe, expect, it, vi } from 'vitest';
import { listTasks } from './listTasks';
import { apiTask, jsonResponse, stubResponse, TASK_DATE } from '../test/responses';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('listTasks', () => {
  it('pide GET /api/tasks con las cookies del mismo origen', async () => {
    const fetchMock = stubResponse(jsonResponse({ tasks: [] }));

    await listTasks();

    expect(fetchMock).toHaveBeenCalledWith('/api/tasks', { credentials: 'same-origin' });
  });

  it('un 200 con tareas válidas es ok y conserva el orden', async () => {
    const tasks = [
      apiTask(2, 'segunda\nlínea', '2026-12-08T19:44:05.123Z'),
      apiTask(1, 'primera', '2026-12-07T08:05:00.000Z', '2026-12-09T14:57:10.456Z'),
    ];
    stubResponse(jsonResponse({ tasks }));

    expect(await listTasks()).toEqual({ kind: 'ok', tasks });
  });

  it('un 200 sin tareas es ok con una lista vacía', async () => {
    stubResponse(jsonResponse({ tasks: [] }));

    expect(await listTasks()).toEqual({ kind: 'ok', tasks: [] });
  });

  it('un 401 es unauthorized', async () => {
    stubResponse(jsonResponse({ error: { code: 'unauthorized' } }, 401));

    expect(await listTasks()).toEqual({ kind: 'unauthorized' });
  });

  it.each([201, 400, 500, 503])('un %i es failed', async (status) => {
    stubResponse(jsonResponse({ tasks: [] }, status));

    expect(await listTasks()).toEqual({ kind: 'failed' });
  });

  it.each([
    ['sin tasks', {}],
    ['tasks que no es lista', { tasks: 'x' }],
    [
      'una tarea sin id',
      {
        tasks: [
          { text: 'a', createdAt: TASK_DATE, startedAt: null, completedAt: null, deletedAt: null },
        ],
      },
    ],
    ['un id que no es entero', { tasks: [apiTask(1.5, 'a')] }],
    [
      'un texto que no es cadena',
      {
        tasks: [
          {
            id: 1,
            text: 3,
            createdAt: TASK_DATE,
            startedAt: null,
            completedAt: null,
            deletedAt: null,
          },
        ],
      },
    ],
    ['una tarea sin fecha', { tasks: [{ id: 1, text: 'a' }] }],
    ['una tarea con una fecha inválida', { tasks: [apiTask(1, 'a', 'ayer')] }],
    ['una tarea sin startedAt', { tasks: [{ id: 1, text: 'a', createdAt: TASK_DATE }] }],
    ['una tarea con un startedAt inválido', { tasks: [apiTask(1, 'a', TASK_DATE, 'ayer')] }],
    ['una tarea válida y otra no', { tasks: [apiTask(1, 'a'), null] }],
    ['un cuerpo que no es objeto', null],
  ])('un 200 con %s es failed', async (_name, body) => {
    stubResponse(jsonResponse(body));

    expect(await listTasks()).toEqual({ kind: 'failed' });
  });

  it('un 200 que no es JSON es failed', async () => {
    stubResponse(new Response('no es json', { status: 200 }));

    expect(await listTasks()).toEqual({ kind: 'failed' });
  });

  it('la red caída es failed', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    );

    expect(await listTasks()).toEqual({ kind: 'failed' });
  });
});
