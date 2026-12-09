import { isLabel, type Label, type LabelColor } from './label';

export type CreateLabelResult =
  | { kind: 'created'; label: Label }
  | { kind: 'taken' }
  | { kind: 'unauthorized' }
  | { kind: 'failed' };

function isNameTaken(body: unknown): boolean {
  if (typeof body !== 'object' || body === null) {
    return false;
  }

  const { error } = body as Record<string, unknown>;

  if (typeof error !== 'object' || error === null) {
    return false;
  }

  const { code, fields } = error as Record<string, unknown>;

  if (code !== 'validation_failed' || typeof fields !== 'object' || fields === null) {
    return false;
  }

  return (fields as Record<string, unknown>).name === 'taken';
}

/**
 * Crea una etiqueta con el nombre y el color tal como se eligieron. 201 con una etiqueta válida →
 * `created`; 401 → `unauthorized`; 400 `validation_failed` con `fields.name` en `taken` →
 * `taken`; cualquier otra cosa (otro estado, otro 400, red caída, cuerpo inesperado o que no es
 * JSON) → `failed`.
 */
export async function createLabel(name: string, color: LabelColor): Promise<CreateLabelResult> {
  try {
    const response = await fetch('/api/labels', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ name, color }),
    });

    if (response.status === 401) {
      return { kind: 'unauthorized' };
    }

    if (response.status === 400) {
      return isNameTaken(await response.json()) ? { kind: 'taken' } : { kind: 'failed' };
    }

    if (response.status !== 201) {
      return { kind: 'failed' };
    }

    const label: unknown = await response.json();

    return isLabel(label) ? { kind: 'created', label } : { kind: 'failed' };
  } catch {
    return { kind: 'failed' };
  }
}
