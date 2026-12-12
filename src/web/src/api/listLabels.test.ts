import { afterEach, describe, expect, it, vi } from 'vitest';
import { listLabels } from './listLabels';
import { apiLabel, jsonResponse, stubResponse } from '../test/responses';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('listLabels', () => {
  it('pide GET /api/labels con las cookies del mismo origen', async () => {
    const fetchMock = stubResponse(jsonResponse({ labels: [] }));

    await listLabels();

    expect(fetchMock).toHaveBeenCalledWith('/api/labels', { credentials: 'same-origin' });
  });

  it('un 200 con etiquetas válidas es ok y conserva el orden', async () => {
    const labels = [apiLabel(1, 'Casa', 'tomato'), apiLabel(2, 'Trabajo', 'slate')];
    stubResponse(jsonResponse({ labels }));

    expect(await listLabels()).toEqual({ kind: 'ok', labels });
  });

  it('un 200 sin etiquetas es ok con una lista vacía', async () => {
    stubResponse(jsonResponse({ labels: [] }));

    expect(await listLabels()).toEqual({ kind: 'ok', labels: [] });
  });

  it('un 401 es unauthorized', async () => {
    stubResponse(jsonResponse({ error: { code: 'unauthorized' } }, 401));

    expect(await listLabels()).toEqual({ kind: 'unauthorized' });
  });

  it.each([201, 400, 500, 503])('un %i es failed', async (status) => {
    stubResponse(jsonResponse({ labels: [] }, status));

    expect(await listLabels()).toEqual({ kind: 'failed' });
  });

  it.each([
    ['sin labels', {}],
    ['labels que no es lista', { labels: 'x' }],
    ['una etiqueta sin id', { labels: [{ name: 'a', color: 'tomato' }] }],
    ['un id que no es entero', { labels: [apiLabel(1.5, 'a')] }],
    ['un nombre que no es cadena', { labels: [{ id: 1, name: 3, color: 'tomato' }] }],
    ['un color fuera de la paleta', { labels: [apiLabel(1, 'a', 'red')] }],
    ['una etiqueta válida y otra no', { labels: [apiLabel(1, 'a'), apiLabel(2, 'b', 'Tomato')] }],
    ['un cuerpo que no es objeto', null],
  ])('un 200 con %s es failed', async (_name, body) => {
    stubResponse(jsonResponse(body));

    expect(await listLabels()).toEqual({ kind: 'failed' });
  });

  it('un 200 que no es JSON es failed', async () => {
    stubResponse(new Response('no es json', { status: 200 }));

    expect(await listLabels()).toEqual({ kind: 'failed' });
  });

  it('la red caída es failed', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    );

    expect(await listLabels()).toEqual({ kind: 'failed' });
  });
});
