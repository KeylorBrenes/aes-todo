import { isTask, type Task } from './task';

export type ListTasksResult =
  | { kind: 'ok'; tasks: Task[] }
  | { kind: 'unauthorized' }
  | { kind: 'failed' };

function readTasks(body: unknown): Task[] | null {
  if (typeof body !== 'object' || body === null) {
    return null;
  }

  const { tasks } = body as Record<string, unknown>;

  return Array.isArray(tasks) && tasks.every(isTask) ? tasks : null;
}

/**
 * Pide las tareas del dueño, la más reciente primero. 200 con todas las tareas válidas → `ok`;
 * 401 → `unauthorized`; cualquier otra cosa (otro estado, red caída, cuerpo inesperado o que
 * no es JSON) → `failed`.
 */
export async function listTasks(): Promise<ListTasksResult> {
  try {
    const response = await fetch('/api/tasks', { credentials: 'same-origin' });

    if (response.status === 401) {
      return { kind: 'unauthorized' };
    }

    if (response.status !== 200) {
      return { kind: 'failed' };
    }

    const tasks = readTasks(await response.json());

    return tasks === null ? { kind: 'failed' } : { kind: 'ok', tasks };
  } catch {
    return { kind: 'failed' };
  }
}
