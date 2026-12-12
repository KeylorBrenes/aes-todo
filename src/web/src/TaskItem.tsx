import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';
import { completeTask } from './api/completeTask';
import { deleteTask } from './api/deleteTask';
import { startTask } from './api/startTask';
import type { Task } from './api/task';
import { unstartTask } from './api/unstartTask';
import { updateTask } from './api/updateTask';
import { ConfirmDialog } from './ConfirmDialog';
import { texts } from './i18n/es';
import { checkTaskText, normalizeTaskText, type TaskTextError } from './taskRules';

type Props = {
  task: Task;
  edit: string | undefined;
  onEditChange: (text: string | null) => void;
  onSaveStart: () => void;
  onSaved: (task: Task) => void;
  onStarted: (task: Task) => void;
  onUnstarted: (task: Task) => void;
  onCompleted: (task: Task) => void;
  onDeleteStart: () => void;
  onDeleted: (task: Task) => void;
  onSessionLost: () => void;
};

type Phase = 'idle' | 'starting' | 'failed';
type CompletePhase = 'idle' | 'completing' | 'failed';
type UndoPhase = 'idle' | 'confirming' | 'undoing';
type DeletePhase = 'idle' | 'confirming' | 'deleting';

const errorText: Record<TaskTextError, string> = {
  required: texts.taskRequired,
  length: texts.taskTooLong,
};

/**
 * Una tarjeta de tarea: su texto, sus fechas, las acciones de iniciarla, completarla y eliminarla y
 * la edición del texto, cada una con su propio estado. Lo escrito en edición vive fuera (`edit`):
 * está en edición si y solo si `edit` no es `undefined`.
 */
export function TaskItem({
  task,
  edit,
  onEditChange,
  onSaveStart,
  onSaved,
  onStarted,
  onUnstarted,
  onCompleted,
  onDeleteStart,
  onDeleted,
  onSessionLost,
}: Props) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [completePhase, setCompletePhase] = useState<CompletePhase>('idle');
  const [undoPhase, setUndoPhase] = useState<UndoPhase>('idle');
  const [undoFailed, setUndoFailed] = useState(false);
  const [deletePhase, setDeletePhase] = useState<DeletePhase>('idle');
  const [deleteFailed, setDeleteFailed] = useState(false);
  const [error, setError] = useState<TaskTextError | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [sending, setSending] = useState(false);
  const startedRef = useRef<HTMLTimeElement>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const startButtonRef = useRef<HTMLButtonElement>(null);
  const undoButtonRef = useRef<HTMLButtonElement>(null);
  const deleteButtonRef = useRef<HTMLButtonElement>(null);
  const starting = useRef(false);
  const completing = useRef(false);
  const undoing = useRef(false);
  const deleting = useRef(false);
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

  function openUndoDialog() {
    if (!undoing.current) {
      setUndoPhase('confirming');
    }
  }

  function cancelUndo() {
    flushSync(() => setUndoPhase('idle'));
    undoButtonRef.current?.focus();
  }

  async function undoStart() {
    if (undoing.current) {
      return;
    }

    undoing.current = true;
    flushSync(() => {
      setUndoFailed(false);
      setUndoPhase('undoing');
    });
    undoButtonRef.current?.focus();

    const result = await unstartTask(task.id);
    undoing.current = false;

    if (!active.current) {
      return;
    }

    if (result.kind === 'unstarted') {
      flushSync(() => {
        onUnstarted(result.task);
        setUndoPhase('idle');
      });
      startButtonRef.current?.focus();
      return;
    }

    setUndoPhase('idle');

    if (result.kind === 'unauthorized') {
      onSessionLost();
    } else {
      setUndoFailed(true);
    }
  }

  function cancelDelete() {
    flushSync(() => setDeletePhase('idle'));
    deleteButtonRef.current?.focus();
  }

  async function confirmDelete() {
    if (deleting.current) {
      return;
    }

    deleting.current = true;
    flushSync(() => {
      setDeleteFailed(false);
      setDeletePhase('deleting');
    });
    onDeleteStart();

    const result = await deleteTask(task.id);
    deleting.current = false;

    if (!active.current) {
      return;
    }

    if (result.kind === 'deleted') {
      flushSync(() => {
        onDeleted(result.task);
        setDeletePhase('idle');
      });
      return;
    }

    flushSync(() => {
      setDeletePhase('idle');
      setDeleteFailed(result.kind === 'failed');
    });

    if (result.kind === 'unauthorized') {
      onSessionLost();
    } else {
      deleteButtonRef.current?.focus();
    }
  }

  async function complete() {
    if (completing.current) {
      return;
    }

    completing.current = true;
    setCompletePhase('completing');

    const result = await completeTask(task.id);

    if (!active.current) {
      return;
    }

    if (result.kind === 'completed') {
      onCompleted(result.task);
      return;
    }

    completing.current = false;

    if (result.kind === 'unauthorized') {
      setCompletePhase('idle');
      onSessionLost();
    } else {
      setCompletePhase('failed');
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
  const isUndoing = undoPhase === 'undoing';
  const isCompleting = completePhase === 'completing';
  const editing = edit !== undefined;
  const done = task.completedAt !== null;
  const canStart = !task.startedAt && !done;
  const canUndoStart = task.startedAt !== null && !done && !editing;
  const canComplete = !done && !editing;
  const canEdit = !editing;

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
          <p className={done ? 'task-text task-text--done' : 'task-text'}>{task.text}</p>
        )}
        <time className="task-meta" dateTime={task.createdAt}>
          {texts.taskCreated(task.createdAt)}
        </time>
        {task.startedAt && (
          <time className="task-meta" dateTime={task.startedAt} tabIndex={-1} ref={startedRef}>
            {texts.taskStarted(task.startedAt)}
          </time>
        )}
        {task.completedAt !== null && (
          <time
            className="task-meta"
            id={`task-${task.id}-completed`}
            dateTime={task.completedAt}
            tabIndex={-1}
          >
            {texts.taskCompleted(task.completedAt)}
          </time>
        )}
        {task.completedAt !== null && task.startedAt && (
          <p className="task-meta">{texts.taskDuration(task.startedAt, task.completedAt)}</p>
        )}
      </div>

      <div className="task-actions">
        {canStart && (
          <button
            type="button"
            className="secondary-button"
            ref={startButtonRef}
            aria-label={
              isStarting ? texts.startingTaskLabel(task.text) : texts.startTaskLabel(task.text)
            }
            aria-disabled={isStarting ? 'true' : undefined}
            onClick={() => void start()}
          >
            {isStarting ? texts.startingTask : texts.startTask}
          </button>
        )}
        {canUndoStart && (
          <button
            type="button"
            className="secondary-button"
            ref={undoButtonRef}
            aria-label={
              isUndoing ? texts.undoingStartLabel(task.text) : texts.undoStartLabel(task.text)
            }
            aria-disabled={isUndoing ? 'true' : undefined}
            onClick={openUndoDialog}
          >
            {isUndoing ? texts.undoingStart : texts.undoStart}
          </button>
        )}
        {canComplete && (
          <button
            type="button"
            className="secondary-button"
            aria-label={
              isCompleting
                ? texts.completingTaskLabel(task.text)
                : texts.completeTaskLabel(task.text)
            }
            aria-disabled={isCompleting ? 'true' : undefined}
            onClick={() => void complete()}
          >
            {isCompleting ? texts.completingTask : texts.completeTask}
          </button>
        )}
        {canEdit && (
          <button type="button" className="secondary-button" ref={editButtonRef} onClick={openEdit}>
            {texts.editTask}
          </button>
        )}
        <button
          type="button"
          className="secondary-button"
          id={`task-${task.id}-delete`}
          ref={deleteButtonRef}
          aria-label={texts.deleteTaskLabel(task.text)}
          onClick={() => setDeletePhase('confirming')}
        >
          {texts.deleteTask}
        </button>
      </div>

      {phase === 'failed' && (
        <p role="alert" className="task-alert">
          {texts.startTaskFailed}
        </p>
      )}

      {undoFailed && (
        <p role="alert" className="task-alert">
          {texts.undoStartFailed}
        </p>
      )}

      {undoPhase === 'confirming' && (
        <ConfirmDialog
          titleId={`task-${task.id}-undo-title`}
          title={texts.undoStartTitle}
          text={texts.undoStartWarning}
          cancelText={texts.undoStartCancel}
          confirmText={texts.undoStartConfirm}
          busyText={texts.undoingStart}
          busy={false}
          onConfirm={() => void undoStart()}
          onCancel={cancelUndo}
        />
      )}

      {deleteFailed && (
        <p role="alert" className="task-alert">
          {texts.deleteTaskFailed}
        </p>
      )}

      {deletePhase !== 'idle' && (
        <ConfirmDialog
          titleId={`task-${task.id}-delete-title`}
          title={texts.deleteTaskTitle}
          text={texts.deleteTaskWarning}
          cancelText={texts.deleteTaskCancel}
          confirmText={texts.deleteTask}
          busyText={texts.deletingTask}
          busy={deletePhase === 'deleting'}
          onConfirm={() => void confirmDelete()}
          onCancel={cancelDelete}
        />
      )}

      {completePhase === 'failed' && (
        <p role="alert" className="task-alert">
          {texts.completeTaskFailed}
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
