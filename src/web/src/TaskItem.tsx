import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { startTask } from './api/startTask';
import type { Task } from './api/task';
import { texts } from './i18n/es';

type Props = {
  task: Task;
  onStarted: (task: Task) => void;
  onSessionLost: () => void;
};

type Phase = 'idle' | 'starting' | 'failed';

/** Una tarjeta de tarea: su texto, sus fechas y la acción de iniciarla con su propio estado. */
export function TaskItem({ task, onStarted, onSessionLost }: Props) {
  const [phase, setPhase] = useState<Phase>('idle');
  const startedRef = useRef<HTMLTimeElement>(null);
  const starting = useRef(false);
  const active = useRef(true);

  useEffect(() => {
    active.current = true;

    return () => {
      active.current = false;
    };
  }, []);

  async function start() {
    if (starting.current) {
      return;
    }

    starting.current = true;
    setPhase('starting');

    const result = await startTask(task.id);
    starting.current = false;

    if (!active.current) {
      return;
    }

    if (result.kind === 'started') {
      flushSync(() => onStarted(result.task));
      startedRef.current?.focus();
    } else if (result.kind === 'unauthorized') {
      setPhase('idle');
      onSessionLost();
    } else {
      setPhase('failed');
    }
  }

  const isStarting = phase === 'starting';

  return (
    <li className="task-item">
      <div className="task-body">
        <p className="task-text">{task.text}</p>
        <time className="task-meta" dateTime={task.createdAt}>
          {texts.taskCreated(task.createdAt)}
        </time>
        {task.startedAt && (
          <time className="task-meta" dateTime={task.startedAt} tabIndex={-1} ref={startedRef}>
            {texts.taskStarted(task.startedAt)}
          </time>
        )}
      </div>

      {!task.startedAt && (
        <button
          type="button"
          className="secondary-button task-action"
          aria-label={
            isStarting ? texts.startingTaskLabel(task.text) : texts.startTaskLabel(task.text)
          }
          aria-disabled={isStarting ? 'true' : undefined}
          onClick={() => void start()}
        >
          {isStarting ? texts.startingTask : texts.startTask}
        </button>
      )}

      {phase === 'failed' && (
        <p role="alert" className="task-alert">
          {texts.startTaskFailed}
        </p>
      )}
    </li>
  );
}
