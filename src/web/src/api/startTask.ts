import { isTask, type Task } from './task';

export type StartTaskResult =
  { kind: 'started'; task: Task } | { kind: 'unauthorized' } | { kind: 'failed' };

type Attempt = StartTaskResult | { kind: 'retry' };

/** Las esperas entre los intentos: hasta 3 intentos en total. */
const START_RETRY_DELAYS = [1000, 2000];

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

async function readStarted(response: Response): Promise<Attempt> {
  try {
    const task: unknown = await response.json();

    return isTask(task) && task.startedAt !== null ? { kind: 'started', task } : { kind: 'failed' };
  } catch {
    return { kind: 'failed' };
  }
}

async function attemptStart(id: number): Promise<Attempt> {
  let response: Response;

  try {
    response = await fetch(`/api/tasks/${id}/start`, {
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

  return response.status === 200 ? readStarted(response) : { kind: 'failed' };
}

/**
 * Inicia la tarea `id`. 200 con la tarea y su `startedAt` → `started`; 401 → `unauthorized`, sin
 * reintentar; otro estado por debajo de 500 o un cuerpo inesperado → `failed`, sin reintentar.
 * Una red caída o un 5xx se reintentan tras 1 s y tras 2 s; si el tercer intento también falla,
 * `failed`.
 */
export async function startTask(id: number): Promise<StartTaskResult> {
  for (const delay of START_RETRY_DELAYS) {
    const attempt = await attemptStart(id);

    if (attempt.kind !== 'retry') {
      return attempt;
    }

    await wait(delay);
  }

  const last = await attemptStart(id);

  return last.kind === 'retry' ? { kind: 'failed' } : last;
}
