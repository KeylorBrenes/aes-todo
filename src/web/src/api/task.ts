export type Task = {
  id: number;
  text: string;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
};

function isReadableDate(value: unknown): value is string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value));
}

/**
 * La forma de una tarea en la API: `id` entero, `text` cadena, `createdAt` una cadena que se lee
 * como fecha, y `startedAt` y `completedAt` `null` o una cadena que se lee como fecha.
 */
export function isTask(value: unknown): value is Task {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const { id, text, createdAt, startedAt, completedAt } = value as Record<string, unknown>;

  return (
    typeof id === 'number' &&
    Number.isInteger(id) &&
    typeof text === 'string' &&
    isReadableDate(createdAt) &&
    (startedAt === null || isReadableDate(startedAt)) &&
    (completedAt === null || isReadableDate(completedAt))
  );
}
