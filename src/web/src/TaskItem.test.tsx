import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { startTask, type StartTaskResult } from './api/startTask';
import type { Task } from './api/task';
import { TaskItem } from './TaskItem';
import { texts } from './i18n/es';
import { apiTask, START_DATE } from './test/responses';

vi.mock('./api/startTask', () => ({ startTask: vi.fn() }));

const startTaskMock = vi.mocked(startTask);

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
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

const startedResult = (id: number, text: string): StartTaskResult => ({
  kind: 'started',
  task: apiTask(id, text, undefined, START_DATE),
});

function Host({ initial, onSessionLost }: { initial: Task; onSessionLost: () => void }) {
  const [task, setTask] = useState(initial);

  return (
    <ul>
      <TaskItem task={task} onStarted={setTask} onSessionLost={onSessionLost} />
    </ul>
  );
}

function renderItem(initial: Task = apiTask(1, 'comprar pan')) {
  const onSessionLost = vi.fn();
  const view = render(<Host initial={initial} onSessionLost={onSessionLost} />);

  return { onSessionLost, ...view };
}

const button = (text = 'comprar pan') => screen.getByRole('button', { name: `Iniciar: ${text}` });
const startedLine = () => screen.queryByText(/^Iniciada el/);

describe('TaskItem', () => {
  it('sin iniciar muestra «Iniciar» con el texto de la tarea en su nombre, sin línea de inicio ni aviso', () => {
    renderItem();

    expect(button()).toHaveTextContent(texts.startTask);
    expect(button()).toHaveAttribute('type', 'button');
    expect(button()).toHaveClass('secondary-button', 'task-action');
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
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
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
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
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
          onStarted={onStarted}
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
