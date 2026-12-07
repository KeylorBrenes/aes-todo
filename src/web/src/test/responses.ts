import { vi } from 'vitest';

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export function stubResponse(response: Response) {
  const fetchMock = vi.fn(() => Promise.resolve(response));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

export function stubResponses(responses: Array<Response | (() => Promise<Response>)>) {
  const fetchMock = vi.fn(() => {
    const response = responses.shift();
    return typeof response === 'function' ? response() : Promise.resolve(response as Response);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}
