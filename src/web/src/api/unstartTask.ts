import type { Task } from './task';
import { runTaskAction } from './taskAction';

export type UnstartTaskResult =
  { kind: 'unstarted'; task: Task } | { kind: 'unauthorized' } | { kind: 'failed' };

/**
 * Deshace el inicio de la tarea `id`. 200 con la tarea y su `startedAt` en `null` → `unstarted`;
 * 401 → `unauthorized`, sin reintentar; otro estado por debajo de 500 (un 409 de una tarea
 * completada incluido) o un cuerpo inesperado → `failed`, sin reintentar. Una red caída o un 5xx
 * se reintentan (los reintentos viven en `runTaskAction`).
 */
export async function unstartTask(id: number): Promise<UnstartTaskResult> {
  const result = await runTaskAction(id, 'unstart', (task) => task.startedAt === null);

  return result.kind === 'done' ? { kind: 'unstarted', task: result.task } : result;
}
