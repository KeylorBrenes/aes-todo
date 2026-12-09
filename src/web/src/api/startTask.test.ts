import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startTask } from './startTask';
import {
  apiTask,
  jsonResponse,
  serverError,
  START_DATE,
  startedTask,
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
const badRequest: ResponseHandler = () =>
  Promise.resolve(jsonResponse({ error: { code: 'validation_failed' } }, 400));

const started = { kind: 'started', task: apiTask(7, 'a', TASK_DATE, START_DATE) };

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('startTask', () => {
  it('un 200 al primer intento es started con una sola petición, POST a la ruta de la tarea', async () => {
    const fetchMock = stubResponses([startedTask(7, 'a')]);

    expect(await startTask(7)).toEqual(started);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/api/tasks/7/start', {
      method: 'POST',
      credentials: 'same-origin',
    });
  });

  it.each([
    ['la red caída', networkDown],
    ['un 500', serverError],
    ['un 503', unavailable],
  ])('tras %s reintenta a los 1000 ms y acaba en started', async (_name, failure) => {
    const fetchMock = stubResponses([failure, startedTask(7, 'a')]);

    const result = startTask(7);
    await vi.advanceTimersByTimeAsync(999);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);

    expect(await result).toEqual(started);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('tras dos fallos el tercer intento llega a los 2000 ms de espera y acaba en started', async () => {
    const fetchMock = stubResponses([serverError, networkDown, startedTask(7, 'a')]);

    const result = startTask(7);
    await vi.advanceTimersByTimeAsync(1000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1999);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);

    expect(await result).toEqual(started);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('tres fallos seguidos son failed, con tres peticiones y sin un cuarto intento', async () => {
    const fetchMock = stubResponses([networkDown, serverError, unavailable, startedTask(7, 'a')]);

    const result = startTask(7);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(await result).toEqual({ kind: 'failed' });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('solo espera 1000 ms y 2000 ms entre intentos', async () => {
    stubResponses([serverError, serverError, serverError]);
    const waits = vi.spyOn(globalThis, 'setTimeout');

    const result = startTask(7);
    await vi.advanceTimersByTimeAsync(10_000);
    await result;

    expect(waits.mock.calls.map(([, milliseconds]) => milliseconds)).toEqual([1000, 2000]);
  });

  it.each([1, 2])('un 401 en el intento %i es unauthorized sin más peticiones', async (attempt) => {
    const responses = attempt === 1 ? [unauthorized] : [serverError, unauthorized];
    const fetchMock = stubResponses([...responses, startedTask(7, 'a')]);

    const result = startTask(7);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(await result).toEqual({ kind: 'unauthorized' });
    expect(fetchMock).toHaveBeenCalledTimes(attempt);
  });

  it.each([
    ['un 404', notFound],
    ['un 400', badRequest],
  ])('%s es failed sin reintentar', async (_name, failure) => {
    const fetchMock = stubResponses([failure, startedTask(7, 'a')]);

    const result = startTask(7);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(await result).toEqual({ kind: 'failed' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['una tarea sin iniciar', () => Promise.resolve(jsonResponse(apiTask(7, 'a')))],
    [
      'una tarea sin startedAt',
      () => Promise.resolve(jsonResponse({ id: 7, text: 'a', createdAt: TASK_DATE })),
    ],
    [
      'un startedAt inválido',
      () => Promise.resolve(jsonResponse(apiTask(7, 'a', TASK_DATE, 'ayer'))),
    ],
    ['una lista', () => Promise.resolve(jsonResponse([]))],
    ['algo que no es JSON', () => Promise.resolve(new Response('no es json', { status: 200 }))],
  ])('un 200 con %s es failed sin reintentar', async (_name, body) => {
    const fetchMock = stubResponses([body, startedTask(7, 'a')]);

    const result = startTask(7);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(await result).toEqual({ kind: 'failed' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
