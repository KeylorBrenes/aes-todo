import { useEffect, useRef } from 'react';

type Props = {
  titleId: string;
  title: string;
  text: string;
  cancelText: string;
  confirmText: string;
  busyText: string;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

/**
 * El diálogo modal de confirmación. Se abre al montarse, con el foco en el botón de cancelar;
 * Escape equivale a cancelar. Con `busy`, el botón de confirmar muestra `busyText`, los dos botones
 * llevan `aria-disabled` y ni ellos ni Escape llaman a nada. No pide nada ni conoce lo que se
 * confirma.
 */
export function ConfirmDialog({
  titleId,
  title,
  text,
  cancelText,
  confirmText,
  busyText,
  busy,
  onConfirm,
  onCancel,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    dialogRef.current?.showModal();
    cancelRef.current?.focus();
  }, []);

  function ifNotBusy(action: () => void) {
    return () => {
      if (!busy) {
        action();
      }
    };
  }

  return (
    <dialog
      ref={dialogRef}
      className="confirm-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) {
          onCancel();
        }
      }}
    >
      <h2 id={titleId} className="confirm-dialog-title">
        {title}
      </h2>
      <p className="confirm-dialog-text">{text}</p>
      <div className="confirm-dialog-actions">
        <button
          type="button"
          className="secondary-button"
          ref={cancelRef}
          aria-disabled={busy ? 'true' : undefined}
          onClick={ifNotBusy(onCancel)}
        >
          {cancelText}
        </button>
        <button
          type="button"
          className="action-button"
          aria-disabled={busy ? 'true' : undefined}
          onClick={ifNotBusy(onConfirm)}
        >
          {busy ? busyText : confirmText}
        </button>
      </div>
    </dialog>
  );
}
