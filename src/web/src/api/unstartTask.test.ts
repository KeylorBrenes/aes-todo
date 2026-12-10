import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { unstartTask } from './unstartTask';
import {
  apiTask,
  jsonResponse,
  serverError,
  START_DATE,
  stubResponses,
  TASK_DATE,
  unauthorized,
  unstartedTask,
  type ResponseHandler,
} from '../test/responses';

const networkDown: ResponseHandler = () => Promise.reject(new TypeError('Failed to fetch'));
const unavailable: ResponseHandler = () =>
  Promise.resolve(jsonResponse({ error: { code: 'database_unavailable' } }, 503));
const taskCompleted: ResponseHandler = () =>
  Promise.resolve(jsonResponse({ error: { code: 'task_completed' } }, 409));

const unstarted = { kind: 'unstarted', task: apiTask(7, 'a') };

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('unstartTask', () => {
  it('un 200 con startedAt nulo es unstarted con una sola petición, POST a la ruta de la tarea', async () => {
    const fetchMock = stubResponses([unstartedTask(7, 'a')]);

    expect(await unstartTask(7)).toEqual(unstarted);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/api/tasks/7/unstart', {
      method: 'POST',
      credentials: 'same-origin',
    });
  });

  it('un 200 con startedAt no nulo es failed sin reintentar', async () => {
    const fetchMock = stubResponses([
      () => Promise.resolve(jsonResponse(apiTask(7, 'a', TASK_DATE, START_DATE))),
      unstartedTask(7, 'a'),
    ]);

    const result = unstartTask(7);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(await result).toEqual({ kind: 'failed' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('un 409 es failed con una sola petición', async () => {
    const fetchMock = stubResponses([taskCompleted, unstartedTask(7, 'a')]);

    const result = unstartTask(7);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(await result).toEqual({ kind: 'failed' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('un 401 es unauthorized sin reintentar', async () => {
    const fetchMock = stubResponses([unauthorized, unstartedTask(7, 'a')]);

    const result = unstartTask(7);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(await result).toEqual({ kind: 'unauthorized' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['la red caída', networkDown],
    ['un 503', unavailable],
  ])('tras %s reintenta a los 1000 ms y acaba en unstarted', async (_name, failure) => {
    const fetchMock = stubResponses([failure, unstartedTask(7, 'a')]);

    const result = unstartTask(7);
    await vi.advanceTimersByTimeAsync(999);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);

    expect(await result).toEqual(unstarted);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('tres fallos seguidos son failed, esperando 1000 ms y 2000 ms, sin un cuarto intento', async () => {
    const fetchMock = stubResponses([networkDown, serverError, unavailable, unstartedTask(7, 'a')]);
    const waits = vi.spyOn(globalThis, 'setTimeout');

    const result = unstartTask(7);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(await result).toEqual({ kind: 'failed' });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(waits.mock.calls.map(([, milliseconds]) => milliseconds)).toEqual([1000, 2000]);
  });
});
