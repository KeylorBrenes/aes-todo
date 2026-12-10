import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { completeTask } from './completeTask';
import {
  apiTask,
  COMPLETE_DATE,
  completedTask,
  jsonResponse,
  serverError,
  START_DATE,
  stubResponses,
  TASK_DATE,
  unauthorized,
  type ResponseHandler,
} from '../test/responses';

const networkDown: ResponseHandler = () => Promise.reject(new TypeError('Failed to fetch'));
const unavailable: ResponseHandler = () =>
  Promise.resolve(jsonResponse({ error: { code: 'database_unavailable' } }, 503));
const notFound: ResponseHandler = () =>
  Promise.resolve(jsonResponse({ error: { code: 'not_found' } }, 404));

const completed = {
  kind: 'completed',
  task: apiTask(7, 'a', TASK_DATE, START_DATE, COMPLETE_DATE),
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('completeTask', () => {
  it('un 200 con completedAt es completed con una sola petición, POST a la ruta de completar', async () => {
    const fetchMock = stubResponses([completedTask(7, 'a', COMPLETE_DATE, START_DATE)]);

    expect(await completeTask(7)).toEqual(completed);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/api/tasks/7/complete', {
      method: 'POST',
      credentials: 'same-origin',
    });
  });

  it.each([
    ['una tarea sin completar', () => Promise.resolve(jsonResponse(apiTask(7, 'a')))],
    ['una lista', () => Promise.resolve(jsonResponse([]))],
    ['algo que no es JSON', () => Promise.resolve(new Response('no es json', { status: 200 }))],
  ])('un 200 con %s es failed con una sola petición', async (_name, body) => {
    const fetchMock = stubResponses([body, completedTask(7, 'a')]);

    const result = completeTask(7);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(await result).toEqual({ kind: 'failed' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('un 404 es failed sin reintentar', async () => {
    const fetchMock = stubResponses([notFound, completedTask(7, 'a')]);

    const result = completeTask(7);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(await result).toEqual({ kind: 'failed' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('un 503 y luego un 200 es completed con dos peticiones, la segunda tras 1000 ms', async () => {
    const fetchMock = stubResponses([
      unavailable,
      completedTask(7, 'a', COMPLETE_DATE, START_DATE),
    ]);

    const result = completeTask(7);
    await vi.advanceTimersByTimeAsync(999);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);

    expect(await result).toEqual(completed);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('un 401 es unauthorized con una sola petición', async () => {
    const fetchMock = stubResponses([unauthorized, completedTask(7, 'a')]);

    const result = completeTask(7);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(await result).toEqual({ kind: 'unauthorized' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('tres fallos de red son failed con tres peticiones', async () => {
    const fetchMock = stubResponses([networkDown, networkDown, serverError, completedTask(7, 'a')]);

    const result = completeTask(7);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(await result).toEqual({ kind: 'failed' });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
