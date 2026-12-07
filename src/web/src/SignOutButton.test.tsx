import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SignOutButton } from './SignOutButton';
import { texts } from './i18n/es';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function stubResponses(responses: Array<() => Promise<Response>>) {
  const fetchMock = vi.fn(() => (responses.shift() as () => Promise<Response>)());
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const closed = () => Promise.resolve(new Response(null, { status: 204 }));
const failed = () => Promise.resolve(new Response('{}', { status: 500 }));

function renderButton() {
  const onSignedOut = vi.fn();
  render(<SignOutButton onSignedOut={onSignedOut} />);
  return { onSignedOut, button: screen.getByRole('button', { name: texts.signOutButton }) };
}

describe('SignOutButton', () => {
  it('es un botón que no envía formularios y no muestra aviso al montarse', () => {
    const { button } = renderButton();

    expect(button).toHaveAttribute('type', 'button');
    expect(button).toHaveClass('secondary-button');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('con un 204 avisa a quien lo usa y no muestra aviso', async () => {
    stubResponses([closed]);
    const user = userEvent.setup();
    const { onSignedOut, button } = renderButton();

    await user.click(button);

    await waitFor(() => expect(onSignedOut).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('con un fallo muestra el aviso, deja el foco en el botón y no avisa de cierre', async () => {
    stubResponses([failed]);
    const user = userEvent.setup();
    const { onSignedOut, button } = renderButton();

    await user.click(button);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(texts.signOutFailed);
    expect(button).toHaveFocus();
    expect(onSignedOut).not.toHaveBeenCalled();
  });

  it('con la red caída muestra el aviso', async () => {
    stubResponses([() => Promise.reject(new TypeError('Failed to fetch'))]);
    const user = userEvent.setup();
    const { button } = renderButton();

    await user.click(button);

    expect(await screen.findByRole('alert')).toHaveTextContent(texts.signOutFailed);
  });

  it('el aviso va después del botón y no contiene controles', async () => {
    stubResponses([failed]);
    const user = userEvent.setup();
    const { button } = renderButton();

    await user.click(button);

    const alert = await screen.findByRole('alert');
    expect(button.compareDocumentPosition(alert) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(alert.querySelector('button')).toBeNull();
  });

  it('volver a pulsar quita el aviso mientras la llamada está en curso y un éxito lo deja quitado', async () => {
    let finish: (response: Response) => void = () => undefined;
    const pending = new Promise<Response>((resolve) => {
      finish = resolve;
    });
    stubResponses([failed, () => pending]);
    const user = userEvent.setup();
    const { onSignedOut, button } = renderButton();

    await user.click(button);
    await screen.findByRole('alert');
    await user.click(button);

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    finish(new Response(null, { status: 204 }));
    await waitFor(() => expect(onSignedOut).toHaveBeenCalledTimes(1));
  });

  it('un segundo fallo vuelve a mostrar el aviso', async () => {
    stubResponses([failed, failed]);
    const user = userEvent.setup();
    const { button } = renderButton();

    await user.click(button);
    await screen.findByRole('alert');
    await user.click(button);

    expect(await screen.findByRole('alert')).toHaveTextContent(texts.signOutFailed);
    expect(button).toHaveFocus();
  });

  it('un doble clic con la llamada en curso hace una sola llamada', async () => {
    let finish: (response: Response) => void = () => undefined;
    const pending = new Promise<Response>((resolve) => {
      finish = resolve;
    });
    const fetchMock = stubResponses([() => pending]);
    const user = userEvent.setup();
    const { onSignedOut, button } = renderButton();

    await user.dblClick(button);

    expect(button).toBeEnabled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    finish(new Response(null, { status: 204 }));
    await waitFor(() => expect(onSignedOut).toHaveBeenCalledTimes(1));
  });
});
