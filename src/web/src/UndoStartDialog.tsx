import { useEffect, useRef } from 'react';
import { texts } from './i18n/es';

type Props = {
  onConfirm: () => void;
  onCancel: () => void;
};

/**
 * El diálogo modal que confirma deshacer el inicio de una tarea. Se abre al montarse, con el foco
 * en «Cancelar»; Escape equivale a «Cancelar». No pide nada ni conoce la tarea.
 */
export function UndoStartDialog({ onConfirm, onCancel }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    dialogRef.current?.showModal();
    cancelRef.current?.focus();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="confirm-dialog"
      aria-labelledby="undo-start-title"
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
    >
      <h2 id="undo-start-title" className="confirm-dialog-title">
        {texts.undoStartTitle}
      </h2>
      <p className="confirm-dialog-text">{texts.undoStartWarning}</p>
      <div className="confirm-dialog-actions">
        <button type="button" className="secondary-button" ref={cancelRef} onClick={onCancel}>
          {texts.undoStartCancel}
        </button>
        <button type="button" className="action-button" onClick={onConfirm}>
          {texts.undoStartConfirm}
        </button>
      </div>
    </dialog>
  );
}
