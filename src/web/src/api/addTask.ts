import { isTask, type Task } from './task';

export type AddTaskResult =
  | { kind: 'added'; task: Task }
  | { kind: 'unauthorized' }
  | { kind: 'failed' };

/**
 * Agrega una tarea con el texto tal como se escribió. 201 con una tarea válida → `added`;
 * 401 → `unauthorized`; cualquier otra cosa (otro estado, también 400, red caída, cuerpo
 * inesperado o que no es JSON) → `failed`.
 */
export async function addTask(text: string): Promise<AddTaskResult> {
  try {
    const response = await fetch('/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ text }),
    });

    if (response.status === 401) {
      return { kind: 'unauthorized' };
    }

    if (response.status !== 201) {
      return { kind: 'failed' };
    }

    const task: unknown = await response.json();

    return isTask(task) ? { kind: 'added', task } : { kind: 'failed' };
  } catch {
    return { kind: 'failed' };
  }
}
