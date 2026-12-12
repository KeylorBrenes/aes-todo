import { afterEach, describe, expect, it, vi } from 'vitest';
import { signOut } from './signOut';

function stubStatus(status: number) {
  const body = status === 204 ? null : '{}';
  const fetchMock = vi.fn(() => Promise.resolve(new Response(body, { status })));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('signOut', () => {
  it('envía DELETE a /api/session con las cookies del mismo origen', async () => {
    const fetchMock = stubStatus(204);

    await signOut();

    expect(fetchMock).toHaveBeenCalledWith('/api/session', {
      method: 'DELETE',
      credentials: 'same-origin',
    });
  });

  it('un 204 es true', async () => {
    stubStatus(204);

    expect(await signOut()).toBe(true);
  });

  it.each([200, 401, 500, 503])('un %i es false', async (status) => {
    stubStatus(status);

    expect(await signOut()).toBe(false);
  });

  it('la red caída es false', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    );

    expect(await signOut()).toBe(false);
  });
});
