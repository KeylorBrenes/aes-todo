import { isTask, type Task } from './task';

export type UpdateTaskResult =
  { kind: 'saved'; task: Task } | { kind: 'unauthorized' } | { kind: 'failed' };

/**
 * Cambia el texto de la tarea `id`, tal como se escribió. 200 con una tarea válida → `saved`;
 * 401 → `unauthorized`; cualquier otra cosa (otro estado, también 400 y 404, red caída, cuerpo
 * inesperado o que no es JSON) → `failed`.
 */
export async function updateTask(id: number, text: string): Promise<UpdateTaskResult> {
  try {
    const response = await fetch(`/api/tasks/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ text }),
    });

    if (response.status === 401) {
      return { kind: 'unauthorized' };
    }

    if (response.status !== 200) {
      return { kind: 'failed' };
    }

    const task: unknown = await response.json();

    return isTask(task) ? { kind: 'saved', task } : { kind: 'failed' };
  } catch {
    return { kind: 'failed' };
  }
}
