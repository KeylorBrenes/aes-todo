import { useEffect, useRef } from 'react';

type Props = {
  titleId: string;
  title: string;
  text: string;
  cancelText: string;
  confirmText: string;
  onConfirm: () => void;
  onCancel: () => void;
};

/**
 * El diálogo modal de confirmación. Se abre al montarse, con el foco en el botón de cancelar;
 * Escape equivale a cancelar. No pide nada ni conoce lo que se confirma.
 */
export function ConfirmDialog({
  titleId,
  title,
  text,
  cancelText,
  confirmText,
  onConfirm,
  onCancel,
}: Props) {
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
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
    >
      <h2 id={titleId} className="confirm-dialog-title">
        {title}
      </h2>
      <p className="confirm-dialog-text">{text}</p>
      <div className="confirm-dialog-actions">
        <button type="button" className="secondary-button" ref={cancelRef} onClick={onCancel}>
          {cancelText}
        </button>
        <button type="button" className="action-button" onClick={onConfirm}>
          {confirmText}
        </button>
      </div>
    </dialog>
  );
}
