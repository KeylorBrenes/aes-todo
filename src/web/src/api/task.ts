export type Task = { id: number; text: string };

/** La forma de una tarea en la API: `id` entero y `text` cadena. */
export function isTask(value: unknown): value is Task {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const { id, text } = value as Record<string, unknown>;

  return typeof id === 'number' && Number.isInteger(id) && typeof text === 'string';
}
