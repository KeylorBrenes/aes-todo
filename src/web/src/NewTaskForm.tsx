import { useRef, useState, type FormEvent } from 'react';
import { addTask } from './api/addTask';
import type { Task } from './api/task';
import { texts } from './i18n/es';
import { checkTaskText, type TaskTextError } from './taskRules';

type Props = {
  draft: string;
  onDraftChange: (draft: string) => void;
  onAdded: (task: Task) => void;
  onSessionLost: () => void;
};

const errorText: Record<TaskTextError, string> = {
  required: texts.taskRequired,
  length: texts.taskTooLong,
};

export function NewTaskForm({ draft, onDraftChange, onAdded, onSessionLost }: Props) {
  const [error, setError] = useState<TaskTextError | null>(null);
  const [failed, setFailed] = useState(false);
  const [announced, setAnnounced] = useState(false);
  const [sending, setSending] = useState(false);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const submitting = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submitting.current) {
      return;
    }

    setError(null);
    setFailed(false);
    setAnnounced(false);

    const invalid = checkTaskText(draft);
    if (invalid !== null) {
      setError(invalid);
      fieldRef.current?.focus();
      return;
    }

    submitting.current = true;
    setSending(true);
    const result = await addTask(draft);
    submitting.current = false;
    setSending(false);

    if (result.kind === 'added') {
      onAdded(result.task);
      onDraftChange('');
      setAnnounced(true);
      fieldRef.current?.focus();
    } else if (result.kind === 'unauthorized') {
      onSessionLost();
    } else {
      setFailed(true);
    }
  }

  return (
    <form className="card form" noValidate onSubmit={(event) => void submit(event)}>
      <div className="field">
        <label htmlFor="new-task">{texts.newTaskLabel}</label>
        <textarea
          id="new-task"
          ref={fieldRef}
          rows={3}
          value={draft}
          readOnly={sending}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? 'new-task-error' : undefined}
          onChange={(event) => onDraftChange(event.target.value)}
        />
        {error && (
          <p id="new-task-error" className="field-error">
            {errorText[error]}
          </p>
        )}
      </div>

      <button type="submit" className="action-button">
        {texts.addTaskButton}
      </button>

      {failed && (
        <p role="alert" className="notice-text">
          {texts.addTaskFailed}
        </p>
      )}

      <p aria-live="polite" className="visually-hidden">
        {announced ? texts.taskAdded : ''}
      </p>
    </form>
  );
}
