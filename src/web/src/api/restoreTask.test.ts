import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { restoreTask } from './restoreTask';
import {
  apiTask,
  DELETE_DATE,
  jsonResponse,
  serverError,
  stubResponses,
  TASK_DATE,
  unauthorized,
  type ResponseHandler,
} from '../test/responses';

const networkDown: ResponseHandler = () => Promise.reject(new TypeError('Failed to fetch'));
const unavailable: ResponseHandler = () =>
  Promise.resolve(jsonResponse({ error: { code: 'database_unavailable' } }, 503));
const restoredResponse: ResponseHandler = () => Promise.resolve(jsonResponse(apiTask(7, 'a')));

const restored = { kind: 'restored', task: apiTask(7, 'a') };

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('restoreTask', () => {
  it('un 200 con deletedAt nulo es restored con una sola petición, POST a la ruta de recuperar', async () => {
    const fetchMock = stubResponses([restoredResponse]);

    expect(await restoreTask(7)).toEqual(restored);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/api/tasks/7/restore', {
      method: 'POST',
      credentials: 'same-origin',
    });
  });

  it('un 200 con deletedAt con una fecha es failed sin reintentar', async () => {
    const fetchMock = stubResponses([
      () => Promise.resolve(jsonResponse(apiTask(7, 'a', TASK_DATE, null, null, DELETE_DATE))),
      restoredResponse,
    ]);

    const result = restoreTask(7);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(await result).toEqual({ kind: 'failed' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('un 404 es failed con una sola petición', async () => {
    const fetchMock = stubResponses([
      () => Promise.resolve(jsonResponse({ error: { code: 'not_found' } }, 404)),
      restoredResponse,
    ]);

    const result = restoreTask(7);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(await result).toEqual({ kind: 'failed' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('un 401 es unauthorized sin reintentar', async () => {
    const fetchMock = stubResponses([unauthorized, restoredResponse]);

    const result = restoreTask(7);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(await result).toEqual({ kind: 'unauthorized' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['la red caída', networkDown],
    ['un 503', unavailable],
  ])('tras %s reintenta a los 1000 ms y acaba en restored', async (_name, failure) => {
    const fetchMock = stubResponses([failure, restoredResponse]);

    const result = restoreTask(7);
    await vi.advanceTimersByTimeAsync(999);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);

    expect(await result).toEqual(restored);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('tres fallos seguidos son failed, esperando 1000 ms y 2000 ms, sin un cuarto intento', async () => {
    const fetchMock = stubResponses([networkDown, serverError, unavailable, restoredResponse]);
    const waits = vi.spyOn(globalThis, 'setTimeout');

    const result = restoreTask(7);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(await result).toEqual({ kind: 'failed' });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(waits.mock.calls.map(([, milliseconds]) => milliseconds)).toEqual([1000, 2000]);
  });
});
