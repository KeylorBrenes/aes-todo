import { cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from './ConfirmDialog';
import { stubDialog } from './test/dialog';

let restoreDialog: () => void;

beforeEach(() => {
  restoreDialog = stubDialog();
});

afterEach(() => {
  cleanup();
  restoreDialog();
});

function renderDialog(busy = false) {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  render(
    <ConfirmDialog
      titleId="confirm-title"
      title="¿Deshacer el inicio?"
      text="Se perderá la hora de inicio."
      cancelText="Cancelar"
      confirmText="Deshacer inicio"
      busyText="Deshaciendo…"
      busy={busy}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />,
  );

  return { onConfirm, onCancel };
}

describe('ConfirmDialog', () => {
  it('se abre como diálogo modal con su nombre, su texto y los dos botones en orden', () => {
    const showModal = vi.spyOn(HTMLDialogElement.prototype, 'showModal');
    renderDialog();

    const dialog = screen.getByRole('dialog', { name: '¿Deshacer el inicio?' });
    expect(showModal).toHaveBeenCalledTimes(1);
    expect(dialog).toHaveTextContent('Se perderá la hora de inicio.');
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Cancelar',
      'Deshacer inicio',
    ]);
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveClass('secondary-button');
    expect(screen.getByRole('button', { name: 'Deshacer inicio' })).toHaveClass('action-button');
  });

  it('pone el foco en «Cancelar»', () => {
    renderDialog();

    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus();
  });

  it('«Cancelar» llama a onCancel y no a onConfirm', async () => {
    const { onConfirm, onCancel } = renderDialog();

    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('el evento cancel (Escape) llama a onCancel sin dejar que el navegador cierre el diálogo', () => {
    const { onConfirm, onCancel } = renderDialog();
    const event = createEvent('cancel', screen.getByRole('dialog'), { cancelable: true });

    fireEvent(screen.getByRole('dialog'), event);

    expect(event.defaultPrevented).toBe(true);
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('«Deshacer inicio» llama a onConfirm y no a onCancel', async () => {
    const { onConfirm, onCancel } = renderDialog();

    await userEvent.click(screen.getByRole('button', { name: 'Deshacer inicio' }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  describe('con busy', () => {
    it('el botón de confirmar muestra el texto de espera y los dos botones llevan aria-disabled', () => {
      renderDialog(true);

      expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual([
        'Cancelar',
        'Deshaciendo…',
      ]);
      for (const button of screen.getAllByRole('button')) {
        expect(button).toHaveAttribute('aria-disabled', 'true');
      }
    });

    it('sin busy los botones no llevan aria-disabled', () => {
      renderDialog();

      for (const button of screen.getAllByRole('button')) {
        expect(button).not.toHaveAttribute('aria-disabled');
      }
    });

    it('ni «Cancelar» ni confirmar llaman a nada', async () => {
      const { onConfirm, onCancel } = renderDialog(true);

      await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
      await userEvent.click(screen.getByRole('button', { name: 'Deshaciendo…' }));

      expect(onConfirm).not.toHaveBeenCalled();
      expect(onCancel).not.toHaveBeenCalled();
    });

    it('el evento cancel (Escape) no llama a nada y el navegador no cierra el diálogo', () => {
      const { onConfirm, onCancel } = renderDialog(true);
      const event = createEvent('cancel', screen.getByRole('dialog'), { cancelable: true });

      fireEvent(screen.getByRole('dialog'), event);

      expect(event.defaultPrevented).toBe(true);
      expect(onConfirm).not.toHaveBeenCalled();
      expect(onCancel).not.toHaveBeenCalled();
    });
  });
});
