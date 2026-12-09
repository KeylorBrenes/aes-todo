import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';
import { startTask } from './api/startTask';
import type { Task } from './api/task';
import { updateTask } from './api/updateTask';
import { texts } from './i18n/es';
import { checkTaskText, normalizeTaskText, type TaskTextError } from './taskRules';

type Props = {
  task: Task;
  edit: string | undefined;
  onEditChange: (text: string | null) => void;
  onSaveStart: () => void;
  onSaved: (task: Task) => void;
  onStarted: (task: Task) => void;
  onSessionLost: () => void;
};

type Phase = 'idle' | 'starting' | 'failed';

const errorText: Record<TaskTextError, string> = {
  required: texts.taskRequired,
  length: texts.taskTooLong,
};

/**
 * Una tarjeta de tarea: su texto, sus fechas, la acción de iniciarla y la edición del texto, cada
 * una con su propio estado. Lo escrito en edición vive fuera (`edit`): está en edición si y solo
 * si `edit` no es `undefined`.
 */
export function TaskItem({
  task,
  edit,
  onEditChange,
  onSaveStart,
  onSaved,
  onStarted,
  onSessionLost,
}: Props) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<TaskTextError | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [sending, setSending] = useState(false);
  const startedRef = useRef<HTMLTimeElement>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const starting = useRef(false);
  const submitting = useRef(false);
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

  function openEdit() {
    flushSync(() => onEditChange(task.text));
    fieldRef.current?.focus();
  }

  function closeEdit() {
    setError(null);
    setSaveFailed(false);
    flushSync(() => onEditChange(null));
    editButtonRef.current?.focus();
  }

  function cancelEdit() {
    if (!submitting.current) {
      closeEdit();
    }
  }

  function cancelWithEscape(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      cancelEdit();
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submitting.current || edit === undefined) {
      return;
    }

    setError(null);
    setSaveFailed(false);

    const invalid = checkTaskText(edit);
    if (invalid !== null) {
      setError(invalid);
      fieldRef.current?.focus();
      return;
    }

    if (normalizeTaskText(edit) === task.text) {
      closeEdit();
      return;
    }

    submitting.current = true;
    onSaveStart();
    setSending(true);
    const result = await updateTask(task.id, edit);
    submitting.current = false;

    if (!active.current) {
      return;
    }

    setSending(false);

    if (result.kind === 'saved') {
      flushSync(() => {
        onSaved(result.task);
        onEditChange(null);
      });
      editButtonRef.current?.focus();
    } else if (result.kind === 'unauthorized') {
      onSessionLost();
    } else {
      setSaveFailed(true);
    }
  }

  const isStarting = phase === 'starting';
  const editing = edit !== undefined;

  return (
    <li className="task-item">
      <div className="task-body">
        {editing ? (
          <form className="field task-edit" noValidate onSubmit={(event) => void save(event)}>
            <label htmlFor={`task-edit-${task.id}`} className="visually-hidden">
              {texts.editTaskLabel}
            </label>
            <textarea
              id={`task-edit-${task.id}`}
              ref={fieldRef}
              rows={3}
              value={edit}
              readOnly={sending}
              aria-invalid={error ? 'true' : undefined}
              aria-describedby={error ? `task-edit-${task.id}-error` : undefined}
              onChange={(event) => onEditChange(event.target.value)}
              onKeyDown={cancelWithEscape}
            />
            {error && (
              <p id={`task-edit-${task.id}-error`} className="field-error">
                {errorText[error]}
              </p>
            )}
            <div className="task-edit-actions">
              <button type="submit" className="action-button">
                {texts.saveTask}
              </button>
              <button type="button" className="secondary-button" onClick={cancelEdit}>
                {texts.cancelEdit}
              </button>
            </div>
          </form>
        ) : (
          <p className="task-text">{task.text}</p>
        )}
        <time className="task-meta" dateTime={task.createdAt}>
          {texts.taskCreated(task.createdAt)}
        </time>
        {task.startedAt && (
          <time className="task-meta" dateTime={task.startedAt} tabIndex={-1} ref={startedRef}>
            {texts.taskStarted(task.startedAt)}
          </time>
        )}
      </div>

      {(!editing || !task.startedAt) && (
        <div className="task-actions">
          {!task.startedAt && (
            <button
              type="button"
              className="secondary-button"
              aria-label={
                isStarting ? texts.startingTaskLabel(task.text) : texts.startTaskLabel(task.text)
              }
              aria-disabled={isStarting ? 'true' : undefined}
              onClick={() => void start()}
            >
              {isStarting ? texts.startingTask : texts.startTask}
            </button>
          )}
          {!editing && (
            <button
              type="button"
              className="secondary-button"
              ref={editButtonRef}
              onClick={openEdit}
            >
              {texts.editTask}
            </button>
          )}
        </div>
      )}

      {phase === 'failed' && (
        <p role="alert" className="task-alert">
          {texts.startTaskFailed}
        </p>
      )}

      {saveFailed && (
        <p role="alert" className="task-alert">
          {texts.saveTaskFailed}
        </p>
      )}
    </li>
  );
}
