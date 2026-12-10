import type { Task } from './task';
import { runTaskAction } from './taskAction';

export type CompleteTaskResult =
  { kind: 'completed'; task: Task } | { kind: 'unauthorized' } | { kind: 'failed' };

/**
 * Completa la tarea `id`. 200 con la tarea y su `completedAt` → `completed`; 401 →
 * `unauthorized`, sin reintentar; otro estado por debajo de 500 o un cuerpo inesperado →
 * `failed`, sin reintentar. Una red caída o un 5xx se reintentan (los reintentos viven en
 * `runTaskAction`).
 */
export async function completeTask(id: number): Promise<CompleteTaskResult> {
  const result = await runTaskAction(id, 'complete', (task) => task.completedAt !== null);

  return result.kind === 'done' ? { kind: 'completed', task: result.task } : result;
}
