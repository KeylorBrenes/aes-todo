import type { Task } from './task';
import { runTaskAction } from './taskAction';

export type StartTaskResult =
  { kind: 'started'; task: Task } | { kind: 'unauthorized' } | { kind: 'failed' };

/**
 * Inicia la tarea `id`. 200 con la tarea y su `startedAt` → `started`; 401 → `unauthorized`, sin
 * reintentar; otro estado por debajo de 500 o un cuerpo inesperado → `failed`, sin reintentar.
 * Una red caída o un 5xx se reintentan (los reintentos viven en `runTaskAction`).
 */
export async function startTask(id: number): Promise<StartTaskResult> {
  const result = await runTaskAction(id, 'start', (task) => task.startedAt !== null);

  return result.kind === 'done' ? { kind: 'started', task: result.task } : result;
}
