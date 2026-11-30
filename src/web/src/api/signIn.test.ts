import { afterEach, describe, expect, it, vi } from 'vitest';
import { signIn } from './signIn';

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function stubResponse(response: Response) {
  const fetchMock = vi.fn(() => Promise.resolve(response));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('signIn', () => {
  it('envía el usuario y la contraseña tal cual, como JSON y con las cookies del mismo origen', async () => {
    const fetchMock = stubResponse(jsonResponse({ username: 'ana' }, 200));

    await signIn('Ana', ' una frase larga y secreta ');

    expect(fetchMock).toHaveBeenCalledWith('/api/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ username: 'Ana', password: ' una frase larga y secreta ' }),
    });
  });

  it('un 200 con el usuario es «signedIn»', async () => {
    stubResponse(jsonResponse({ username: 'ana' }, 200));

    expect(await signIn('Ana', 'x')).toEqual({ kind: 'signedIn', username: 'ana' });
  });

  it('un 200 con otro cuerpo es «failed»', async () => {
    for (const body of [{ user: 'ana' }, { username: 3 }, { username: null }, null]) {
      stubResponse(jsonResponse(body, 200));

      expect(await signIn('ana', 'x'), JSON.stringify(body)).toEqual({ kind: 'failed' });
    }
  });

  it('un 401 es «rejected»', async () => {
    for (const body of [
      { error: { code: 'invalid_credentials', message: 'm' } },
      { error: { code: 'invalid_body', message: 'm' } },
      {},
    ]) {
      stubResponse(jsonResponse(body, 401));

      expect(await signIn('ana', 'x'), JSON.stringify(body)).toEqual({ kind: 'rejected' });
    }
  });

  it('un 429 con «retryAfter» entero y al menos 1 es «locked»', async () => {
    for (const retryAfter of [1, 45]) {
      stubResponse(
        jsonResponse(
          { error: { code: 'too_many_attempts', message: 'm', retryAfter } },
          429,
        ),
      );

      expect(await signIn('ana', 'x'), String(retryAfter)).toEqual({
        kind: 'locked',
        retryAfter,
      });
    }
  });

  it('un 429 sin «retryAfter» válido es «failed»', async () => {
    for (const body of [
      {},
      { error: { code: 'too_many_attempts', message: 'm' } },
      { error: { code: 'too_many_attempts', message: 'm', retryAfter: 0 } },
      { error: { code: 'too_many_attempts', message: 'm', retryAfter: -3 } },
      { error: { code: 'too_many_attempts', message: 'm', retryAfter: 1.5 } },
      { error: { code: 'too_many_attempts', message: 'm', retryAfter: '45' } },
      { error: { code: 'too_many_attempts', message: 'm', retryAfter: null } },
    ]) {
      stubResponse(jsonResponse(body, 429));

      expect(await signIn('ana', 'x'), JSON.stringify(body)).toEqual({ kind: 'failed' });
    }
  });

  it('un 500 y un 503 son «failed»', async () => {
    for (const status of [500, 503]) {
      stubResponse(jsonResponse({ error: { code: 'internal', message: 'm' } }, status));

      expect(await signIn('ana', 'x'), String(status)).toEqual({ kind: 'failed' });
    }
  });

  it('una red caída es «failed»', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));

    expect(await signIn('ana', 'x')).toEqual({ kind: 'failed' });
  });

  it('un cuerpo que no es JSON es «failed»', async () => {
    for (const status of [200, 429]) {
      stubResponse(new Response('<html></html>', { status }));

      expect(await signIn('ana', 'x'), String(status)).toEqual({ kind: 'failed' });
    }
  });
});
