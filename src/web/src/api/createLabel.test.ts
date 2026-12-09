import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLabel } from './createLabel';
import { apiLabel, jsonResponse, stubResponse } from '../test/responses';

afterEach(() => {
  vi.unstubAllGlobals();
});

function validationFailed(fields: Record<string, string>) {
  return jsonResponse({ error: { code: 'validation_failed', message: 'x', fields } }, 400);
}

describe('createLabel', () => {
  it('envía POST /api/labels con JSON, el nombre tal como se escribió y las cookies del mismo origen', async () => {
    const fetchMock = stubResponse(jsonResponse(apiLabel(1, 'Casa', 'blue'), 201));

    await createLabel('  Casa  ', 'blue');

    expect(fetchMock).toHaveBeenCalledWith('/api/labels', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ name: '  Casa  ', color: 'blue' }),
    });
  });

  it('un 201 con una etiqueta válida es created con lo que devolvió el servidor', async () => {
    stubResponse(jsonResponse(apiLabel(7, 'Casa', 'blue'), 201));

    expect(await createLabel('  Casa ', 'blue')).toEqual({
      kind: 'created',
      label: apiLabel(7, 'Casa', 'blue'),
    });
  });

  it('un 401 es unauthorized', async () => {
    stubResponse(jsonResponse({ error: { code: 'unauthorized' } }, 401));

    expect(await createLabel('a', 'tomato')).toEqual({ kind: 'unauthorized' });
  });

  it('un 400 validation_failed con name taken es taken', async () => {
    stubResponse(validationFailed({ name: 'taken' }));

    expect(await createLabel('a', 'tomato')).toEqual({ kind: 'taken' });
  });

  it('un 400 validation_failed con name taken y color invalid es taken', async () => {
    stubResponse(validationFailed({ name: 'taken', color: 'invalid' }));

    expect(await createLabel('a', 'tomato')).toEqual({ kind: 'taken' });
  });

  it.each([
    ['name required', validationFailed({ name: 'required' })],
    ['name length', validationFailed({ name: 'length' })],
    ['solo color invalid', validationFailed({ color: 'invalid' })],
    ['sin fields', jsonResponse({ error: { code: 'validation_failed' } }, 400)],
    [
      'otro código con name taken',
      jsonResponse({ error: { code: 'x', fields: { name: 'taken' } } }, 400),
    ],
    ['invalid_body', jsonResponse({ error: { code: 'invalid_body' } }, 400)],
    ['sin error', jsonResponse({}, 400)],
    ['un error que no es objeto', jsonResponse({ error: 'taken' }, 400)],
    ['un cuerpo null', jsonResponse(null, 400)],
    ['un cuerpo que no es JSON', new Response('no es json', { status: 400 })],
  ])('un 400 con %s es failed', async (_name, response) => {
    stubResponse(response);

    expect(await createLabel('a', 'tomato')).toEqual({ kind: 'failed' });
  });

  it.each([200, 500, 503])('un %i es failed', async (status) => {
    stubResponse(jsonResponse(apiLabel(1, 'a'), status));

    expect(await createLabel('a', 'tomato')).toEqual({ kind: 'failed' });
  });

  it.each([
    ['sin id', { name: 'a', color: 'tomato' }],
    ['un id que no es entero', { id: 'x', name: 'a', color: 'tomato' }],
    ['un nombre que no es cadena', { id: 1, name: 1, color: 'tomato' }],
    ['un color fuera de la paleta', { id: 1, name: 'a', color: 'red' }],
    ['una lista', []],
    ['null', null],
  ])('un 201 con %s es failed', async (_name, body) => {
    stubResponse(jsonResponse(body, 201));

    expect(await createLabel('a', 'tomato')).toEqual({ kind: 'failed' });
  });

  it('un 201 que no es JSON es failed', async () => {
    stubResponse(new Response('no es json', { status: 201 }));

    expect(await createLabel('a', 'tomato')).toEqual({ kind: 'failed' });
  });

  it('la red caída es failed', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    );

    expect(await createLabel('a', 'tomato')).toEqual({ kind: 'failed' });
  });
});
