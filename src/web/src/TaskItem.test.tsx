import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { completeTask, type CompleteTaskResult } from './api/completeTask';
import { deleteTask, type DeleteTaskResult } from './api/deleteTask';
import { startTask, type StartTaskResult } from './api/startTask';
import type { Task } from './api/task';
import { unstartTask, type UnstartTaskResult } from './api/unstartTask';
import { updateTask, type UpdateTaskResult } from './api/updateTask';
import { TaskItem } from './TaskItem';
import { texts } from './i18n/es';
import { stubDialog } from './test/dialog';
import { apiTask, COMPLETE_DATE, START_DATE } from './test/responses';

vi.mock('./api/completeTask', () => ({ completeTask: vi.fn() }));
vi.mock('./api/deleteTask', () => ({ deleteTask: vi.fn() }));
vi.mock('./api/startTask', () => ({ startTask: vi.fn() }));
vi.mock('./api/unstartTask', () => ({ unstartTask: vi.fn() }));
vi.mock('./api/updateTask', () => ({ updateTask: vi.fn() }));

const completeTaskMock = vi.mocked(completeTask);
const deleteTaskMock = vi.mocked(deleteTask);
const startTaskMock = vi.mocked(startTask);
const unstartTaskMock = vi.mocked(unstartTask);
const updateTaskMock = vi.mocked(updateTask);

let restoreDialog: () => void;

beforeEach(() => {
  restoreDialog = stubDialog();
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  restoreDialog();
});

/** Una petición de inicio que el test termina cuando quiere. */
function pendingStart() {
  let finish: (result: StartTaskResult) => void = () => undefined;
  startTaskMock.mockReturnValueOnce(
    new Promise<StartTaskResult>((resolve) => {
      finish = resolve;
    }),
  );

  return (result: StartTaskResult) => finish(result);
}

/** Una petición de completar que el test termina cuando quiere. */
function pendingComplete() {
  let finish: (result: CompleteTaskResult) => void = () => undefined;
  completeTaskMock.mockReturnValueOnce(
    new Promise<CompleteTaskResult>((resolve) => {
      finish = resolve;
    }),
  );

  return (result: CompleteTaskResult) => finish(result);
}

const completedResult = (
  id: number,
  text: string,
  startedAt: string | null = null,
): CompleteTaskResult => ({
  kind: 'completed',
  task: apiTask(id, text, undefined, startedAt, COMPLETE_DATE),
});

const startedResult = (id: number, text: string): StartTaskResult => ({
  kind: 'started',
  task: apiTask(id, text, undefined, START_DATE),
});

type HostProps = {
  initial: Task;
  initialEdit?: string;
  onSessionLost: () => void;
  onSaveStart?: () => void;
  onSaved?: (task: Task) => void;
  onCompleted?: (task: Task) => void;
  onDeleteStart?: () => void;
  onDeleted?: (task: Task) => void;
};

function Host({
  initial,
  initialEdit,
  onSessionLost,
  onSaveStart,
  onSaved,
  onCompleted,
  onDeleteStart,
  onDeleted,
}: HostProps) {
  const [task, setTask] = useState(initial);
  const [edit, setEdit] = useState<string | undefined>(initialEdit);

  return (
    <ul>
      <TaskItem
        task={task}
        edit={edit}
        onEditChange={(text) => setEdit(text ?? undefined)}
        onSaveStart={onSaveStart ?? (() => undefined)}
        onSaved={(saved) => {
          onSaved?.(saved);
          setTask(saved);
        }}
        onStarted={setTask}
        onUnstarted={setTask}
        onCompleted={(completed) => {
          onCompleted?.(completed);
          setTask(completed);
        }}
        onDeleteStart={onDeleteStart ?? (() => undefined)}
        onDeleted={onDeleted ?? (() => undefined)}
        onSessionLost={onSessionLost}
      />
    </ul>
  );
}

function renderItem(initial: Task = apiTask(1, 'comprar pan'), initialEdit?: string) {
  const onSessionLost = vi.fn();
  const onSaveStart = vi.fn();
  const onSaved = vi.fn();
  const onCompleted = vi.fn();
  const onDeleteStart = vi.fn();
  const onDeleted = vi.fn();
  const view = render(
    <Host
      initial={initial}
      initialEdit={initialEdit}
      onSessionLost={onSessionLost}
      onSaveStart={onSaveStart}
      onSaved={onSaved}
      onCompleted={onCompleted}
      onDeleteStart={onDeleteStart}
      onDeleted={onDeleted}
    />,
  );

  return {
    onSessionLost,
    onSaveStart,
    onSaved,
    onCompleted,
    onDeleteStart,
    onDeleted,
    ...view,
  };
}

const button = (text = 'comprar pan') => screen.getByRole('button', { name: `Iniciar: ${text}` });
const startedLine = () => screen.queryByText(/^Iniciada el/);

describe('TaskItem', () => {
  it('sin iniciar muestra «Iniciar» con el texto de la tarea en su nombre, sin línea de inicio ni aviso', () => {
    renderItem();

    expect(button()).toHaveTextContent(texts.startTask);
    expect(button()).toHaveAttribute('type', 'button');
    expect(button()).toHaveClass('secondary-button');
    expect(button()).not.toHaveAttribute('aria-disabled');
    expect(startedLine()).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('pulsar pide iniciar la tarea por su id', async () => {
    startTaskMock.mockResolvedValueOnce(startedResult(1, 'comprar pan'));
    const user = userEvent.setup();
    renderItem(apiTask(5, 'comprar pan'));

    await user.click(button());

    expect(startTaskMock).toHaveBeenCalledExactlyOnceWith(5);
  });

  it('mientras intenta dice «Iniciando…», con aria-disabled, sin aviso y con el foco en el botón', async () => {
    pendingStart();
    const user = userEvent.setup();
    renderItem();

    await user.click(button());

    const pending = screen.getByRole('button', { name: 'Iniciando…: comprar pan' });
    expect(pending).toHaveTextContent(texts.startingTask);
    expect(pending).toHaveAttribute('aria-disabled', 'true');
    expect(pending).not.toBeDisabled();
    expect(pending).toHaveFocus();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(startedLine()).not.toBeInTheDocument();
  });

  it('otra pulsación mientras intenta no pide nada más', async () => {
    pendingStart();
    const user = userEvent.setup();
    renderItem();

    await user.click(button());
    await user.click(screen.getByRole('button', { name: /^Iniciando/ }));
    await user.keyboard('{Enter}');

    expect(startTaskMock).toHaveBeenCalledTimes(1);
  });

  it('al iniciar quita el botón, muestra la hora de inicio y le pasa el foco', async () => {
    startTaskMock.mockResolvedValueOnce(startedResult(1, 'comprar pan'));
    const user = userEvent.setup();
    renderItem();

    await user.click(button());

    const line = await screen.findByText(texts.taskStarted(START_DATE));
    expect(line.tagName).toBe('TIME');
    expect(line).toHaveAttribute('datetime', START_DATE);
    expect(line).toHaveAttribute('tabindex', '-1');
    expect(line).toHaveClass('task-meta');
    expect(line).toHaveFocus();
    expect(screen.queryByRole('button', { name: /^Iniciar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(line.textContent).toMatch(/^Iniciada el \d{1,2} [a-z]{3,4} \d{4}, \d{2}:\d{2}$/);
  });

  it('la línea de inicio va después de la de creación', async () => {
    startTaskMock.mockResolvedValueOnce(startedResult(1, 'comprar pan'));
    const user = userEvent.setup();
    renderItem();

    await user.click(button());

    const created = screen.getByText(/^Creada el/);
    expect(
      created.compareDocumentPosition(await screen.findByText(/^Iniciada el/)) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('una tarea que ya llega iniciada muestra su hora, sin botón y sin mover el foco', () => {
    renderItem(apiTask(1, 'comprar pan', undefined, START_DATE));

    expect(startedLine()).toHaveTextContent(texts.taskStarted(START_DATE));
    expect(screen.queryByRole('button', { name: /^Iniciar/ })).not.toBeInTheDocument();
    expect(startedLine()).not.toHaveFocus();
  });

  it('tras un fallo muestra el aviso, el botón vuelve a «Iniciar» y el foco sigue en él', async () => {
    startTaskMock.mockResolvedValueOnce({ kind: 'failed' });
    const user = userEvent.setup();
    renderItem();

    await user.click(button());

    expect(await screen.findByRole('alert')).toHaveTextContent(texts.startTaskFailed);
    expect(screen.getByRole('alert')).toHaveClass('task-alert');
    expect(button()).toHaveTextContent(texts.startTask);
    expect(button()).not.toHaveAttribute('aria-disabled');
    expect(button()).toHaveFocus();
    expect(startedLine()).not.toBeInTheDocument();
  });

  it('el aviso está dentro de la tarea', async () => {
    startTaskMock.mockResolvedValueOnce({ kind: 'failed' });
    const user = userEvent.setup();
    renderItem();

    await user.click(button());

    expect((await screen.findByRole('alert')).closest('li')).toBe(screen.getByRole('listitem'));
  });

  it('al pulsar de nuevo tras el fallo quita el aviso y vuelve a intentar', async () => {
    startTaskMock.mockResolvedValueOnce({ kind: 'failed' });
    const finish = pendingStart();
    const user = userEvent.setup();
    renderItem();
    await user.click(button());
    await screen.findByRole('alert');

    await user.click(button());

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Iniciando…: comprar pan' })).toHaveFocus();
    expect(startTaskMock).toHaveBeenCalledTimes(2);
    finish(startedResult(1, 'comprar pan'));
    expect(await screen.findByText(texts.taskStarted(START_DATE))).toHaveFocus();
  });

  it('un 401 avisa de la sesión perdida, sin aviso de fallo ni línea de inicio', async () => {
    startTaskMock.mockResolvedValueOnce({ kind: 'unauthorized' });
    const user = userEvent.setup();
    const { onSessionLost } = renderItem();

    await user.click(button());

    await waitFor(() => expect(onSessionLost).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(startedLine()).not.toBeInTheDocument();
  });

  it('si la tarea desaparece mientras intenta, el resultado no cambia nada', async () => {
    const finish = pendingStart();
    const onStarted = vi.fn();
    const onSessionLost = vi.fn();
    const user = userEvent.setup();
    const { unmount } = render(
      <ul>
        <TaskItem
          task={apiTask(1, 'comprar pan')}
          edit={undefined}
          onEditChange={vi.fn()}
          onSaveStart={vi.fn()}
          onSaved={vi.fn()}
          onStarted={onStarted}
          onUnstarted={vi.fn()}
          onCompleted={vi.fn()}
          onDeleteStart={vi.fn()}
          onDeleted={vi.fn()}
          onSessionLost={onSessionLost}
        />
      </ul>,
    );
    await user.click(button());

    unmount();
    finish(startedResult(1, 'comprar pan'));
    await Promise.resolve();

    expect(onStarted).not.toHaveBeenCalled();
    expect(onSessionLost).not.toHaveBeenCalled();
  });

  it('varias tareas se inician a la vez, cada una con su estado y el foco en la última que termina', async () => {
    const finishFirst = pendingStart();
    const finishSecond = pendingStart();
    const user = userEvent.setup();
    const onSessionLost = vi.fn();
    render(
      <>
        <Host initial={apiTask(1, 'una')} onSessionLost={onSessionLost} />
        <Host initial={apiTask(2, 'otra')} onSessionLost={onSessionLost} />
      </>,
    );

    await user.click(button('una'));
    await user.click(button('otra'));
    finishSecond({ kind: 'failed' });
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    finishFirst(startedResult(1, 'una'));

    const line = await screen.findByText(texts.taskStarted(START_DATE));
    expect(line).toHaveFocus();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(button('otra')).toBeInTheDocument();
    expect(startTaskMock).toHaveBeenCalledTimes(2);
  });
});

const completeButton = (text = 'comprar pan') =>
  screen.getByRole('button', { name: `Completar: ${text}` });
const completedLine = () => screen.queryByText(/^Completada el/);
const durationLine = () => screen.queryByText(/^Duró/);

describe('TaskItem: completar', () => {
  it('pendiente muestra «Completar» con el texto en su nombre, entre «Iniciar» y «Editar», sin fin ni aviso', () => {
    renderItem();

    expect(completeButton()).toHaveTextContent(texts.completeTask);
    expect(completeButton()).toHaveAttribute('type', 'button');
    expect(completeButton()).toHaveClass('secondary-button');
    expect(completeButton()).not.toHaveAttribute('aria-disabled');
    expect(screen.getAllByRole('button').map((item) => item.textContent)).toEqual([
      texts.startTask,
      texts.completeTask,
      texts.editTask,
      texts.deleteTask,
    ]);
    expect(completedLine()).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('comprar pan')).not.toHaveClass('task-text--done');
  });

  it('una tarea iniciada también se completa', () => {
    renderItem(apiTask(1, 'comprar pan', undefined, START_DATE));

    expect(completeButton()).toBeInTheDocument();
  });

  it('pulsar pide completar la tarea por su id', async () => {
    completeTaskMock.mockResolvedValueOnce(completedResult(5, 'comprar pan'));
    const user = userEvent.setup();
    renderItem(apiTask(5, 'comprar pan'));

    await user.click(completeButton());

    expect(completeTaskMock).toHaveBeenCalledExactlyOnceWith(5);
  });

  it('mientras intenta dice «Completando…», con aria-disabled, sin aviso y con el foco en el botón', async () => {
    pendingComplete();
    const user = userEvent.setup();
    renderItem();

    await user.click(completeButton());

    const pending = screen.getByRole('button', { name: 'Completando…: comprar pan' });
    expect(pending).toHaveTextContent(texts.completingTask);
    expect(pending).toHaveAttribute('aria-disabled', 'true');
    expect(pending).not.toBeDisabled();
    expect(pending).toHaveFocus();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(completedLine()).not.toBeInTheDocument();
  });

  it('otra pulsación mientras intenta no pide nada más', async () => {
    pendingComplete();
    const user = userEvent.setup();
    renderItem();

    await user.click(completeButton());
    await user.click(screen.getByRole('button', { name: /^Completando/ }));
    await user.keyboard('{Enter}');

    expect(completeTaskMock).toHaveBeenCalledTimes(1);
  });

  it('al completar avisa con la tarea completada y la tarjeta muestra su fin, tachada y sin botones de acción', async () => {
    completeTaskMock.mockResolvedValueOnce(completedResult(1, 'comprar pan'));
    const user = userEvent.setup();
    const { onCompleted } = renderItem();

    await user.click(completeButton());

    const line = await screen.findByText(texts.taskCompleted(COMPLETE_DATE));
    expect(onCompleted).toHaveBeenCalledExactlyOnceWith(
      apiTask(1, 'comprar pan', undefined, null, COMPLETE_DATE),
    );
    expect(line.tagName).toBe('TIME');
    expect(line).toHaveAttribute('datetime', COMPLETE_DATE);
    expect(line).toHaveAttribute('tabindex', '-1');
    expect(line).toHaveAttribute('id', 'task-1-completed');
    expect(line).toHaveClass('task-meta');
    expect(line.textContent).toMatch(/^Completada el \d{1,2} [a-z]{3,4} \d{4}, \d{2}:\d{2}$/);
    expect(screen.getByText('comprar pan')).toHaveClass('task-text', 'task-text--done');
    expect(screen.queryByRole('button', { name: /^Completar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Iniciar/ })).not.toBeInTheDocument();
    expect(durationLine()).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('una completada que se había iniciado muestra «Duró …» después de su fin', async () => {
    completeTaskMock.mockResolvedValueOnce(completedResult(1, 'comprar pan', START_DATE));
    const user = userEvent.setup();
    renderItem(apiTask(1, 'comprar pan', undefined, START_DATE));

    await user.click(completeButton());

    const line = await screen.findByText(texts.taskCompleted(COMPLETE_DATE));
    const duration = screen.getByText(texts.taskDuration(START_DATE, COMPLETE_DATE));
    expect(duration).toHaveTextContent('Duró 1 h 17 min 52 s');
    expect(duration).toHaveClass('task-meta');
    expect(line.compareDocumentPosition(duration) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('una completada que llega sin inicio no muestra «Duró» ni «Iniciar», pero sí «Editar»', () => {
    renderItem(apiTask(1, 'comprar pan', undefined, null, COMPLETE_DATE));

    expect(completedLine()).toHaveTextContent(texts.taskCompleted(COMPLETE_DATE));
    expect(durationLine()).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Iniciar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Completar/ })).not.toBeInTheDocument();
    expect(editButton()).toBeInTheDocument();
    expect(completedLine()).not.toHaveFocus();
  });

  it('una completada que llega iniciada muestra «Iniciada el …», su fin y su duración', () => {
    renderItem(apiTask(1, 'comprar pan', undefined, START_DATE, COMPLETE_DATE));

    expect(startedLine()).toBeInTheDocument();
    expect(completedLine()).toBeInTheDocument();
    expect(durationLine()).toHaveTextContent('Duró 1 h 17 min 52 s');
  });

  it('tras un fallo muestra el aviso, el botón vuelve a «Completar» y el foco sigue en él', async () => {
    completeTaskMock.mockResolvedValueOnce({ kind: 'failed' });
    const user = userEvent.setup();
    renderItem();

    await user.click(completeButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(texts.completeTaskFailed);
    expect(screen.getByRole('alert')).toHaveClass('task-alert');
    expect(screen.getByRole('alert').closest('li')).toBe(screen.getByRole('listitem'));
    expect(completeButton()).toHaveTextContent(texts.completeTask);
    expect(completeButton()).not.toHaveAttribute('aria-disabled');
    expect(completeButton()).toHaveFocus();
    expect(completedLine()).not.toBeInTheDocument();
  });

  it('al pulsar de nuevo tras el fallo quita el aviso y vuelve a intentar', async () => {
    completeTaskMock.mockResolvedValueOnce({ kind: 'failed' });
    const finish = pendingComplete();
    const user = userEvent.setup();
    renderItem();
    await user.click(completeButton());
    await screen.findByRole('alert');

    await user.click(completeButton());

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Completando…: comprar pan' })).toHaveFocus();
    expect(completeTaskMock).toHaveBeenCalledTimes(2);
    finish(completedResult(1, 'comprar pan'));
    expect(await screen.findByText(texts.taskCompleted(COMPLETE_DATE))).toBeInTheDocument();
  });

  it('un 401 avisa de la sesión perdida, sin aviso de fallo ni fin', async () => {
    completeTaskMock.mockResolvedValueOnce({ kind: 'unauthorized' });
    const user = userEvent.setup();
    const { onSessionLost, onCompleted } = renderItem();

    await user.click(completeButton());

    await waitFor(() => expect(onSessionLost).toHaveBeenCalledTimes(1));
    expect(onCompleted).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(completedLine()).not.toBeInTheDocument();
  });

  it('si la tarea desaparece mientras intenta, el resultado no cambia nada', async () => {
    const finish = pendingComplete();
    const onCompleted = vi.fn();
    const onSessionLost = vi.fn();
    const user = userEvent.setup();
    const { unmount } = render(
      <ul>
        <TaskItem
          task={apiTask(1, 'comprar pan')}
          edit={undefined}
          onEditChange={vi.fn()}
          onSaveStart={vi.fn()}
          onSaved={vi.fn()}
          onStarted={vi.fn()}
          onUnstarted={vi.fn()}
          onCompleted={onCompleted}
          onDeleteStart={vi.fn()}
          onDeleted={vi.fn()}
          onSessionLost={onSessionLost}
        />
      </ul>,
    );
    await user.click(completeButton());

    unmount();
    finish(completedResult(1, 'comprar pan'));
    await Promise.resolve();

    expect(onCompleted).not.toHaveBeenCalled();
    expect(onSessionLost).not.toHaveBeenCalled();
  });

  it('iniciar y completar a la vez la misma tarea: cada acción con su estado y su aviso', async () => {
    const finishStart = pendingStart();
    completeTaskMock.mockResolvedValueOnce({ kind: 'failed' });
    const user = userEvent.setup();
    renderItem();

    await user.click(button());
    await user.click(completeButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(texts.completeTaskFailed);
    expect(screen.getByRole('button', { name: 'Iniciando…: comprar pan' })).toBeInTheDocument();
    finishStart({ kind: 'failed' });
    await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(2));
    expect(screen.getAllByRole('alert').map((alert) => alert.textContent)).toEqual([
      texts.startTaskFailed,
      texts.completeTaskFailed,
    ]);
  });

  it('en edición «Completar» no se ve, y vuelve al cancelar', async () => {
    const user = userEvent.setup();
    renderItem(apiTask(1, 'comprar pan'), 'comprar pan');

    expect(screen.queryByRole('button', { name: /^Completar/ })).not.toBeInTheDocument();
    await user.click(cancelButton());

    expect(completeButton()).toBeInTheDocument();
  });

  it('una completada también se edita y conserva su fin y su duración', async () => {
    const user = userEvent.setup();
    renderItem(apiTask(1, 'comprar pan', undefined, START_DATE, COMPLETE_DATE));

    await user.click(editButton());

    expect(textField()).toHaveValue('comprar pan');
    expect(completedLine()).toBeInTheDocument();
    expect(durationLine()).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Completar/ })).not.toBeInTheDocument();
  });

  it('una completada iniciada en edición solo muestra «Eliminar» entre las acciones', () => {
    renderItem(apiTask(1, 'comprar pan', undefined, START_DATE, COMPLETE_DATE), 'comprar pan');

    expect(screen.getAllByRole('button').map((item) => item.textContent)).toEqual([
      texts.saveTask,
      texts.cancelEdit,
      texts.deleteTask,
    ]);
  });
});

/** Un guardado que el test termina cuando quiere. */
function pendingSave() {
  let finish: (result: UpdateTaskResult) => void = () => undefined;
  updateTaskMock.mockReturnValueOnce(
    new Promise<UpdateTaskResult>((resolve) => {
      finish = resolve;
    }),
  );

  return (result: UpdateTaskResult) => finish(result);
}

const savedResult = (
  id: number,
  text: string,
  startedAt: string | null = null,
): UpdateTaskResult => ({
  kind: 'saved',
  task: apiTask(id, text, undefined, startedAt),
});

const editButton = () => screen.getByRole('button', { name: texts.editTask });
const textField = () => screen.getByRole('textbox', { name: texts.editTaskLabel });
const saveButton = () => screen.getByRole('button', { name: texts.saveTask });
const cancelButton = () => screen.getByRole('button', { name: texts.cancelEdit });
const queryField = () => screen.queryByRole('textbox');

describe('TaskItem: editar el texto', () => {
  it('en la vista muestra «Editar» junto a «Iniciar», sin campo ni botones de edición', () => {
    renderItem();

    expect(editButton()).toHaveAttribute('type', 'button');
    expect(editButton()).toHaveClass('secondary-button');
    expect(editButton().parentElement).toHaveClass('task-actions');
    expect(button().parentElement).toBe(editButton().parentElement);
    expect(queryField()).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: texts.saveTask })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: texts.cancelEdit })).not.toBeInTheDocument();
    expect(screen.getByText('comprar pan')).toHaveClass('task-text');
  });

  it('«Editar» abre el campo con el texto guardado, lo enfoca y quita «Editar»', async () => {
    const user = userEvent.setup();
    renderItem(apiTask(1, 'uno\ndos'));

    await user.click(editButton());

    expect(textField()).toHaveValue('uno\ndos');
    expect(textField()).toHaveFocus();
    expect(textField()).not.toHaveAttribute('readonly');
    expect(textField()).not.toHaveAttribute('aria-invalid');
    expect(textField()).not.toHaveAttribute('aria-describedby');
    expect(textField().closest('form')).toHaveAttribute('novalidate');
    expect(saveButton()).toHaveAttribute('type', 'submit');
    expect(saveButton()).toHaveClass('action-button');
    expect(cancelButton()).toHaveAttribute('type', 'button');
    expect(cancelButton()).toHaveClass('secondary-button');
    expect(screen.queryByRole('button', { name: texts.editTask })).not.toBeInTheDocument();
    expect(document.querySelector('.task-text')).toBeNull();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText(/^Creada el/)).toBeInTheDocument();
  });

  it('lo que se escribe queda en el campo', async () => {
    const user = userEvent.setup();
    renderItem();
    await user.click(editButton());

    await user.type(textField(), ' y más');

    expect(textField()).toHaveValue('comprar pan y más');
  });

  it('una tarea que llega en edición muestra lo escrito y no mueve el foco', () => {
    renderItem(apiTask(1, 'comprar pan'), 'a medias');

    expect(textField()).toHaveValue('a medias');
    expect(textField()).not.toHaveFocus();
    expect(document.body).toHaveFocus();
  });

  it('«Iniciar» sigue disponible mientras la tarea está en edición y «Editar» no se muestra', () => {
    renderItem(apiTask(1, 'comprar pan'), 'a medias');

    expect(button()).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: texts.editTask })).not.toBeInTheDocument();
  });

  it.each([
    ['vacío', '', texts.taskRequired],
    ['de solo blancos', ' \n\t ', texts.taskRequired],
    ['de más de 500 caracteres', 'a'.repeat(501), texts.taskTooLong],
  ])(
    '«Guardar» con un texto %s explica el error en el campo, sin llamada ni región viva',
    async (_name, text, message) => {
      const user = userEvent.setup();
      const { onSaveStart } = renderItem(apiTask(1, 'comprar pan'), text);

      await user.click(saveButton());

      expect(textField()).toHaveAttribute('aria-invalid', 'true');
      expect(textField()).toHaveAccessibleDescription(message);
      expect(screen.getByText(message)).toHaveClass('field-error');
      expect(textField()).toHaveFocus();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(updateTaskMock).not.toHaveBeenCalled();
      expect(onSaveStart).not.toHaveBeenCalled();
    },
  );

  it('el error de regla se quita al volver a guardar con un texto válido', async () => {
    updateTaskMock.mockResolvedValueOnce(savedResult(1, 'nuevo'));
    const user = userEvent.setup();
    renderItem(apiTask(1, 'comprar pan'), '');
    await user.click(saveButton());
    await user.type(textField(), 'nuevo');

    await user.click(saveButton());

    await screen.findByText('nuevo');
    expect(screen.queryByText(texts.taskRequired)).not.toBeInTheDocument();
  });

  it.each(['comprar pan', '  comprar pan \r\n', '\ncomprar pan\u3000'])(
    '«Guardar» sin cambios (%j) cierra la edición sin llamada y enfoca «Editar»',
    async (text) => {
      const user = userEvent.setup();
      const { onSaveStart, onSaved } = renderItem(apiTask(1, 'comprar pan'), text);

      await user.click(saveButton());

      expect(queryField()).not.toBeInTheDocument();
      expect(editButton()).toHaveFocus();
      expect(screen.getByText('comprar pan')).toHaveClass('task-text');
      expect(updateTaskMock).not.toHaveBeenCalled();
      expect(onSaveStart).not.toHaveBeenCalled();
      expect(onSaved).not.toHaveBeenCalled();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    },
  );

  it('«Guardar» envía el texto tal como se escribió y, con éxito, muestra el guardado y enfoca «Editar»', async () => {
    updateTaskMock.mockResolvedValueOnce(savedResult(5, 'nuevo texto'));
    const user = userEvent.setup();
    const { onSaveStart, onSaved } = renderItem(apiTask(5, 'comprar pan'));
    await user.click(editButton());
    await user.clear(textField());
    await user.type(textField(), '  nuevo texto ');

    await user.click(saveButton());

    expect(await screen.findByText('nuevo texto')).toHaveClass('task-text');
    expect(updateTaskMock).toHaveBeenCalledExactlyOnceWith(5, '  nuevo texto ');
    expect(onSaveStart).toHaveBeenCalledTimes(1);
    expect(onSaved).toHaveBeenCalledExactlyOnceWith(apiTask(5, 'nuevo texto'));
    expect(queryField()).not.toBeInTheDocument();
    expect(editButton()).toHaveFocus();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('mientras guarda el campo es de solo lectura, «Guardar» conserva el foco y un segundo envío no repite la llamada', async () => {
    pendingSave();
    const user = userEvent.setup();
    renderItem(apiTask(1, 'comprar pan'), 'otro texto');

    await user.click(saveButton());
    await user.click(saveButton());
    await user.keyboard('{Enter}');

    expect(textField()).toHaveAttribute('readonly');
    expect(saveButton()).not.toBeDisabled();
    expect(saveButton()).toHaveFocus();
    expect(updateTaskMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('mientras guarda, «Cancelar» y Escape no hacen nada', async () => {
    const finish = pendingSave();
    const user = userEvent.setup();
    renderItem(apiTask(1, 'comprar pan'), 'otro texto');
    await user.click(saveButton());

    await user.click(cancelButton());
    textField().focus();
    await user.keyboard('{Escape}');

    expect(textField()).toHaveValue('otro texto');
    finish(savedResult(1, 'otro texto'));
    await waitFor(() => expect(queryField()).not.toBeInTheDocument());
    expect(screen.getByText('otro texto')).toHaveClass('task-text');
  });

  it('un fallo avisa dentro de la tarjeta, conserva lo escrito y deja el foco en «Guardar»', async () => {
    updateTaskMock.mockResolvedValueOnce({ kind: 'failed' });
    const user = userEvent.setup();
    const { onSaved } = renderItem(apiTask(1, 'comprar pan'), 'otro texto');

    await user.click(saveButton());

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(texts.saveTaskFailed);
    expect(alert).toHaveClass('task-alert');
    expect(alert.closest('li')).toBe(screen.getByRole('listitem'));
    expect(alert.querySelector('button')).toBeNull();
    expect(textField()).toHaveValue('otro texto');
    expect(textField()).not.toHaveAttribute('readonly');
    expect(saveButton()).toHaveFocus();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('al volver a guardar tras un fallo quita el aviso al empezar y termina con éxito', async () => {
    updateTaskMock.mockResolvedValueOnce({ kind: 'failed' });
    const finish = pendingSave();
    const user = userEvent.setup();
    renderItem(apiTask(1, 'comprar pan'), 'otro texto');
    await user.click(saveButton());
    await screen.findByRole('alert');

    await user.click(saveButton());

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    finish(savedResult(1, 'otro texto'));
    await waitFor(() => expect(queryField()).not.toBeInTheDocument());
    expect(screen.getByText('otro texto')).toHaveClass('task-text');
    expect(editButton()).toHaveFocus();
  });

  it('un 401 avisa de la sesión perdida y no pierde lo escrito ni muestra aviso', async () => {
    updateTaskMock.mockResolvedValueOnce({ kind: 'unauthorized' });
    const user = userEvent.setup();
    const { onSessionLost, onSaved } = renderItem(apiTask(1, 'comprar pan'), 'otro texto');

    await user.click(saveButton());

    await waitFor(() => expect(onSessionLost).toHaveBeenCalledTimes(1));
    expect(textField()).toHaveValue('otro texto');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('si la tarea desaparece mientras guarda, el resultado no cambia nada', async () => {
    const finish = pendingSave();
    const onSaved = vi.fn();
    const onEditChange = vi.fn();
    const onSessionLost = vi.fn();
    const user = userEvent.setup();
    const { unmount } = render(
      <ul>
        <TaskItem
          task={apiTask(1, 'comprar pan')}
          edit="otro texto"
          onEditChange={onEditChange}
          onSaveStart={vi.fn()}
          onSaved={onSaved}
          onStarted={vi.fn()}
          onUnstarted={vi.fn()}
          onCompleted={vi.fn()}
          onDeleteStart={vi.fn()}
          onDeleted={vi.fn()}
          onSessionLost={onSessionLost}
        />
      </ul>,
    );
    await user.click(saveButton());

    unmount();
    finish(savedResult(1, 'otro texto'));
    await Promise.resolve();

    expect(onSaved).not.toHaveBeenCalled();
    expect(onEditChange).not.toHaveBeenCalled();
    expect(onSessionLost).not.toHaveBeenCalled();
  });

  it('«Cancelar» descarta lo escrito, enfoca «Editar» y no llama al servidor', async () => {
    const user = userEvent.setup();
    renderItem();
    await user.click(editButton());
    await user.type(textField(), ' de más');

    await user.click(cancelButton());

    expect(queryField()).not.toBeInTheDocument();
    expect(editButton()).toHaveFocus();
    expect(screen.getByText('comprar pan')).toHaveClass('task-text');
    expect(updateTaskMock).not.toHaveBeenCalled();
    await user.click(editButton());
    expect(textField()).toHaveValue('comprar pan');
  });

  it('Escape en el campo cancela igual que «Cancelar»', async () => {
    const user = userEvent.setup();
    renderItem();
    await user.click(editButton());
    await user.type(textField(), ' de más');

    await user.keyboard('{Escape}');

    expect(queryField()).not.toBeInTheDocument();
    expect(editButton()).toHaveFocus();
    expect(screen.getByText('comprar pan')).toHaveClass('task-text');
    expect(updateTaskMock).not.toHaveBeenCalled();
  });

  it('cancelar tras un fallo o un error de regla quita el aviso y el error', async () => {
    updateTaskMock.mockResolvedValueOnce({ kind: 'failed' });
    const user = userEvent.setup();
    renderItem(apiTask(1, 'comprar pan'), 'otro texto');
    await user.click(saveButton());
    await screen.findByRole('alert');

    await user.click(cancelButton());

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.click(editButton());
    await user.clear(textField());
    await user.click(saveButton());
    expect(screen.getByText(texts.taskRequired)).toBeInTheDocument();
    await user.click(cancelButton());
    expect(screen.queryByText(texts.taskRequired)).not.toBeInTheDocument();
    await user.click(editButton());
    expect(textField()).not.toHaveAttribute('aria-invalid');
  });

  it('dos guardados seguidos funcionan cada uno con su llamada', async () => {
    updateTaskMock
      .mockResolvedValueOnce(savedResult(1, 'segundo'))
      .mockResolvedValueOnce(savedResult(1, 'tercero'));
    const user = userEvent.setup();
    const { onSaveStart, onSaved } = renderItem();
    await user.click(editButton());
    await user.clear(textField());
    await user.type(textField(), 'segundo');
    await user.click(saveButton());
    await screen.findByText('segundo');

    await user.click(editButton());
    expect(textField()).toHaveValue('segundo');
    await user.clear(textField());
    await user.type(textField(), 'tercero');
    await user.click(saveButton());

    expect(await screen.findByText('tercero')).toHaveClass('task-text');
    expect(updateTaskMock.mock.calls).toEqual([
      [1, 'segundo'],
      [1, 'tercero'],
    ]);
    expect(onSaveStart).toHaveBeenCalledTimes(2);
    expect(onSaved).toHaveBeenCalledTimes(2);
  });

  it('«Iniciar» funciona igual en una tarea en edición y no pierde lo escrito', async () => {
    startTaskMock.mockResolvedValueOnce(startedResult(1, 'comprar pan'));
    const user = userEvent.setup();
    renderItem(apiTask(1, 'comprar pan'), 'a medias');

    await user.click(button());

    const line = await screen.findByText(texts.taskStarted(START_DATE));
    expect(line).toHaveFocus();
    expect(textField()).toHaveValue('a medias');
  });

  it('el aviso de iniciar y el de guardar conviven en la misma tarjeta', async () => {
    startTaskMock.mockResolvedValueOnce({ kind: 'failed' });
    updateTaskMock.mockResolvedValueOnce({ kind: 'failed' });
    const user = userEvent.setup();
    renderItem(apiTask(1, 'comprar pan'), 'otro texto');

    await user.click(button());
    await user.click(saveButton());

    await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(2));
    expect(screen.getByText(texts.startTaskFailed)).toBeInTheDocument();
    expect(screen.getByText(texts.saveTaskFailed)).toBeInTheDocument();
  });

  it('una tarea iniciada también se edita y conserva su línea «Iniciada el …»', async () => {
    updateTaskMock.mockResolvedValueOnce(savedResult(1, 'nuevo', START_DATE));
    const user = userEvent.setup();
    renderItem(apiTask(1, 'comprar pan', undefined, START_DATE));
    await user.click(editButton());
    expect(startedLine()).toHaveTextContent(texts.taskStarted(START_DATE));
    expect(screen.queryByRole('button', { name: /^Iniciar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Completar/ })).not.toBeInTheDocument();
    await user.clear(textField());
    await user.type(textField(), 'nuevo');

    await user.click(saveButton());

    expect(await screen.findByText('nuevo')).toHaveClass('task-text');
    expect(startedLine()).toHaveTextContent(texts.taskStarted(START_DATE));
    expect(editButton()).toHaveFocus();
  });
});

/** Una petición de deshacer el inicio que el test termina cuando quiere. */
function pendingUnstart() {
  let finish: (result: UnstartTaskResult) => void = () => undefined;
  unstartTaskMock.mockReturnValueOnce(
    new Promise<UnstartTaskResult>((resolve) => {
      finish = resolve;
    }),
  );

  return (result: UnstartTaskResult) => finish(result);
}

const unstartedResult = (id: number, text: string): UnstartTaskResult => ({
  kind: 'unstarted',
  task: apiTask(id, text),
});

const startedItem = (id = 1, text = 'comprar pan') => apiTask(id, text, undefined, START_DATE);
const undoButton = (text = 'comprar pan') =>
  screen.getByRole('button', { name: `Deshacer inicio: ${text}` });
const openDialog = () => screen.getByRole('dialog', { name: '¿Deshacer el inicio?' });
const confirm = () => within(openDialog()).getByRole('button', { name: 'Deshacer inicio' });
const cancel = () => within(openDialog()).getByRole('button', { name: 'Cancelar' });

describe('TaskItem: deshacer el inicio', () => {
  it('iniciada y sin completar muestra «Deshacer inicio» en lugar de «Iniciar», antes de «Completar» y «Editar»', () => {
    renderItem(startedItem());

    expect(undoButton()).toHaveTextContent(texts.undoStart);
    expect(undoButton()).toHaveAttribute('type', 'button');
    expect(undoButton()).toHaveClass('secondary-button');
    expect(undoButton()).not.toHaveAttribute('aria-disabled');
    expect(screen.queryByRole('button', { name: /^Iniciar/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button').map((item) => item.textContent)).toEqual([
      'Deshacer inicio',
      'Completar',
      'Editar',
      'Eliminar',
    ]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('sin iniciar no lo muestra', () => {
    renderItem();

    expect(button()).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Deshacer inicio/ })).not.toBeInTheDocument();
  });

  it('completada no lo muestra', () => {
    renderItem(apiTask(1, 'comprar pan', undefined, START_DATE, COMPLETE_DATE));

    expect(screen.getByRole('button', { name: 'Editar' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Deshacer inicio/ })).not.toBeInTheDocument();
  });

  it('en edición no lo muestra, y vuelve al cancelar la edición', async () => {
    const user = userEvent.setup();
    renderItem(startedItem());

    await user.click(screen.getByRole('button', { name: 'Editar' }));
    expect(screen.queryByRole('button', { name: /^Deshacer inicio/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(undoButton()).toBeInTheDocument();
  });

  it('pulsarlo abre el diálogo, con el foco en «Cancelar» y sin pedir nada', async () => {
    const user = userEvent.setup();
    renderItem(startedItem());

    await user.click(undoButton());

    expect(openDialog()).toBeInTheDocument();
    expect(cancel()).toHaveFocus();
    expect(unstartTaskMock).not.toHaveBeenCalled();
  });

  it('con el teclado: Intro en el botón abre el diálogo', async () => {
    const user = userEvent.setup();
    renderItem(startedItem());

    undoButton().focus();
    await user.keyboard('{Enter}');

    expect(openDialog()).toBeInTheDocument();
    expect(cancel()).toHaveFocus();
  });

  it('«Cancelar» cierra el diálogo sin pedir nada y devuelve el foco a «Deshacer inicio»', async () => {
    const user = userEvent.setup();
    renderItem(startedItem());

    await user.click(undoButton());
    await user.click(cancel());

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(undoButton()).toHaveFocus();
    expect(unstartTaskMock).not.toHaveBeenCalled();
    expect(screen.getByText(texts.taskStarted(START_DATE))).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('Escape cierra el diálogo igual que «Cancelar»', async () => {
    const user = userEvent.setup();
    renderItem(startedItem());

    await user.click(undoButton());
    fireEvent(openDialog(), new Event('cancel', { cancelable: true }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(undoButton()).toHaveFocus();
    expect(unstartTaskMock).not.toHaveBeenCalled();
  });

  it('confirmar pide deshacer el inicio de la tarea por su id', async () => {
    unstartTaskMock.mockResolvedValueOnce(unstartedResult(5, 'comprar pan'));
    const user = userEvent.setup();
    renderItem(startedItem(5));

    await user.click(undoButton());
    await user.click(confirm());

    expect(unstartTaskMock).toHaveBeenCalledExactlyOnceWith(5);
  });

  it('mientras intenta cierra el diálogo y dice «Deshaciendo…», con aria-disabled, sin aviso y con el foco en el botón', async () => {
    pendingUnstart();
    const user = userEvent.setup();
    renderItem(startedItem());

    await user.click(undoButton());
    await user.click(confirm());

    const pending = screen.getByRole('button', { name: 'Deshaciendo…: comprar pan' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(pending).toHaveTextContent(texts.undoingStart);
    expect(pending).toHaveAttribute('aria-disabled', 'true');
    expect(pending).not.toBeDisabled();
    expect(pending).toHaveFocus();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText(texts.taskStarted(START_DATE))).toBeInTheDocument();
  });

  it('otra pulsación mientras intenta no abre el diálogo ni pide nada más', async () => {
    pendingUnstart();
    const user = userEvent.setup();
    renderItem(startedItem());

    await user.click(undoButton());
    await user.click(confirm());
    await user.click(screen.getByRole('button', { name: /^Deshaciendo/ }));
    await user.keyboard('{Enter}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(unstartTaskMock).toHaveBeenCalledTimes(1);
  });

  it('al deshacer quita la hora de inicio y el botón, muestra «Iniciar» y le pasa el foco', async () => {
    unstartTaskMock.mockResolvedValueOnce(unstartedResult(1, 'comprar pan'));
    const user = userEvent.setup();
    renderItem(startedItem());

    await user.click(undoButton());
    await user.click(confirm());

    await waitFor(() => expect(button()).toHaveFocus());
    expect(startedLine()).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Deshac/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('tras un fallo muestra el aviso dentro de la tarea, conserva la hora y el foco sigue en «Deshacer inicio»', async () => {
    unstartTaskMock.mockResolvedValueOnce({ kind: 'failed' });
    const user = userEvent.setup();
    renderItem(startedItem());

    await user.click(undoButton());
    await user.click(confirm());

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(texts.undoStartFailed);
    expect(alert).toHaveClass('task-alert');
    expect(screen.getByRole('listitem')).toContainElement(alert);
    expect(screen.getByText(texts.taskStarted(START_DATE))).toBeInTheDocument();
    expect(undoButton()).not.toHaveAttribute('aria-disabled');
    expect(undoButton()).toHaveFocus();
  });

  it('tras un fallo, cancelar el diálogo conserva el aviso; confirmar de nuevo lo quita al empezar', async () => {
    unstartTaskMock.mockResolvedValueOnce({ kind: 'failed' });
    const user = userEvent.setup();
    renderItem(startedItem());

    await user.click(undoButton());
    await user.click(confirm());
    await screen.findByRole('alert');

    await user.click(undoButton());
    expect(screen.getByRole('alert')).toHaveTextContent(texts.undoStartFailed);
    await user.click(cancel());
    expect(screen.getByRole('alert')).toHaveTextContent(texts.undoStartFailed);
    expect(undoButton()).toHaveFocus();

    const finish = pendingUnstart();
    await user.click(undoButton());
    await user.click(confirm());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(unstartTaskMock).toHaveBeenCalledTimes(2);

    finish(unstartedResult(1, 'comprar pan'));
    await waitFor(() => expect(button()).toHaveFocus());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('un 401 avisa de la sesión perdida, sin aviso de fallo y con la hora de inicio', async () => {
    unstartTaskMock.mockResolvedValueOnce({ kind: 'unauthorized' });
    const user = userEvent.setup();
    const { onSessionLost } = renderItem(startedItem());

    await user.click(undoButton());
    await user.click(confirm());

    await waitFor(() => expect(onSessionLost).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText(texts.taskStarted(START_DATE))).toBeInTheDocument();
    expect(undoButton()).not.toHaveAttribute('aria-disabled');
  });

  it('si la tarea desaparece mientras intenta, el resultado no cambia nada', async () => {
    const finish = pendingUnstart();
    const user = userEvent.setup();
    const { onSessionLost, unmount } = renderItem(startedItem());

    await user.click(undoButton());
    await user.click(confirm());
    unmount();
    finish({ kind: 'unauthorized' });
    await Promise.resolve();

    expect(onSessionLost).not.toHaveBeenCalled();
  });
});

/** Una petición de eliminar que el test termina cuando quiere. */
function pendingDelete() {
  let finish: (result: DeleteTaskResult) => void = () => undefined;
  deleteTaskMock.mockReturnValueOnce(
    new Promise<DeleteTaskResult>((resolve) => {
      finish = resolve;
    }),
  );

  return (result: DeleteTaskResult) => finish(result);
}

const deletedResult = (id: number, text: string): DeleteTaskResult => ({
  kind: 'deleted',
  task: apiTask(id, text, undefined, null, null, '2026-12-10T09:30:00.000Z'),
});

const deleteButton = (text = 'comprar pan') =>
  screen.getByRole('button', { name: `Eliminar: ${text}` });
const deleteDialog = () => screen.getByRole('dialog', { name: '¿Eliminar la tarea?' });
const confirmDelete = () => within(deleteDialog()).getByRole('button', { name: /^Elimin/ });
const cancelDelete = () => within(deleteDialog()).getByRole('button', { name: 'Cancelar' });

describe('TaskItem: eliminar', () => {
  it.each([
    ['pendiente', apiTask(1, 'comprar pan')],
    ['iniciada', apiTask(1, 'comprar pan', undefined, START_DATE)],
    ['completada', apiTask(1, 'comprar pan', undefined, START_DATE, COMPLETE_DATE)],
  ])('una tarea %s muestra «Eliminar» como último botón, sin aria-disabled', (_name, task) => {
    renderItem(task);

    expect(deleteButton()).toHaveTextContent(texts.deleteTask);
    expect(deleteButton()).toHaveAttribute('type', 'button');
    expect(deleteButton()).toHaveAttribute('id', 'task-1-delete');
    expect(deleteButton()).toHaveClass('secondary-button');
    expect(deleteButton()).not.toHaveAttribute('aria-disabled');
    expect(screen.getAllByRole('button').at(-1)).toBe(deleteButton());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('en edición también muestra «Eliminar»', () => {
    renderItem(apiTask(1, 'comprar pan'), 'comprar pan');

    expect(deleteButton()).toBeInTheDocument();
  });

  it('pulsarlo abre el diálogo con su nombre y su texto, con el foco en «Cancelar» y sin pedir nada', async () => {
    const user = userEvent.setup();
    renderItem();

    await user.click(deleteButton());

    expect(deleteDialog()).toHaveTextContent('La tarea irá a la papelera.');
    expect(
      within(deleteDialog())
        .getAllByRole('button')
        .map((item) => item.textContent),
    ).toEqual(['Cancelar', 'Eliminar']);
    expect(cancelDelete()).toHaveFocus();
    expect(deleteTaskMock).not.toHaveBeenCalled();
  });

  it('«Cancelar» cierra el diálogo sin pedir nada y devuelve el foco a «Eliminar»', async () => {
    const user = userEvent.setup();
    const { onDeleteStart, onDeleted } = renderItem();

    await user.click(deleteButton());
    await user.click(cancelDelete());

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(deleteButton()).toHaveFocus();
    expect(deleteTaskMock).not.toHaveBeenCalled();
    expect(onDeleteStart).not.toHaveBeenCalled();
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it('Escape cierra el diálogo igual que «Cancelar»', async () => {
    const user = userEvent.setup();
    renderItem();

    await user.click(deleteButton());
    fireEvent(deleteDialog(), new Event('cancel', { cancelable: true }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(deleteButton()).toHaveFocus();
    expect(deleteTaskMock).not.toHaveBeenCalled();
  });

  it('confirmar pide eliminar la tarea por su id y avisa con onDeleteStart', async () => {
    pendingDelete();
    const user = userEvent.setup();
    const { onDeleteStart } = renderItem(apiTask(5, 'comprar pan'));

    await user.click(deleteButton());
    await user.click(confirmDelete());

    expect(deleteTaskMock).toHaveBeenCalledExactlyOnceWith(5);
    expect(onDeleteStart).toHaveBeenCalledTimes(1);
  });

  it('mientras intenta el diálogo sigue abierto con «Eliminando…», aria-disabled, el foco en el botón y sin aviso', async () => {
    pendingDelete();
    const user = userEvent.setup();
    renderItem();

    await user.click(deleteButton());
    await user.click(confirmDelete());

    const pending = within(deleteDialog()).getByRole('button', { name: 'Eliminando…' });
    expect(pending).toHaveAttribute('aria-disabled', 'true');
    expect(cancelDelete()).toHaveAttribute('aria-disabled', 'true');
    expect(pending).toHaveFocus();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('mientras intenta, otro clic, «Cancelar» y Escape no cambian nada ni piden más', async () => {
    pendingDelete();
    const user = userEvent.setup();
    renderItem();

    await user.click(deleteButton());
    await user.click(confirmDelete());
    await user.click(confirmDelete());
    fireEvent(deleteDialog(), new Event('cancel', { cancelable: true }));

    expect(within(deleteDialog()).getByRole('button', { name: 'Eliminando…' })).toHaveFocus();

    await user.click(cancelDelete());

    expect(deleteDialog()).toBeInTheDocument();
    expect(deleteTaskMock).toHaveBeenCalledTimes(1);
  });

  it('al eliminarse llama a onDeleted con la tarea de la respuesta', async () => {
    deleteTaskMock.mockResolvedValueOnce(deletedResult(1, 'comprar pan'));
    const user = userEvent.setup();
    const { onDeleted } = renderItem();

    await user.click(deleteButton());
    await user.click(confirmDelete());

    await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
    expect(onDeleted).toHaveBeenCalledWith(
      expect.objectContaining({ id: 1, deletedAt: '2026-12-10T09:30:00.000Z' }),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('tras un fallo cierra el diálogo, avisa dentro de la tarea y el foco vuelve a «Eliminar»', async () => {
    deleteTaskMock.mockResolvedValueOnce({ kind: 'failed' });
    const user = userEvent.setup();
    const { onDeleted } = renderItem();

    await user.click(deleteButton());
    await user.click(confirmDelete());

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(texts.deleteTaskFailed);
    expect(alert).toHaveClass('task-alert');
    expect(screen.getByRole('listitem')).toContainElement(alert);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(deleteButton()).toHaveFocus();
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it('tras un fallo, abrir el diálogo conserva el aviso y confirmar de nuevo lo quita', async () => {
    deleteTaskMock.mockResolvedValueOnce({ kind: 'failed' });
    const user = userEvent.setup();
    const { onDeleteStart } = renderItem();

    await user.click(deleteButton());
    await user.click(confirmDelete());
    await screen.findByRole('alert');

    await user.click(deleteButton());
    expect(screen.getByRole('alert')).toHaveTextContent(texts.deleteTaskFailed);

    const finish = pendingDelete();
    await user.click(confirmDelete());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(deleteTaskMock).toHaveBeenCalledTimes(2);
    expect(onDeleteStart).toHaveBeenCalledTimes(2);

    finish(deletedResult(1, 'comprar pan'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('un 401 avisa de la sesión perdida, cierra el diálogo, sin aviso de fallo y conserva lo escrito en edición', async () => {
    deleteTaskMock.mockResolvedValueOnce({ kind: 'unauthorized' });
    const user = userEvent.setup();
    const { onSessionLost, onDeleted } = renderItem(apiTask(1, 'comprar pan'), 'texto a medias');

    await user.click(deleteButton());
    await user.click(confirmDelete());

    await waitFor(() => expect(onSessionLost).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox')).toHaveValue('texto a medias');
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it('si la tarea desaparece mientras intenta, el resultado no cambia nada', async () => {
    const finish = pendingDelete();
    const user = userEvent.setup();
    const { onSessionLost, onDeleted, unmount } = renderItem();

    await user.click(deleteButton());
    await user.click(confirmDelete());
    unmount();
    finish(deletedResult(1, 'comprar pan'));
    await Promise.resolve();

    expect(onDeleted).not.toHaveBeenCalled();
    expect(onSessionLost).not.toHaveBeenCalled();
  });
});
