import { useEffect, useRef, useState } from 'react';
import { listTasks } from './api/listTasks';
import type { Task } from './api/task';
import { NewTaskForm } from './NewTaskForm';
import { TaskItem } from './TaskItem';
import { texts } from './i18n/es';

type Props = {
  draft: string;
  onDraftChange: (draft: string) => void;
  onSessionLost: () => void;
};

type LoadState = 'loading' | 'loaded' | 'failed' | 'retrying';

/** Las tareas agregadas mientras cargaba van primero; las de la respuesta, sin repetir ninguna. */
function mergeLoaded(current: Task[], loaded: Task[]): Task[] {
  const added = current.filter((task) => !loaded.some((other) => other.id === task.id));

  return [...added, ...loaded];
}

export function TaskPanel({ draft, onDraftChange, onSessionLost }: Props) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [attempt, setAttempt] = useState(0);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const retrying = useRef(false);
  const sessionLost = useRef(onSessionLost);

  useEffect(() => {
    sessionLost.current = onSessionLost;
  }, [onSessionLost]);

  useEffect(() => {
    let active = true;

    async function load() {
      const result = await listTasks();

      if (!active) {
        return;
      }

      const fromRetry = retrying.current;
      retrying.current = false;

      if (result.kind === 'ok') {
        setTasks((current) => mergeLoaded(current, result.tasks));
        setLoadState('loaded');
        if (fromRetry) {
          headingRef.current?.focus();
        }
      } else if (result.kind === 'unauthorized') {
        sessionLost.current();
      } else {
        setLoadState('failed');
      }
    }

    void load();

    return () => {
      active = false;
    };
  }, [attempt]);

  function retry() {
    if (retrying.current) {
      return;
    }

    retrying.current = true;
    setLoadState('retrying');
    setAttempt((value) => value + 1);
  }

  function showAdded(task: Task) {
    setTasks((current) =>
      current.some((other) => other.id === task.id) ? current : [task, ...current],
    );
  }

  function showStarted(started: Task) {
    setTasks((current) => current.map((task) => (task.id === started.id ? started : task)));
  }

  return (
    <section className="tasks">
      <NewTaskForm
        draft={draft}
        onDraftChange={onDraftChange}
        onAdded={showAdded}
        onSessionLost={onSessionLost}
      />

      <h2 className="section-title" id="tasks-heading" tabIndex={-1} ref={headingRef}>
        {texts.tasksHeading}
      </h2>

      {(loadState === 'failed' || loadState === 'retrying') && (
        <div className="notice">
          {loadState === 'failed' && (
            <p role="alert" className="notice-text">
              {texts.loadTasksFailed}
            </p>
          )}
          <button type="button" className="secondary-button" onClick={retry}>
            {texts.retry}
          </button>
        </div>
      )}

      {loadState === 'loaded' && tasks.length === 0 && (
        <p className="empty-text">{texts.noTasks}</p>
      )}

      {tasks.length > 0 && (
        <ul className="task-list" role="list" aria-labelledby="tasks-heading">
          {tasks.map((task) => (
            <TaskItem
              key={task.id}
              task={task}
              onStarted={showStarted}
              onSessionLost={onSessionLost}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
