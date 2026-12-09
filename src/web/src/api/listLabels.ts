import { isLabel, type Label } from './label';

export type ListLabelsResult =
  { kind: 'ok'; labels: Label[] } | { kind: 'unauthorized' } | { kind: 'failed' };

function readLabels(body: unknown): Label[] | null {
  if (typeof body !== 'object' || body === null) {
    return null;
  }

  const { labels } = body as Record<string, unknown>;

  return Array.isArray(labels) && labels.every(isLabel) ? labels : null;
}

/**
 * Pide las etiquetas del dueño, en el orden del servidor. 200 con todas las etiquetas válidas →
 * `ok`; 401 → `unauthorized`; cualquier otra cosa (otro estado, red caída, cuerpo inesperado o
 * que no es JSON) → `failed`.
 */
export async function listLabels(): Promise<ListLabelsResult> {
  try {
    const response = await fetch('/api/labels', { credentials: 'same-origin' });

    if (response.status === 401) {
      return { kind: 'unauthorized' };
    }

    if (response.status !== 200) {
      return { kind: 'failed' };
    }

    const labels = readLabels(await response.json());

    return labels === null ? { kind: 'failed' } : { kind: 'ok', labels };
  } catch {
    return { kind: 'failed' };
  }
}
