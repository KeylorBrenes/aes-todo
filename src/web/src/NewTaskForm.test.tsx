import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NewTaskForm } from './NewTaskForm';
import { texts } from './i18n/es';
import { jsonResponse, stubResponses } from './test/responses';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const created = (id: number, text: string) => () => Promise.resolve(jsonResponse({ id, text }, 201));
const failed = () => Promise.resolve(jsonResponse({ error: { code: 'internal' } }, 500));
const unauthorized = () => Promise.resolve(jsonResponse({ error: { code: 'unauthorized' } }, 401));

function renderForm(initialDraft = '') {
  const onAdded = vi.fn();
  const onSessionLost = vi.fn();
  const onDraftChange = vi.fn();

  function Host() {
    const [draft, setDraft] = useState(initialDraft);

    return (
      <NewTaskForm
        draft={draft}
        onDraftChange={(next) => {
          onDraftChange(next);
          setDraft(next);
        }}
        onAdded={onAdded}
        onSessionLost={onSessionLost}
      />
    );
  }

  const { container } = render(<Host />);

  return {
    container,
    onAdded,
    onSessionLost,
    onDraftChange,
    field: screen.getByRole('textbox', { name: texts.newTaskLabel }),
    button: screen.getByRole('button', { name: texts.addTaskButton }),
  };
}

describe('NewTaskForm', () => {
  it('muestra el campo vacío, sin límite de escritura y sin avisos', () => {
    const { field, button } = renderForm();

    expect(field).toHaveValue('');
    expect(field).not.toHaveAttribute('maxlength');
    expect(button).toHaveAttribute('type', 'submit');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(field).not.toHaveAttribute('aria-invalid');
    expect(field).not.toHaveAttribute('aria-describedby');
  });

  it('al agregar envía el texto, avisa con la tarea, vacía el campo, lo enfoca y lo anuncia', async () => {
    const fetchMock = stubResponses([created(3, 'comprar pan')]);
    const user = userEvent.setup();
    const { field, button, onAdded } = renderForm();

    await user.type(field, 'comprar pan');
    await user.click(button);

    await waitFor(() => expect(onAdded).toHaveBeenCalledWith({ id: 3, text: 'comprar pan' }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(field).toHaveValue('');
    expect(field).toHaveFocus();
    expect(screen.getByText(texts.taskAdded)).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByText(texts.taskAdded)).not.toHaveAttribute('role');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('el anuncio está montado siempre, vacío, y se vacía al volver a enviar', async () => {
    stubResponses([created(1, 'a')]);
    const user = userEvent.setup();
    const { field, button, container } = renderForm();

    expect(container.querySelector('[aria-live="polite"]')).toHaveTextContent('');
    await user.type(field, 'a');
    await user.click(button);
    await screen.findByText(texts.taskAdded);

    await user.click(button);

    expect(container.querySelector('[aria-live="polite"]')).toHaveTextContent('');
  });

  it('Enter escribe una línea nueva y no envía', async () => {
    const fetchMock = stubResponses([]);
    const user = userEvent.setup();
    const { field } = renderForm();

    await user.type(field, 'uno{Enter}dos');

    expect(field).toHaveValue('uno\ndos');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('con el campo vacío o de blancos muestra el error como descripción y enfoca el campo', async () => {
    const fetchMock = stubResponses([]);
    const user = userEvent.setup();
    const { field, button } = renderForm('  \n ');

    await user.click(button);

    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription(texts.taskRequired);
    expect(field).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('con 501 caracteres muestra el error de largo y conserva el texto entero', async () => {
    const fetchMock = stubResponses([]);
    const user = userEvent.setup();
    const long = 'a'.repeat(501);
    const { field, button } = renderForm(long);

    await user.click(button);

    expect(field).toHaveAccessibleDescription(texts.taskTooLong);
    expect(field).toHaveValue(long);
    expect(field).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('con 500 caracteres envía el texto completo', async () => {
    const fetchMock = stubResponses([created(1, 'a'.repeat(500))]);
    const user = userEvent.setup();
    const { button, onAdded } = renderForm('a'.repeat(500));

    await user.click(button);

    await waitFor(() => expect(onAdded).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('el error del campo se quita al volver a pulsar y un texto válido lo deja quitado', async () => {
    stubResponses([created(1, 'a')]);
    const user = userEvent.setup();
    const { field, button } = renderForm();

    await user.click(button);
    expect(field).toHaveAttribute('aria-invalid', 'true');
    await user.type(field, 'a');
    await user.click(button);

    await screen.findByText(texts.taskAdded);
    expect(field).not.toHaveAttribute('aria-invalid');
    expect(screen.queryByText(texts.taskRequired)).not.toBeInTheDocument();
  });

  it('con un fallo muestra el aviso después del botón, conserva el texto y deja el foco en el botón', async () => {
    stubResponses([failed]);
    const user = userEvent.setup();
    const { field, button, onAdded } = renderForm();

    await user.type(field, 'pendiente');
    await user.click(button);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(texts.addTaskFailed);
    expect(alert.querySelector('button')).toBeNull();
    expect(button.compareDocumentPosition(alert) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(field).toHaveValue('pendiente');
    expect(button).toHaveFocus();
    expect(onAdded).not.toHaveBeenCalled();
  });

  it('con la red caída muestra el aviso', async () => {
    stubResponses([() => Promise.reject(new TypeError('Failed to fetch'))]);
    const user = userEvent.setup();
    const { field, button } = renderForm();

    await user.type(field, 'pendiente');
    await user.click(button);

    expect(await screen.findByRole('alert')).toHaveTextContent(texts.addTaskFailed);
  });

  it('al reintentar quita el aviso y, con éxito, agrega una vez y no deja aviso', async () => {
    stubResponses([failed, created(4, 'pendiente')]);
    const user = userEvent.setup();
    const { field, button, onAdded } = renderForm();

    await user.type(field, 'pendiente');
    await user.click(button);
    await screen.findByRole('alert');
    await user.click(button);

    await waitFor(() => expect(onAdded).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(field).toHaveValue('');
  });

  it('un segundo fallo vuelve a montar el aviso', async () => {
    stubResponses([failed, failed]);
    const user = userEvent.setup();
    const { field, button } = renderForm();

    await user.type(field, 'pendiente');
    await user.click(button);
    await screen.findByRole('alert');
    await user.click(button);

    expect(await screen.findByRole('alert')).toHaveTextContent(texts.addTaskFailed);
    expect(button).toHaveFocus();
  });

  it('un 401 avisa de la sesión perdida, sin borrar el texto ni mostrar aviso', async () => {
    stubResponses([unauthorized]);
    const user = userEvent.setup();
    const { field, button, onSessionLost, onAdded, onDraftChange } = renderForm();

    await user.type(field, 'pendiente');
    onDraftChange.mockClear();
    await user.click(button);

    await waitFor(() => expect(onSessionLost).toHaveBeenCalledTimes(1));
    expect(field).toHaveValue('pendiente');
    expect(onDraftChange).not.toHaveBeenCalled();
    expect(onAdded).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('un doble clic con la petición en curso hace una sola llamada y el botón no se deshabilita', async () => {
    let finish: (response: Response) => void = () => undefined;
    const pending = new Promise<Response>((resolve) => {
      finish = resolve;
    });
    const fetchMock = stubResponses([() => pending]);
    const user = userEvent.setup();
    const { field, button, onAdded } = renderForm('una vez');

    await user.dblClick(button);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(button).toBeEnabled();
    expect(field).toHaveAttribute('readonly');
    finish(jsonResponse({ id: 1, text: 'una vez' }, 201));
    await waitFor(() => expect(onAdded).toHaveBeenCalledTimes(1));
    expect(field).not.toHaveAttribute('readonly');
  });

  it('el campo vuelve a ser editable tras un fallo', async () => {
    stubResponses([failed]);
    const user = userEvent.setup();
    const { field, button } = renderForm('a');

    await user.click(button);
    await screen.findByRole('alert');

    expect(field).not.toHaveAttribute('readonly');
  });
});
