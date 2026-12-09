import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LABEL_COLORS } from './api/label';
import { NewLabelForm } from './NewLabelForm';
import { texts } from './i18n/es';
import {
  apiLabel,
  createdLabel,
  jsonResponse,
  serverError,
  stubResponses,
  unauthorized,
} from './test/responses';

const nameTaken = () =>
  Promise.resolve(
    jsonResponse({ error: { code: 'validation_failed', fields: { name: 'taken' } } }, 400),
  );

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderLabelForm() {
  const onCreated = vi.fn();
  const onSessionLost = vi.fn();

  render(<NewLabelForm onCreated={onCreated} onSessionLost={onSessionLost} />);

  return {
    onCreated,
    onSessionLost,
    field: screen.getByRole('textbox', { name: texts.newLabelLabel }),
    button: screen.getByRole('button', { name: texts.createLabelButton }),
  };
}

const color = (key: (typeof LABEL_COLORS)[number]) =>
  screen.getByRole('radio', { name: texts.labelColorNames[key] });

function sentBody(fetchMock: ReturnType<typeof stubResponses>) {
  const init = fetchMock.mock.calls[0] as unknown as [string, RequestInit];

  return JSON.parse(String(init[1].body)) as unknown;
}

describe('NewLabelForm', () => {
  it('muestra el campo vacío sin límite de escritura y el botón de envío', () => {
    const { field, button } = renderLabelForm();

    expect(field).toHaveValue('');
    expect(field).not.toHaveAttribute('maxlength');
    expect(button).toHaveAttribute('type', 'submit');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('ofrece los 8 colores en un grupo con su nombre accesible y Tomate marcado', () => {
    renderLabelForm();

    const group = screen.getByRole('group', { name: texts.labelColorLegend });
    const radios = screen.getAllByRole('radio');
    expect(group).toBeInTheDocument();
    expect(radios.map((radio) => radio.getAttribute('value'))).toEqual([...LABEL_COLORS]);
    expect(radios.map((radio) => radio.getAttribute('name'))).toEqual(
      LABEL_COLORS.map(() => 'label-color'),
    );
    for (const key of LABEL_COLORS) {
      expect(color(key)).toBeInTheDocument();
    }
    expect(color('tomato')).toBeChecked();
    expect(radios.filter((radio) => (radio as HTMLInputElement).checked)).toHaveLength(1);
  });

  it('al crear envía el nombre y el color elegido, avisa con la etiqueta, vuelve a Tomate y lo anuncia', async () => {
    const fetchMock = stubResponses([createdLabel(3, 'Casa', 'blue')]);
    const user = userEvent.setup();
    const { field, button, onCreated } = renderLabelForm();

    await user.type(field, '  Casa ');
    await user.click(color('blue'));
    await user.click(button);

    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(apiLabel(3, 'Casa', 'blue')));
    expect(sentBody(fetchMock)).toEqual({ name: '  Casa ', color: 'blue' });
    expect(field).toHaveValue('');
    expect(field).toHaveFocus();
    expect(color('tomato')).toBeChecked();
    expect(screen.getByText(texts.labelCreated)).toBeInTheDocument();
  });

  it('el anuncio está montado siempre, vacío, y se vacía al volver a enviar', async () => {
    stubResponses([createdLabel(1, 'a'), serverError]);
    const user = userEvent.setup();
    const { field, button } = renderLabelForm();
    const live = document.querySelector('[aria-live="polite"]');
    expect(live).toHaveTextContent('');

    await user.type(field, 'a');
    await user.click(button);
    await waitFor(() => expect(live).toHaveTextContent(texts.labelCreated));
    await user.type(field, 'b');
    await user.click(button);

    await screen.findByRole('alert');
    expect(live).toHaveTextContent('');
  });

  it.each(['', '   '])(
    'con el nombre %j muestra el error como descripción y enfoca el campo',
    async (typed) => {
      const fetchMock = stubResponses([]);
      const user = userEvent.setup();
      const { field, button } = renderLabelForm();

      if (typed !== '') {
        await user.type(field, typed);
      }
      await user.click(button);

      const message = screen.getByText(texts.labelRequired);
      expect(field).toHaveAccessibleDescription(texts.labelRequired);
      expect(field).toHaveAttribute('aria-invalid', 'true');
      expect(message).toBeVisible();
      expect(field).toHaveFocus();
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it('con 31 caracteres muestra el error de largo y conserva el nombre entero', async () => {
    const fetchMock = stubResponses([]);
    const user = userEvent.setup();
    const { field, button } = renderLabelForm();

    await user.type(field, 'a'.repeat(31));
    await user.click(button);

    expect(screen.getByText(texts.labelTooLong)).toBeVisible();
    expect(field).toHaveValue('a'.repeat(31));
    expect(field).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('con 30 caracteres envía el nombre completo', async () => {
    const fetchMock = stubResponses([createdLabel(1, 'a'.repeat(30))]);
    const user = userEvent.setup();
    const { field, button, onCreated } = renderLabelForm();

    await user.type(field, 'a'.repeat(30));
    await user.click(button);

    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1));
    expect(sentBody(fetchMock)).toEqual({ name: 'a'.repeat(30), color: 'tomato' });
  });

  it('el error del campo se quita al volver a pulsar y un nombre válido lo deja quitado', async () => {
    stubResponses([createdLabel(1, 'Casa')]);
    const user = userEvent.setup();
    const { field, button } = renderLabelForm();

    await user.click(button);
    expect(screen.getByText(texts.labelRequired)).toBeVisible();
    await user.type(field, 'Casa');
    await user.click(button);

    await waitFor(() => expect(field).toHaveValue(''));
    expect(screen.queryByText(texts.labelRequired)).not.toBeInTheDocument();
    expect(field).not.toHaveAttribute('aria-invalid');
  });

  it('un nombre repetido muestra el error, enfoca el campo y conserva nombre y color', async () => {
    stubResponses([nameTaken]);
    const user = userEvent.setup();
    const { field, button, onCreated } = renderLabelForm();

    await user.type(field, 'casa');
    await user.click(color('violet'));
    await user.click(button);

    expect(await screen.findByText(texts.labelTaken)).toBeVisible();
    expect(field).toHaveAccessibleDescription(texts.labelTaken);
    expect(field).toHaveValue('casa');
    expect(field).toHaveFocus();
    expect(color('violet')).toBeChecked();
    expect(onCreated).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('con un fallo muestra el aviso, conserva nombre y color y no avisa de nada', async () => {
    stubResponses([serverError]);
    const user = userEvent.setup();
    const { field, button, onCreated } = renderLabelForm();

    await user.type(field, 'Casa');
    await user.click(color('pink'));
    await user.click(button);

    expect(await screen.findByRole('alert')).toHaveTextContent(texts.createLabelFailed);
    expect(field).toHaveValue('Casa');
    expect(color('pink')).toBeChecked();
    expect(onCreated).not.toHaveBeenCalled();
  });

  it('con la red caída muestra el aviso', async () => {
    stubResponses([() => Promise.reject(new TypeError('Failed to fetch'))]);
    const user = userEvent.setup();
    const { field, button } = renderLabelForm();

    await user.type(field, 'Casa');
    await user.click(button);

    expect(await screen.findByRole('alert')).toHaveTextContent(texts.createLabelFailed);
  });

  it('al reintentar quita el aviso y, con éxito, crea una vez', async () => {
    stubResponses([serverError, createdLabel(4, 'Casa')]);
    const user = userEvent.setup();
    const { field, button, onCreated } = renderLabelForm();

    await user.type(field, 'Casa');
    await user.click(button);
    await screen.findByRole('alert');
    await user.click(button);

    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(field).toHaveValue('');
  });

  it('un 401 avisa de la sesión perdida sin aviso ni borrar el nombre', async () => {
    stubResponses([unauthorized]);
    const user = userEvent.setup();
    const { field, button, onSessionLost, onCreated } = renderLabelForm();

    await user.type(field, 'Casa');
    await user.click(button);

    await waitFor(() => expect(onSessionLost).toHaveBeenCalledTimes(1));
    expect(field).toHaveValue('Casa');
    expect(onCreated).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('un doble clic con la petición en curso hace una sola llamada y deja el campo de solo lectura', async () => {
    let finish: (response: Response) => void = () => undefined;
    const pending = new Promise<Response>((resolve) => {
      finish = resolve;
    });
    const fetchMock = stubResponses([() => pending]);
    const user = userEvent.setup();
    const { field, button, onCreated } = renderLabelForm();

    await user.type(field, 'Casa');
    await user.dblClick(button);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(button).toBeEnabled();
    expect(field).toHaveAttribute('readonly');
    finish(jsonResponse(apiLabel(1, 'Casa'), 201));
    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1));
    expect(field).not.toHaveAttribute('readonly');
  });

  it('el campo vuelve a ser editable tras un fallo', async () => {
    stubResponses([serverError]);
    const user = userEvent.setup();
    const { field, button } = renderLabelForm();

    await user.type(field, 'a');
    await user.click(button);

    await screen.findByRole('alert');
    expect(field).not.toHaveAttribute('readonly');
  });

  it('las flechas mueven la elección entre los colores', async () => {
    renderLabelForm();
    const user = userEvent.setup();

    color('tomato').focus();
    await user.keyboard('{ArrowRight}');

    expect(color('amber')).toBeChecked();
    expect(color('amber')).toHaveFocus();
  });
});
