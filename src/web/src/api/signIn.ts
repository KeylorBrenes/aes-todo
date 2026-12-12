export type SignInResult =
  | { kind: 'signedIn'; username: string }
  | { kind: 'rejected' }
  | { kind: 'locked'; retryAfter: number }
  | { kind: 'failed' };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readSignedIn(body: unknown): SignInResult {
  if (isRecord(body) && typeof body.username === 'string') {
    return { kind: 'signedIn', username: body.username };
  }

  return { kind: 'failed' };
}

function readRetryAfter(body: unknown): number | null {
  const error = isRecord(body) ? body.error : undefined;
  const retryAfter = isRecord(error) ? error.retryAfter : undefined;

  if (typeof retryAfter === 'number' && Number.isInteger(retryAfter) && retryAfter >= 1) {
    return retryAfter;
  }

  return null;
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

/**
 * Inicia la sesión del único dueño. 200 con el usuario → `signedIn`; 401 → `rejected`;
 * 429 con `error.retryAfter` entero y al menos 1 → `locked`; cualquier otra cosa (otro estado,
 * red caída, cuerpo inesperado o que no es JSON, 429 sin `retryAfter` válido) → `failed`.
 */
export async function signIn(username: string, password: string): Promise<SignInResult> {
  try {
    const response = await fetch('/api/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ username, password }),
    });

    if (response.status === 401) {
      return { kind: 'rejected' };
    }

    if (response.status === 429) {
      const retryAfter = readRetryAfter(await readJson(response));
      return retryAfter === null ? { kind: 'failed' } : { kind: 'locked', retryAfter };
    }

    if (response.status === 200) {
      return readSignedIn(await readJson(response));
    }

    return { kind: 'failed' };
  } catch {
    return { kind: 'failed' };
  }
}
