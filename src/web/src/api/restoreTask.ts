import type { Task } from './task';
import { runTaskAction } from './taskAction';

export type RestoreTaskResult =
  { kind: 'restored'; task: Task } | { kind: 'unauthorized' } | { kind: 'failed' };

/**
 * Recupera la tarea eliminada `id`. 200 con la tarea y su `deletedAt` nulo → `restored`; 401 →
 * `unauthorized`, sin reintentar; otro estado por debajo de 500 (un 404 incluido) o un cuerpo
 * inesperado → `failed`, sin reintentar. Una red caída o un 5xx se reintentan (los reintentos
 * viven en `runTaskAction`).
 */
export async function restoreTask(id: number): Promise<RestoreTaskResult> {
  const result = await runTaskAction(id, 'restore', (task) => task.deletedAt === null);

  return result.kind === 'done' ? { kind: 'restored', task: result.task } : result;
}
