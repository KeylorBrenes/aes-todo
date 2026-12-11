import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { listTasks } from './api/listTasks';
import type { Task } from './api/task';
import { DeletedNotice } from './DeletedNotice';
import { NewTaskForm } from './NewTaskForm';
import { TaskItem } from './TaskItem';
import { texts } from './i18n/es';

type Props = {
  draft: string;
  onDraftChange: (draft: string) => void;
  edits: ReadonlyMap<number, string>;
  onEditChange: (id: number, text: string | null) => void;
  onSessionLost: () => void;
};

type LoadState = 'loading' | 'loaded' | 'failed' | 'retrying';

/** La última tarea eliminada y a quién tocaba el foco, para poder recuperarla. */
type Deleted = { task: Task; neighbourId: number | null; key: number };

/** Las tareas agregadas mientras cargaba van primero; las de la respuesta, sin repetir ninguna. */
function mergeLoaded(current: Task[], loaded: Task[]): Task[] {
  const added = current.filter((task) => !loaded.some((other) => other.id === task.id));

  return [...added, ...loaded];
}

/** Inserta `restored` antes de la primera tarea con `id` menor: `tasks` va por `id` descendente. */
function insertById(current: Task[], restored: Task): Task[] {
  const position = current.findIndex((task) => task.id < restored.id);
  const at = position === -1 ? current.length : position;

  return [...current.slice(0, at), restored, ...current.slice(at)];
}

/** La de `completedAt` más reciente primero; con la misma hora, la de `id` mayor. */
function byCompletion(first: Task, second: Task): number {
  const difference = Date.parse(second.completedAt ?? '') - Date.parse(first.completedAt ?? '');

  return difference !== 0 ? difference : second.id - first.id;
}

/** La tarea que sigue a la de `id` en su sección, o la anterior si era la última; `null` si no. */
function neighbourOf(section: Task[], id: number): Task | null {
  const index = section.findIndex((task) => task.id === id);

  return section[index + 1] ?? section[index - 1] ?? null;
}

export function TaskPanel({ draft, onDraftChange, edits, onEditChange, onSessionLost }: Props) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [attempt, setAttempt] = useState(0);
  const [announcement, setAnnouncement] = useState('');
  const [deleted, setDeleted] = useState<Deleted | null>(null);
  const deletionCount = useRef(0);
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

  function replaceTask(replacement: Task) {
    setTasks((current) => current.map((task) => (task.id === replacement.id ? replacement : task)));
  }

  function showCompleted(completed: Task) {
    flushSync(() => replaceTask(completed));
    document.getElementById(`task-${completed.id}-completed`)?.focus();
  }

  function showSaved(task: Task) {
    replaceTask(task);
    setAnnouncement(texts.taskSaved);
  }

  const pending = tasks.filter((task) => task.completedAt === null);
  const completed = tasks.filter((task) => task.completedAt !== null).sort(byCompletion);

  function showDeleted(removed: Task) {
    const section = completed.some((task) => task.id === removed.id) ? completed : pending;
    const neighbour = neighbourOf(section, removed.id);

    deletionCount.current += 1;
    flushSync(() => {
      setTasks((current) => current.filter((task) => task.id !== removed.id));
      onEditChange(removed.id, null);
      setAnnouncement(texts.taskDeleted);
      setDeleted({
        task: removed,
        neighbourId: neighbour?.id ?? null,
        key: deletionCount.current,
      });
    });
  }

  /** Siempre devuelve la tarea; el aviso y el foco solo cambian si `key` es el de la vista. */
  function showRestored(restored: Task, key: number) {
    const inView = deletionCount.current === key;

    flushSync(() => {
      setTasks((current) =>
        current.some((task) => task.id === restored.id) ? current : insertById(current, restored),
      );
      if (inView) {
        setDeleted(null);
      }
    });

    if (inView) {
      document.getElementById(`task-${restored.id}-delete`)?.focus();
    }
  }

  /** Quita el aviso; si el foco estaba en él, lo pasa a la vecina de la tarea o al campo nuevo. */
  function expireNotice(neighbourId: number | null) {
    const focusInside = document.activeElement?.closest('.deleted-notice') != null;

    flushSync(() => setDeleted(null));

    if (focusInside) {
      const neighbourButton =
        neighbourId === null ? null : document.getElementById(`task-${neighbourId}-delete`);
      (neighbourButton ?? document.getElementById('new-task'))?.focus();
    }
  }

  function renderTask(task: Task) {
    return (
      <TaskItem
        key={task.id}
        task={task}
        edit={edits.get(task.id)}
        onEditChange={(text) => onEditChange(task.id, text)}
        onSaveStart={() => setAnnouncement('')}
        onSaved={showSaved}
        onStarted={replaceTask}
        onUnstarted={replaceTask}
        onCompleted={showCompleted}
        onDeleteStart={() => setAnnouncement('')}
        onDeleted={showDeleted}
        onSessionLost={onSessionLost}
      />
    );
  }

  return (
    <section className={deleted === null ? 'tasks' : 'tasks tasks--with-notice'}>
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

      {loadState === 'loaded' && pending.length === 0 && (
        <p className="empty-text">{texts.noTasks}</p>
      )}

      {pending.length > 0 && (
        <ul className="task-list" role="list" aria-labelledby="tasks-heading">
          {pending.map(renderTask)}
        </ul>
      )}

      {completed.length > 0 && (
        <>
          <h2 className="section-title" id="completed-heading">
            {texts.completedHeading}
          </h2>
          <ul className="task-list" role="list" aria-labelledby="completed-heading">
            {completed.map(renderTask)}
          </ul>
        </>
      )}

      {deleted !== null && (
        <DeletedNotice
          key={deleted.key}
          task={deleted.task}
          onRestored={(task) => showRestored(task, deleted.key)}
          onExpired={() => expireNotice(deleted.neighbourId)}
          onSessionLost={onSessionLost}
        />
      )}

      <p aria-live="polite" className="visually-hidden">
        {announcement}
      </p>
    </section>
  );
}
