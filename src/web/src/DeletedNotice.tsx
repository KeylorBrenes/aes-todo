import { useEffect, useRef, useState } from 'react';
import { restoreTask } from './api/restoreTask';
import type { Task } from './api/task';
import { texts } from './i18n/es';

type Props = {
  task: Task;
  onRestored: (task: Task) => void;
  onExpired: () => void;
  onSessionLost: () => void;
};

type Phase = 'idle' | 'restoring';

/** Cuánto dura a la vista el aviso, y otra vez tras un intento fallido de deshacer. */
const NOTICE_DURATION = 8000;

/**
 * El aviso de una tarea eliminada: «Deshacer» la recupera y, si nadie lo pulsa en 8 s, vence. El
 * tiempo no corre mientras se intenta recuperar; tras un fallo vuelve a contar desde cero. Si el
 * aviso se desmonta mientras intenta, la tarea recuperada y la sesión perdida son del panel y le
 * llegan igual; un fallo no toca nada.
 */
export function DeletedNotice({ task, onRestored, onExpired, onSessionLost }: Props) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [failed, setFailed] = useState(false);
  const [round, setRound] = useState(0);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const restoring = useRef(false);
  const active = useRef(true);
  const expired = useRef(onExpired);

  useEffect(() => {
    expired.current = onExpired;
  }, [onExpired]);

  useEffect(() => {
    active.current = true;
    buttonRef.current?.focus();

    return () => {
      active.current = false;
    };
  }, []);

  useEffect(() => {
    if (phase !== 'idle') {
      return undefined;
    }

    const timer = setTimeout(() => expired.current(), NOTICE_DURATION);

    return () => clearTimeout(timer);
  }, [phase, round]);

  async function undo() {
    if (restoring.current) {
      return;
    }

    restoring.current = true;
    setFailed(false);
    setPhase('restoring');

    const result = await restoreTask(task.id);
    restoring.current = false;

    if (result.kind === 'restored') {
      onRestored(result.task);
      return;
    }

    if (!active.current) {
      if (result.kind === 'unauthorized') {
        onSessionLost();
      }
      return;
    }

    setPhase('idle');

    if (result.kind === 'unauthorized') {
      onSessionLost();
    } else {
      setFailed(true);
      setRound((value) => value + 1);
      buttonRef.current?.focus();
    }
  }

  const isRestoring = phase === 'restoring';

  return (
    <div className="deleted-notice">
      <p className="deleted-notice-text">{texts.taskDeleted}</p>
      <button
        type="button"
        className="secondary-button"
        id="deleted-notice-undo"
        ref={buttonRef}
        aria-label={
          isRestoring ? texts.undoingDeleteLabel(task.text) : texts.undoDeleteLabel(task.text)
        }
        aria-disabled={isRestoring ? 'true' : undefined}
        onClick={() => void undo()}
      >
        {isRestoring ? texts.undoingDelete : texts.undoDelete}
      </button>
      {failed && (
        <p role="alert" className="task-alert">
          {texts.undoDeleteFailed}
        </p>
      )}
    </div>
  );
}
