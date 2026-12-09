export type Task = { id: number; text: string; createdAt: string };

/**
 * La forma de una tarea en la API: `id` entero, `text` cadena y `createdAt` una cadena que se lee
 * como fecha.
 */
export function isTask(value: unknown): value is Task {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const { id, text, createdAt } = value as Record<string, unknown>;

  return (
    typeof id === 'number' &&
    Number.isInteger(id) &&
    typeof text === 'string' &&
    typeof createdAt === 'string' &&
    !Number.isNaN(Date.parse(createdAt))
  );
}
