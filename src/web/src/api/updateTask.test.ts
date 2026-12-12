import { afterEach, describe, expect, it, vi } from 'vitest';
import { updateTask } from './updateTask';
import { apiTask, jsonResponse, savedTask, stubResponse, TASK_DATE } from '../test/responses';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('updateTask', () => {
  it('envía PATCH /api/tasks/{id} con JSON, el texto sin normalizar y las cookies del mismo origen', async () => {
    const fetchMock = stubResponse(jsonResponse(apiTask(7, 'a')));

    await updateTask(7, '  a\r\nb  ');

    expect(fetchMock).toHaveBeenCalledExactlyOnceWith('/api/tasks/7', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ text: '  a\r\nb  ' }),
    });
  });

  it('un 200 con una tarea válida es saved con lo que devolvió el servidor', async () => {
    stubResponse(jsonResponse(apiTask(7, 'a\nb')));

    expect(await updateTask(7, '  a\r\nb ')).toEqual({ kind: 'saved', task: apiTask(7, 'a\nb') });
  });

  it('un 200 conserva la fecha de inicio de la tarea iniciada', async () => {
    const started = apiTask(7, 'a', TASK_DATE, '2026-12-09T14:57:10.456Z');
    stubResponse(jsonResponse(started));

    expect(await updateTask(7, 'a')).toEqual({ kind: 'saved', task: started });
  });

  it('un 200 de savedTask es saved', async () => {
    vi.stubGlobal('fetch', vi.fn(savedTask(7, 'nuevo')));

    expect(await updateTask(7, 'nuevo')).toEqual({ kind: 'saved', task: apiTask(7, 'nuevo') });
  });

  it('un 401 es unauthorized', async () => {
    stubResponse(jsonResponse({ error: { code: 'unauthorized' } }, 401));

    expect(await updateTask(7, 'a')).toEqual({ kind: 'unauthorized' });
  });

  it.each([201, 400, 404, 500, 503])('un %i es failed', async (status) => {
    stubResponse(jsonResponse(apiTask(7, 'a'), status));

    expect(await updateTask(7, 'a')).toEqual({ kind: 'failed' });
  });

  it.each([
    [
      'sin id',
      { text: 'a', createdAt: TASK_DATE, startedAt: null, completedAt: null, deletedAt: null },
    ],
    [
      'un texto que no es cadena',
      { id: 7, text: 1, createdAt: TASK_DATE, startedAt: null, completedAt: null, deletedAt: null },
    ],
    ['sin fecha', { id: 7, text: 'a' }],
    [
      'un startedAt inválido',
      {
        id: 7,
        text: 'a',
        createdAt: TASK_DATE,
        startedAt: 'ayer',
        completedAt: null,
        deletedAt: null,
      },
    ],
    ['una lista', []],
    ['null', null],
  ])('un 200 con %s es failed', async (_name, body) => {
    stubResponse(jsonResponse(body));

    expect(await updateTask(7, 'a')).toEqual({ kind: 'failed' });
  });

  it('un 200 que no es JSON es failed', async () => {
    stubResponse(new Response('no es json', { status: 200 }));

    expect(await updateTask(7, 'a')).toEqual({ kind: 'failed' });
  });

  it('la red caída es failed', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    );

    expect(await updateTask(7, 'a')).toEqual({ kind: 'failed' });
  });
});
