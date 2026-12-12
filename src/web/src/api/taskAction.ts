import { isTask, type Task } from './task';

export type TaskActionResult =
  { kind: 'done'; task: Task } | { kind: 'unauthorized' } | { kind: 'failed' };

type Attempt = TaskActionResult | { kind: 'retry' };

type Action = 'start' | 'complete' | 'unstart' | 'delete' | 'restore';

/** Las esperas entre los intentos: hasta 3 intentos en total. */
const TASK_ACTION_RETRY_DELAYS = [1000, 2000];

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

async function readDone(response: Response, accept: (task: Task) => boolean): Promise<Attempt> {
  try {
    const task: unknown = await response.json();

    return isTask(task) && accept(task) ? { kind: 'done', task } : { kind: 'failed' };
  } catch {
    return { kind: 'failed' };
  }
}

async function attemptAction(
  id: number,
  action: Action,
  accept: (task: Task) => boolean,
): Promise<Attempt> {
  let response: Response;

  try {
    response = await fetch(`/api/tasks/${id}/${action}`, {
      method: 'POST',
      credentials: 'same-origin',
    });
  } catch {
    return { kind: 'retry' };
  }

  if (response.status === 401) {
    return { kind: 'unauthorized' };
  }

  if (response.status >= 500) {
    return { kind: 'retry' };
  }

  return response.status === 200 ? readDone(response, accept) : { kind: 'failed' };
}

/**
 * Pide la acción `action` de la tarea `id`. 200 con una tarea que `accept` da por buena → `done`;
 * 401 → `unauthorized`, sin reintentar; otro estado por debajo de 500 o un cuerpo inesperado →
 * `failed`, sin reintentar. Una red caída o un 5xx se reintentan tras 1 s y tras 2 s; si el
 * tercer intento también falla, `failed`.
 */
export async function runTaskAction(
  id: number,
  action: Action,
  accept: (task: Task) => boolean,
): Promise<TaskActionResult> {
  for (const delay of TASK_ACTION_RETRY_DELAYS) {
    const attempt = await attemptAction(id, action, accept);

    if (attempt.kind !== 'retry') {
      return attempt;
    }

    await wait(delay);
  }

  const last = await attemptAction(id, action, accept);

  return last.kind === 'retry' ? { kind: 'failed' } : last;
}
