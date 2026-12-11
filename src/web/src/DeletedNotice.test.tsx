import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { restoreTask, type RestoreTaskResult } from './api/restoreTask';
import { DeletedNotice } from './DeletedNotice';
import { texts } from './i18n/es';
import { apiTask } from './test/responses';

vi.mock('./api/restoreTask', () => ({ restoreTask: vi.fn() }));

const restoreTaskMock = vi.mocked(restoreTask);
const task = apiTask(5, 'comprar pan', undefined, null, null, '2026-12-10T09:30:00.000Z');
const recoveredTask = apiTask(5, 'comprar pan');

function pendingRestore() {
  let finish: (result: RestoreTaskResult) => void = () => undefined;
  restoreTaskMock.mockImplementationOnce(
    () =>
      new Promise<RestoreTaskResult>((resolve) => {
        finish = resolve;
      }),
  );

  return (result: RestoreTaskResult) => act(async () => finish(result));
}

function renderDeletedNotice() {
  const callbacks = { onRestored: vi.fn(), onExpired: vi.fn(), onSessionLost: vi.fn() };
  const view = render(<DeletedNotice task={task} {...callbacks} />);

  return { ...callbacks, ...view };
}

const deleteUndoButton = () =>
  screen.getByRole('button', { name: texts.undoDeleteLabel('comprar pan') });
const click = (element: HTMLElement) =>
  act(async () => {
    fireEvent.click(element);
  });
const advanceClock = (milliseconds: number) => act(() => vi.advanceTimersByTimeAsync(milliseconds));

beforeEach(() => {
  vi.useFakeTimers();
  restoreTaskMock.mockReset();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('DeletedNotice', () => {
  it('al montarse dice «Tarea eliminada.» y enfoca «Deshacer», con su nombre y su id', () => {
    renderDeletedNotice();

    expect(screen.getByText(texts.taskDeleted)).toHaveClass('deleted-notice-text');
    expect(deleteUndoButton()).toHaveFocus();
    expect(deleteUndoButton()).toHaveTextContent(texts.undoDelete);
    expect(deleteUndoButton()).toHaveAttribute('id', 'deleted-notice-undo');
    expect(deleteUndoButton()).toHaveClass('secondary-button');
    expect(deleteUndoButton()).not.toHaveAttribute('aria-disabled');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('a los 7999 ms no vence y a los 8000 ms llama a onExpired una vez', async () => {
    const { onExpired } = renderDeletedNotice();

    await advanceClock(7999);
    expect(onExpired).not.toHaveBeenCalled();
    await advanceClock(1);

    expect(onExpired).toHaveBeenCalledTimes(1);
  });

  it('mientras intenta dice «Deshaciendo…», con aria-disabled, e ignora el segundo clic', async () => {
    pendingRestore();
    renderDeletedNotice();

    await click(deleteUndoButton());
    await click(screen.getByRole('button'));

    const pending = screen.getByRole('button', { name: texts.undoingDeleteLabel('comprar pan') });
    expect(pending).toHaveTextContent(texts.undoingDelete);
    expect(pending).toHaveAttribute('aria-disabled', 'true');
    expect(pending).toHaveFocus();
    expect(restoreTaskMock).toHaveBeenCalledExactlyOnceWith(5);
  });

  it('mientras intenta no vence aunque pasen 8 s', async () => {
    pendingRestore();
    const { onExpired } = renderDeletedNotice();

    await click(deleteUndoButton());
    await advanceClock(8000);
    await advanceClock(8000);

    expect(onExpired).not.toHaveBeenCalled();
  });

  it('si la recupera, llama a onRestored con la tarea de la respuesta', async () => {
    const finish = pendingRestore();
    const { onRestored, onExpired } = renderDeletedNotice();

    await click(deleteUndoButton());
    await finish({ kind: 'restored', task: recoveredTask });

    expect(onRestored).toHaveBeenCalledExactlyOnceWith(recoveredTask);
    expect(onExpired).not.toHaveBeenCalled();
  });

  it('si falla, avisa con una alerta, deja el foco en «Deshacer» y cuenta otros 8000 ms', async () => {
    const finish = pendingRestore();
    const { onExpired, onRestored } = renderDeletedNotice();
    await advanceClock(5000);

    await click(deleteUndoButton());
    await finish({ kind: 'failed' });

    expect(screen.getByRole('alert')).toHaveTextContent(texts.undoDeleteFailed);
    expect(screen.getByRole('alert')).toHaveClass('task-alert');
    expect(deleteUndoButton()).toHaveTextContent(texts.undoDelete);
    expect(deleteUndoButton()).not.toHaveAttribute('aria-disabled');
    expect(deleteUndoButton()).toHaveFocus();
    await advanceClock(7999);
    expect(onExpired).not.toHaveBeenCalled();
    await advanceClock(1);
    expect(onExpired).toHaveBeenCalledTimes(1);
    expect(onRestored).not.toHaveBeenCalled();
  });

  it('un nuevo intento quita la alerta y puede recuperar la tarea', async () => {
    const failing = pendingRestore();
    const { onRestored } = renderDeletedNotice();
    await click(deleteUndoButton());
    await failing({ kind: 'failed' });
    const succeeding = pendingRestore();

    await click(deleteUndoButton());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await succeeding({ kind: 'restored', task: recoveredTask });

    expect(onRestored).toHaveBeenCalledExactlyOnceWith(recoveredTask);
  });

  it('un 401 avisa de la sesión perdida', async () => {
    const finish = pendingRestore();
    const { onSessionLost, onRestored } = renderDeletedNotice();

    await click(deleteUndoButton());
    await finish({ kind: 'unauthorized' });

    expect(onSessionLost).toHaveBeenCalledTimes(1);
    expect(onRestored).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('desmontado, el temporizador no llama a nada', async () => {
    const { onExpired, unmount } = renderDeletedNotice();

    unmount();
    await advanceClock(10_000);

    expect(onExpired).not.toHaveBeenCalled();
  });

  it('desmontado mientras intenta, si la recupera llama a onRestored con la tarea de la respuesta', async () => {
    const finish = pendingRestore();
    const { onRestored, onSessionLost, unmount } = renderDeletedNotice();
    await click(deleteUndoButton());

    unmount();
    await finish({ kind: 'restored', task: recoveredTask });

    expect(onRestored).toHaveBeenCalledExactlyOnceWith(recoveredTask);
    expect(onSessionLost).not.toHaveBeenCalled();
  });

  it('desmontado mientras intenta, un 401 llama a onSessionLost', async () => {
    const finish = pendingRestore();
    const { onRestored, onSessionLost, unmount } = renderDeletedNotice();
    await click(deleteUndoButton());

    unmount();
    await finish({ kind: 'unauthorized' });

    expect(onSessionLost).toHaveBeenCalledTimes(1);
    expect(onRestored).not.toHaveBeenCalled();
  });

  it('desmontado mientras intenta, un fallo no llama a nada ni lanza', async () => {
    const finish = pendingRestore();
    const { onRestored, onSessionLost, onExpired, unmount } = renderDeletedNotice();
    await click(deleteUndoButton());

    unmount();
    await finish({ kind: 'failed' });
    await advanceClock(10_000);

    expect(onRestored).not.toHaveBeenCalled();
    expect(onSessionLost).not.toHaveBeenCalled();
    expect(onExpired).not.toHaveBeenCalled();
  });
});
