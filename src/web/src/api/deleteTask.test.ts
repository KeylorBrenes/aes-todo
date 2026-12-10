import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteTask } from './deleteTask';
import {
  apiTask,
  jsonResponse,
  serverError,
  stubResponses,
  TASK_DATE,
  unauthorized,
  type ResponseHandler,
} from '../test/responses';

const DELETED_DATE = '2026-12-10T09:30:00.000Z';

const networkDown: ResponseHandler = () => Promise.reject(new TypeError('Failed to fetch'));
const unavailable: ResponseHandler = () =>
  Promise.resolve(jsonResponse({ error: { code: 'database_unavailable' } }, 503));
const deletedResponse: ResponseHandler = () =>
  Promise.resolve(jsonResponse(apiTask(7, 'a', TASK_DATE, null, null, DELETED_DATE)));

const deleted = { kind: 'deleted', task: apiTask(7, 'a', TASK_DATE, null, null, DELETED_DATE) };

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('deleteTask', () => {
  it('un 200 con deletedAt es deleted con una sola petición, POST a la ruta de eliminar', async () => {
    const fetchMock = stubResponses([deletedResponse]);

    expect(await deleteTask(7)).toEqual(deleted);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/api/tasks/7/delete', {
      method: 'POST',
      credentials: 'same-origin',
    });
  });

  it('un 200 con deletedAt nulo es failed sin reintentar', async () => {
    const fetchMock = stubResponses([
      () => Promise.resolve(jsonResponse(apiTask(7, 'a'))),
      deletedResponse,
    ]);

    const result = deleteTask(7);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(await result).toEqual({ kind: 'failed' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['un 404', 404, 'not_found'],
    ['un 409', 409, 'task_completed'],
  ])('%s es failed con una sola petición', async (_name, status, code) => {
    const fetchMock = stubResponses([
      () => Promise.resolve(jsonResponse({ error: { code } }, status)),
      deletedResponse,
    ]);

    const result = deleteTask(7);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(await result).toEqual({ kind: 'failed' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('un 401 es unauthorized sin reintentar', async () => {
    const fetchMock = stubResponses([unauthorized, deletedResponse]);

    const result = deleteTask(7);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(await result).toEqual({ kind: 'unauthorized' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['la red caída', networkDown],
    ['un 503', unavailable],
  ])('tras %s reintenta a los 1000 ms y acaba en deleted', async (_name, failure) => {
    const fetchMock = stubResponses([failure, deletedResponse]);

    const result = deleteTask(7);
    await vi.advanceTimersByTimeAsync(999);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);

    expect(await result).toEqual(deleted);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('tres fallos seguidos son failed, esperando 1000 ms y 2000 ms, sin un cuarto intento', async () => {
    const fetchMock = stubResponses([networkDown, serverError, unavailable, deletedResponse]);
    const waits = vi.spyOn(globalThis, 'setTimeout');

    const result = deleteTask(7);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(await result).toEqual({ kind: 'failed' });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(waits.mock.calls.map(([, milliseconds]) => milliseconds)).toEqual([1000, 2000]);
  });
});
