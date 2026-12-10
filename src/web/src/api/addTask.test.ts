import { afterEach, describe, expect, it, vi } from 'vitest';
import { addTask } from './addTask';
import { apiTask, jsonResponse, stubResponse, TASK_DATE } from '../test/responses';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('addTask', () => {
  it('envía POST /api/tasks con JSON, el texto tal como se escribió y las cookies del mismo origen', async () => {
    const fetchMock = stubResponse(jsonResponse(apiTask(1, 'a'), 201));

    await addTask('  a\nb  ');

    expect(fetchMock).toHaveBeenCalledWith('/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ text: '  a\nb  ' }),
    });
  });

  it('un 201 con una tarea válida es added con lo que devolvió el servidor', async () => {
    stubResponse(jsonResponse(apiTask(7, 'a\nb'), 201));

    expect(await addTask('  a\r\nb ')).toEqual({ kind: 'added', task: apiTask(7, 'a\nb') });
  });

  it('un 401 es unauthorized', async () => {
    stubResponse(jsonResponse({ error: { code: 'unauthorized' } }, 401));

    expect(await addTask('a')).toEqual({ kind: 'unauthorized' });
  });

  it.each([200, 400, 500, 503])('un %i es failed', async (status) => {
    stubResponse(jsonResponse(apiTask(1, 'a'), status));

    expect(await addTask('a')).toEqual({ kind: 'failed' });
  });

  it.each([
    [
      'sin id',
      { text: 'a', createdAt: TASK_DATE, startedAt: null, completedAt: null, deletedAt: null },
    ],
    [
      'un id que no es entero',
      {
        id: 'x',
        text: 'a',
        createdAt: TASK_DATE,
        startedAt: null,
        completedAt: null,
        deletedAt: null,
      },
    ],
    [
      'un texto que no es cadena',
      { id: 1, text: 1, createdAt: TASK_DATE, startedAt: null, completedAt: null, deletedAt: null },
    ],
    ['sin fecha', { id: 1, text: 'a' }],
    [
      'una fecha inválida',
      { id: 1, text: 'a', createdAt: 'ayer', startedAt: null, completedAt: null, deletedAt: null },
    ],
    ['sin startedAt', { id: 1, text: 'a', createdAt: TASK_DATE }],
    [
      'un startedAt inválido',
      {
        id: 1,
        text: 'a',
        createdAt: TASK_DATE,
        startedAt: 'ayer',
        completedAt: null,
        deletedAt: null,
      },
    ],
    ['una lista', []],
    ['null', null],
  ])('un 201 con %s es failed', async (_name, body) => {
    stubResponse(jsonResponse(body, 201));

    expect(await addTask('a')).toEqual({ kind: 'failed' });
  });

  it('un 201 que no es JSON es failed', async () => {
    stubResponse(new Response('no es json', { status: 201 }));

    expect(await addTask('a')).toEqual({ kind: 'failed' });
  });

  it('la red caída es failed', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    );

    expect(await addTask('a')).toEqual({ kind: 'failed' });
  });
});
