import type { Task } from './task';
import { runTaskAction } from './taskAction';

export type DeleteTaskResult =
  { kind: 'deleted'; task: Task } | { kind: 'unauthorized' } | { kind: 'failed' };

/**
 * Elimina la tarea `id`. 200 con la tarea y su `deletedAt` con una fecha → `deleted`; 401 →
 * `unauthorized`, sin reintentar; otro estado por debajo de 500 (un 404 o un 409 incluidos) o un
 * cuerpo inesperado → `failed`, sin reintentar. Una red caída o un 5xx se reintentan (los
 * reintentos viven en `runTaskAction`).
 */
export async function deleteTask(id: number): Promise<DeleteTaskResult> {
  const result = await runTaskAction(id, 'delete', (task) => task.deletedAt !== null);

  return result.kind === 'done' ? { kind: 'deleted', task: result.task } : result;
}
