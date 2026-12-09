import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { texts } from './i18n/es';
import { apiLabel, apiTask, jsonResponse } from './test/responses';

type Routes = {
  health?: () => Promise<Response>;
  session?: () => Promise<Response>;
  signIn?: () => Promise<Response>;
  signOut?: () => Promise<Response>;
  account?: () => Promise<Response>;
  tasks?: () => Promise<Response>;
  addTask?: () => Promise<Response>;
  saveTask?: () => Promise<Response>;
  labels?: () => Promise<Response>;
  createLabel?: () => Promise<Response>;
};

const healthyResponse = () => Promise.resolve(jsonResponse({ status: 'ok' }));
const noTasksResponse = () => Promise.resolve(jsonResponse({ tasks: [] }));
const noLabelsResponse = () => Promise.resolve(jsonResponse({ labels: [] }));
const noAccountResponse = () =>
  Promise.resolve(jsonResponse({ accountExists: false, username: null }));

/** Servidor simulado: cada ruta de la API responde con su propio manejador. */
function stubServer(routes: Routes = {}) {
  const mock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);

    if (url === '/api/health') {
      return (routes.health ?? healthyResponse)();
    }
    if (url === '/api/session') {
      if (init?.method === 'POST') {
        return (routes.signIn ?? (() => Promise.reject(new Error('POST no simulado'))))();
      }
      if (init?.method === 'DELETE') {
        return (routes.signOut ?? (() => Promise.reject(new Error('DELETE no simulado'))))();
      }
      return (routes.session ?? noAccountResponse)();
    }
    if (url === '/api/account' && routes.account) {
      return routes.account();
    }

    if (url === '/api/tasks') {
      if (init?.method === 'POST') {
        return (
          routes.addTask ?? (() => Promise.reject(new Error('POST de tareas no simulado')))
        )();
      }
      return (routes.tasks ?? noTasksResponse)();
    }

    if (/^\/api\/tasks\/\d+$/.test(url) && init?.method === 'PATCH') {
      return (routes.saveTask ?? (() => Promise.reject(new Error('PATCH no simulado'))))();
    }

    if (url === '/api/labels') {
      if (init?.method === 'POST') {
        return (
          routes.createLabel ?? (() => Promise.reject(new Error('POST de etiquetas no simulado')))
        )();
      }
      return (routes.labels ?? noLabelsResponse)();
    }

    return Promise.reject(new Error(`Ruta no simulada: ${url}`));
  });
  vi.stubGlobal('fetch', mock);
  return mock;
}

function stubFetch(health: () => Promise<Response>) {
  return stubServer({ health });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('App', () => {
  it('muestra «Conectando…» y luego «Conectado con el servidor»', async () => {
    let resolveFetch: (response: Response) => void = () => undefined;
    const pending = new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    });
    stubFetch(() => pending);

    render(<App />);

    expect(screen.getByRole('status')).toHaveTextContent(texts.checking);

    resolveFetch(jsonResponse({ status: 'ok' }));

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(texts.connected);
    });
  });

  it('avisa y ofrece «Reintentar» cuando la red falla', async () => {
    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')));

    render(<App />);

    expect(await screen.findByRole('alert')).toHaveTextContent(texts.disconnected);
    expect(screen.getByRole('button', { name: texts.retry })).toBeVisible();
    expect(screen.queryByText(texts.connected)).not.toBeInTheDocument();
  });

  it('avisa cuando el servidor responde 503', async () => {
    stubFetch(() =>
      Promise.resolve(jsonResponse({ error: { code: 'database_unavailable' } }, 503)),
    );

    render(<App />);

    expect(await screen.findByRole('alert')).toHaveTextContent(texts.disconnected);
    expect(screen.getByRole('button', { name: texts.retry })).toBeVisible();
  });

  it('avisa cuando el servidor responde 200 con un estado distinto de «ok»', async () => {
    stubFetch(() => Promise.resolve(jsonResponse({ status: 'degraded' })));

    render(<App />);

    expect(await screen.findByRole('alert')).toHaveTextContent(texts.disconnected);
    expect(screen.getByRole('button', { name: texts.retry })).toBeVisible();
    expect(screen.queryByText(texts.connected)).not.toBeInTheDocument();
  });

  it('avisa cuando el servidor responde 200 con un cuerpo que no es JSON', async () => {
    stubFetch(() =>
      Promise.resolve(
        new Response('<html>ok</html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        }),
      ),
    );

    render(<App />);

    expect(await screen.findByRole('alert')).toHaveTextContent(texts.disconnected);
    expect(screen.getByRole('button', { name: texts.retry })).toBeVisible();
    expect(screen.queryByText(texts.connected)).not.toBeInTheDocument();
  });

  it('devuelve el foco a «Reintentar» cuando el reintento vuelve a fallar', async () => {
    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')));
    const user = userEvent.setup();

    render(<App />);

    const retryButton = await screen.findByRole('button', { name: texts.retry });
    await user.tab();
    expect(retryButton).toHaveFocus();

    await user.keyboard('{Enter}');

    await waitFor(() => {
      expect(screen.getByRole('button', { name: texts.retry })).toHaveFocus();
    });
  });

  it('mantiene un único estado vivo montado y vacío mientras se muestra el aviso', async () => {
    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')));

    render(<App />);

    expect(await screen.findByRole('alert')).toHaveTextContent(texts.disconnected);
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('mueve el foco al mismo estado vivo cuando el reintento tiene éxito', async () => {
    const fetchMock = stubFetch(() => Promise.resolve(jsonResponse({ status: 'ok' })));
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const user = userEvent.setup();

    render(<App />);

    const status = await screen.findByRole('status');
    expect(status.textContent).toBe('');

    await user.click(await screen.findByRole('button', { name: texts.retry }));

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(texts.connected);
    });
    expect(screen.getByRole('status')).toBe(status);
    expect(status).toHaveAttribute('tabindex', '-1');
    expect(status).toHaveFocus();
  });

  it('marca el estado vacío mientras no hay conexión y lo saca de esa clase al conectar', async () => {
    const fetchMock = stubFetch(() => Promise.resolve(jsonResponse({ status: 'ok' })));
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const user = userEvent.setup();

    render(<App />);

    const status = await screen.findByRole('status');
    expect(status.textContent).toBe('');
    expect(status).toHaveClass('status-empty');

    await user.click(await screen.findByRole('button', { name: texts.retry }));

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(texts.connected);
    });
    expect(screen.getByRole('status')).not.toHaveClass('status-empty');
  });

  it('enfoca el estado mientras dice «Conectando…» y sigue ahí al conectar', async () => {
    let resolveFetch: (response: Response) => void = () => undefined;
    const pending = new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    });
    const fetchMock = stubFetch(() => pending);
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const user = userEvent.setup();

    render(<App />);

    await user.click(await screen.findByRole('button', { name: texts.retry }));

    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent(texts.checking);
    expect(status).toHaveFocus();

    resolveFetch(jsonResponse({ status: 'ok' }));

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(texts.connected);
    });
    expect(status).toHaveFocus();
  });

  it('enfoca el estado durante «Conectando…» y vuelve a «Reintentar» si falla', async () => {
    let rejectFetch: (error: Error) => void = () => undefined;
    const pending = new Promise<Response>((_resolve, reject) => {
      rejectFetch = reject;
    });
    const fetchMock = stubFetch(() => pending);
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const user = userEvent.setup();

    render(<App />);

    await user.click(await screen.findByRole('button', { name: texts.retry }));

    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent(texts.checking);
    expect(status).toHaveFocus();

    rejectFetch(new TypeError('Failed to fetch'));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: texts.retry })).toHaveFocus();
    });
  });

  it('«Reintentar» vuelve a consultar y muestra «Conectado con el servidor» sin aviso', async () => {
    const fetchMock = stubFetch(() => Promise.resolve(jsonResponse({ status: 'ok' })));
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const user = userEvent.setup();

    render(<App />);

    await user.click(await screen.findByRole('button', { name: texts.retry }));

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(texts.connected);
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: texts.retry })).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([
      '/api/health',
      '/api/health',
      '/api/session',
    ]);
  });
});

describe('App con la cuenta y la sesión', () => {
  it('sin cuenta muestra el formulario «Crear la cuenta» bajo la línea de estado', async () => {
    stubServer();

    render(<App />);

    expect(await screen.findByRole('heading', { name: texts.createAccountHeading })).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent(texts.connected);
    expect(screen.getByRole('button', { name: texts.createAccountButton })).toBeVisible();
    expect(screen.queryByRole('heading', { name: texts.signInHeading })).not.toBeInTheDocument();
  });

  it('con cuenta y sin sesión muestra «Iniciar sesión» con sus campos y botones, sin el formulario de crear cuenta', async () => {
    stubServer({
      session: () => Promise.resolve(jsonResponse({ accountExists: true, username: null })),
    });

    render(<App />);

    expect(await screen.findByRole('heading', { name: texts.signInHeading })).toBeVisible();
    expect(screen.getByLabelText(texts.usernameLabel)).toBeVisible();
    expect(screen.getByLabelText(texts.passwordLabel)).toBeVisible();
    expect(screen.getByRole('button', { name: texts.showPassword })).toBeVisible();
    expect(screen.getByRole('button', { name: texts.signInButton })).toBeVisible();
    expect(
      screen.queryByRole('heading', { name: texts.createAccountHeading }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(texts.connected);
  });

  it('con sesión muestra «Sesión iniciada como <usuario>» sin enfocarlo en la carga', async () => {
    stubServer({
      session: () => Promise.resolve(jsonResponse({ accountExists: true, username: 'ana' })),
    });

    render(<App />);

    const result = await screen.findByText('Sesión iniciada como ana');
    expect(result).toBeVisible();
    expect(result).toHaveClass('screen-text');
    expect(result).toHaveAttribute('tabindex', '-1');
    expect(result).not.toHaveFocus();
    expect(
      screen.queryByRole('button', { name: texts.createAccountButton }),
    ).not.toBeInTheDocument();
  });

  it('al iniciar sesión muestra «Sesión iniciada como <usuario>» y mueve el foco al resultado', async () => {
    stubServer({
      session: () => Promise.resolve(jsonResponse({ accountExists: true, username: null })),
      signIn: () => Promise.resolve(jsonResponse({ username: 'keylor' }, 200)),
    });
    const user = userEvent.setup();

    render(<App />);

    await user.type(await screen.findByLabelText(texts.usernameLabel), 'Keylor');
    await user.type(screen.getByLabelText(texts.passwordLabel), 'una frase larga 123');
    await user.click(screen.getByRole('button', { name: texts.signInButton }));

    const result = await screen.findByText('Sesión iniciada como keylor');
    expect(result).toHaveFocus();
    expect(screen.queryByRole('button', { name: texts.signInButton })).not.toBeInTheDocument();
  });

  it('muestra el aviso y «Reintentar» cuando la sesión falla, y el reintento repite las dos llamadas', async () => {
    const fetchMock = stubServer({ session: () => Promise.resolve(jsonResponse({}, 503)) });
    const user = userEvent.setup();

    render(<App />);

    expect(await screen.findByRole('alert')).toHaveTextContent(texts.disconnected);
    expect(
      screen.queryByRole('heading', { name: texts.createAccountHeading }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: texts.retry }));

    await waitFor(() => {
      expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([
        '/api/health',
        '/api/session',
        '/api/health',
        '/api/session',
      ]);
    });
  });

  it('muestra el aviso cuando la sesión responde con otra forma', async () => {
    stubServer({ session: () => Promise.resolve(jsonResponse({ status: 'ok' })) });

    render(<App />);

    expect(await screen.findByRole('alert')).toHaveTextContent(texts.disconnected);
  });

  it('tras crear la cuenta muestra la sesión y mueve el foco al resultado', async () => {
    stubServer({
      account: () => Promise.resolve(jsonResponse({ username: 'ana' }, 201)),
    });
    const user = userEvent.setup();

    render(<App />);

    await user.type(await screen.findByLabelText(texts.usernameLabel), 'Ana');
    await user.type(screen.getByLabelText(texts.passwordLabel), 'una frase larga y secreta');
    await user.type(screen.getByLabelText(texts.repeatPasswordLabel), 'una frase larga y secreta');
    await user.click(screen.getByRole('button', { name: texts.createAccountButton }));

    const result = await screen.findByText('Sesión iniciada como ana');
    expect(result).toHaveFocus();
    expect(
      screen.queryByRole('button', { name: texts.createAccountButton }),
    ).not.toBeInTheDocument();
  });

  it('si la cuenta ya existía al enviar muestra «Iniciar sesión» con el foco en «Usuario»', async () => {
    stubServer({
      account: () =>
        Promise.resolve(jsonResponse({ error: { code: 'account_exists', message: 'm' } }, 409)),
    });
    const user = userEvent.setup();

    render(<App />);

    await user.type(await screen.findByLabelText(texts.usernameLabel), 'Ana');
    await user.type(screen.getByLabelText(texts.passwordLabel), 'una frase larga y secreta');
    await user.type(screen.getByLabelText(texts.repeatPasswordLabel), 'una frase larga y secreta');
    await user.click(screen.getByRole('button', { name: texts.createAccountButton }));

    expect(await screen.findByRole('heading', { name: texts.signInHeading })).toBeVisible();
    await waitFor(() => {
      expect(screen.getByLabelText(texts.usernameLabel)).toHaveFocus();
    });
    expect(
      screen.queryByRole('button', { name: texts.createAccountButton }),
    ).not.toBeInTheDocument();
  });
});

describe('App, cerrar la sesión', () => {
  const signedInSession = () =>
    Promise.resolve(jsonResponse({ accountExists: true, username: 'ana' }));
  const signedOutSession = () =>
    Promise.resolve(jsonResponse({ accountExists: true, username: null }));

  it('con sesión muestra «Cerrar sesión» después de «Sesión iniciada como …»', async () => {
    stubServer({ session: signedInSession });

    render(<App />);

    const result = await screen.findByText('Sesión iniciada como ana');
    const button = screen.getByRole('button', { name: texts.signOutButton });
    expect(result.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(button).not.toHaveFocus();
  });

  it('sin sesión no hay botón «Cerrar sesión»', async () => {
    stubServer({ session: signedOutSession });

    render(<App />);

    await screen.findByRole('heading', { name: texts.signInHeading });
    expect(screen.queryByRole('button', { name: texts.signOutButton })).not.toBeInTheDocument();
  });

  it('al cerrar la sesión muestra «Iniciar sesión» vacío con el foco en «Usuario»', async () => {
    const fetchMock = stubServer({
      session: signedInSession,
      signOut: () => Promise.resolve(new Response(null, { status: 204 })),
    });
    const user = userEvent.setup();

    render(<App />);

    await user.click(await screen.findByRole('button', { name: texts.signOutButton }));

    expect(await screen.findByRole('heading', { name: texts.signInHeading })).toBeVisible();
    await waitFor(() => {
      expect(screen.getByLabelText(texts.usernameLabel)).toHaveFocus();
    });
    expect(screen.getByLabelText(texts.usernameLabel)).toHaveValue('');
    expect(screen.getByLabelText(texts.passwordLabel)).toHaveValue('');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: texts.signOutButton })).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(texts.connected);
    expect(fetchMock).toHaveBeenCalledWith('/api/session', {
      method: 'DELETE',
      credentials: 'same-origin',
    });
  });

  it('después de cerrar la sesión se puede volver a entrar', async () => {
    stubServer({
      session: signedInSession,
      signOut: () => Promise.resolve(new Response(null, { status: 204 })),
      signIn: () => Promise.resolve(jsonResponse({ username: 'ana' })),
    });
    const user = userEvent.setup();

    render(<App />);

    await user.click(await screen.findByRole('button', { name: texts.signOutButton }));
    await user.type(await screen.findByLabelText(texts.usernameLabel), 'ana');
    await user.type(screen.getByLabelText(texts.passwordLabel), 'una frase larga 123');
    await user.click(screen.getByRole('button', { name: texts.signInButton }));

    expect(await screen.findByText('Sesión iniciada como ana')).toHaveFocus();
    expect(screen.getByRole('button', { name: texts.signOutButton })).toBeVisible();
  });

  it('si no se pudo cerrar sigue con la sesión, muestra el aviso y deja el foco en el botón', async () => {
    stubServer({
      session: signedInSession,
      signOut: () => Promise.resolve(jsonResponse({}, 500)),
    });
    const user = userEvent.setup();

    render(<App />);

    const button = await screen.findByRole('button', { name: texts.signOutButton });
    await user.click(button);

    expect(await screen.findByRole('alert')).toHaveTextContent(texts.signOutFailed);
    expect(screen.getByText('Sesión iniciada como ana')).toBeVisible();
    expect(button).toHaveFocus();
  });
});

describe('App, tareas', () => {
  const signedInSession = () =>
    Promise.resolve(jsonResponse({ accountExists: true, username: 'ana' }));
  const signedOutSession = () =>
    Promise.resolve(jsonResponse({ accountExists: true, username: null }));
  const unauthorized = () =>
    Promise.resolve(jsonResponse({ error: { code: 'unauthorized' } }, 401));
  const newTaskField = () => screen.getByRole('textbox', { name: texts.newTaskLabel });

  async function signInAgain(user: ReturnType<typeof userEvent.setup>) {
    await user.type(await screen.findByLabelText(texts.usernameLabel), 'ana');
    await user.type(screen.getByLabelText(texts.passwordLabel), 'una frase larga 123');
    await user.click(screen.getByRole('button', { name: texts.signInButton }));
  }

  it('con sesión muestra el campo, el botón y «Tareas» después de «Cerrar sesión», dentro de main', async () => {
    stubServer({ session: signedInSession });

    render(<App />);

    const signOut = await screen.findByRole('button', { name: texts.signOutButton });
    const field = await screen.findByRole('textbox', { name: texts.newTaskLabel });
    expect(signOut.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('button', { name: texts.addTaskButton })).toBeVisible();
    expect(screen.getByRole('heading', { name: texts.tasksHeading })).toBeVisible();
    expect(screen.getByRole('main')).toHaveClass('page', 'page-tasks');
  });

  it('el campo y la lista del servidor se ven al cargar, sin mover el foco', async () => {
    stubServer({
      session: signedInSession,
      tasks: () => Promise.resolve(jsonResponse({ tasks: [apiTask(1, 'una')] })),
    });

    render(<App />);

    expect(await screen.findByRole('listitem')).toHaveTextContent('una');
    expect(newTaskField()).not.toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent(texts.connected);
  });

  it('sin sesión no hay campo ni lista ni se piden las tareas', async () => {
    const fetchMock = stubServer({ session: signedOutSession });

    render(<App />);

    await screen.findByRole('heading', { name: texts.signInHeading });
    expect(screen.queryByRole('textbox', { name: texts.newTaskLabel })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: texts.tasksHeading })).not.toBeInTheDocument();
    expect(screen.getByRole('main')).not.toHaveClass('page-tasks');
    expect(fetchMock).not.toHaveBeenCalledWith('/api/tasks', expect.anything());
  });

  it('hay un solo role=status con las tareas a la vista', async () => {
    stubServer({ session: signedInSession });

    render(<App />);

    await screen.findByRole('heading', { name: texts.tasksHeading });
    expect(screen.getAllByRole('status')).toHaveLength(1);
  });

  it('con la sesión perdida al agregar muestra «Iniciar sesión» con el foco en «Usuario» y el texto vuelve al entrar', async () => {
    stubServer({
      session: signedInSession,
      addTask: unauthorized,
      signIn: () => Promise.resolve(jsonResponse({ username: 'ana' })),
    });
    const user = userEvent.setup();
    render(<App />);

    await user.type(await screen.findByRole('textbox', { name: texts.newTaskLabel }), 'pendiente');
    await user.click(screen.getByRole('button', { name: texts.addTaskButton }));

    expect(await screen.findByRole('heading', { name: texts.signInHeading })).toBeVisible();
    await waitFor(() => expect(screen.getByLabelText(texts.usernameLabel)).toHaveFocus());
    expect(screen.queryByRole('textbox', { name: texts.newTaskLabel })).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await signInAgain(user);

    await screen.findByRole('heading', { name: texts.tasksHeading });
    expect(newTaskField()).toHaveValue('pendiente');
  });

  it('con la sesión perdida al cargar muestra «Iniciar sesión» sin avisos', async () => {
    stubServer({ session: signedInSession, tasks: unauthorized });

    render(<App />);

    expect(await screen.findByRole('heading', { name: texts.signInHeading })).toBeVisible();
    await waitFor(() => expect(screen.getByLabelText(texts.usernameLabel)).toHaveFocus());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('escribir en el campo no vuelve a pedir las tareas', async () => {
    const fetchMock = stubServer({ session: signedInSession });
    const user = userEvent.setup();
    render(<App />);

    await user.type(await screen.findByRole('textbox', { name: texts.newTaskLabel }), 'abc');

    const loads = fetchMock.mock.calls.filter(([url]) => String(url) === '/api/tasks');
    expect(loads).toHaveLength(1);
  });

  it('con «Cerrar sesión» el texto sin agregar se descarta', async () => {
    stubServer({
      session: signedInSession,
      signOut: () => Promise.resolve(new Response(null, { status: 204 })),
      signIn: () => Promise.resolve(jsonResponse({ username: 'ana' })),
    });
    const user = userEvent.setup();
    render(<App />);

    await user.type(await screen.findByRole('textbox', { name: texts.newTaskLabel }), 'pendiente');
    await user.click(screen.getByRole('button', { name: texts.signOutButton }));
    await signInAgain(user);

    await screen.findByRole('heading', { name: texts.tasksHeading });
    expect(newTaskField()).toHaveValue('');
  });

  describe('edición de una tarea', () => {
    const listedTasks = () =>
      Promise.resolve(jsonResponse({ tasks: [apiTask(2, 'dos'), apiTask(1, 'uno')] }));
    const signOutDone = () => Promise.resolve(new Response(null, { status: 204 }));
    const signedIn = () => Promise.resolve(jsonResponse({ username: 'ana' }));
    const taskField = () => screen.getByRole('textbox', { name: texts.editTaskLabel });

    async function startEditing(user: ReturnType<typeof userEvent.setup>) {
      const item = (await screen.findByText('uno', { selector: '.task-text' })).closest('li');
      await user.click(within(item as HTMLElement).getByRole('button', { name: texts.editTask }));
      await user.type(taskField(), ' más');
    }

    it('con la sesión perdida al guardar muestra «Iniciar sesión» y al volver la tarea sigue en edición con lo escrito', async () => {
      stubServer({
        session: signedInSession,
        tasks: listedTasks,
        saveTask: unauthorized,
        signIn: signedIn,
      });
      const user = userEvent.setup();
      render(<App />);
      await startEditing(user);

      await user.click(screen.getByRole('button', { name: texts.saveTask }));

      expect(await screen.findByRole('heading', { name: texts.signInHeading })).toBeVisible();
      await waitFor(() => expect(screen.getByLabelText(texts.usernameLabel)).toHaveFocus());
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      await signInAgain(user);

      await screen.findByRole('heading', { name: texts.tasksHeading });
      expect(await screen.findByRole('textbox', { name: texts.editTaskLabel })).toHaveValue(
        'uno más',
      );
      expect(screen.getAllByRole('textbox', { name: texts.editTaskLabel })).toHaveLength(1);
    });

    it('con «Cerrar sesión» lo escrito en edición se descarta', async () => {
      stubServer({
        session: signedInSession,
        tasks: listedTasks,
        signOut: signOutDone,
        signIn: signedIn,
      });
      const user = userEvent.setup();
      render(<App />);
      await startEditing(user);

      await user.click(screen.getByRole('button', { name: texts.signOutButton }));
      await signInAgain(user);

      await screen.findByRole('list');
      expect(screen.queryByRole('textbox', { name: texts.editTaskLabel })).not.toBeInTheDocument();
      expect(screen.getAllByRole('button', { name: texts.editTask })).toHaveLength(2);
    });

    it('guardar una tarea cambia su texto en la lista', async () => {
      stubServer({
        session: signedInSession,
        tasks: listedTasks,
        saveTask: () => Promise.resolve(jsonResponse(apiTask(1, 'uno más'))),
      });
      const user = userEvent.setup();
      render(<App />);
      await startEditing(user);

      await user.click(screen.getByRole('button', { name: texts.saveTask }));

      expect(await screen.findByText('uno más', { selector: '.task-text' })).toBeVisible();
      expect(screen.queryByRole('textbox', { name: texts.editTaskLabel })).not.toBeInTheDocument();
    });
  });

  it('agregar una tarea la muestra y deja el campo vacío', async () => {
    stubServer({
      session: signedInSession,
      addTask: () => Promise.resolve(jsonResponse(apiTask(1, 'comprar pan'), 201)),
    });
    const user = userEvent.setup();
    render(<App />);

    await user.type(
      await screen.findByRole('textbox', { name: texts.newTaskLabel }),
      'comprar pan',
    );
    await user.click(screen.getByRole('button', { name: texts.addTaskButton }));

    expect(await screen.findByRole('listitem')).toHaveTextContent('comprar pan');
    expect(newTaskField()).toHaveValue('');
    expect(newTaskField()).toHaveFocus();
  });
});

describe('App, etiquetas', () => {
  const signedInSession = () =>
    Promise.resolve(jsonResponse({ accountExists: true, username: 'ana' }));
  const signedOutSession = () =>
    Promise.resolve(jsonResponse({ accountExists: true, username: null }));
  const unauthorized = () =>
    Promise.resolve(jsonResponse({ error: { code: 'unauthorized' } }, 401));

  it('con sesión muestra la sección «Etiquetas» después de la de tareas', async () => {
    stubServer({ session: signedInSession });

    render(<App />);

    const labels = await screen.findByRole('region', { name: texts.labelsHeading });
    const tasks = screen.getByRole('heading', { name: texts.tasksHeading });
    expect(tasks.compareDocumentPosition(labels) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(await within(labels).findByText(texts.noLabels)).toBeVisible();
  });

  it('con sesión muestra las etiquetas del servidor', async () => {
    stubServer({
      session: signedInSession,
      labels: () => Promise.resolve(jsonResponse({ labels: [apiLabel(1, 'Casa', 'blue')] })),
    });

    render(<App />);

    const labels = await screen.findByRole('region', { name: texts.labelsHeading });
    expect(await within(labels).findByRole('listitem')).toHaveTextContent('Casa');
  });

  it('sin sesión no hay sección ni se piden las etiquetas', async () => {
    const fetchMock = stubServer({ session: signedOutSession });

    render(<App />);

    await screen.findByRole('heading', { name: texts.signInHeading });
    expect(screen.queryByRole('region', { name: texts.labelsHeading })).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith('/api/labels', expect.anything());
  });

  it('con la sesión perdida al cargar las etiquetas vuelve a «Iniciar sesión» sin avisos', async () => {
    stubServer({ session: signedInSession, labels: unauthorized });

    render(<App />);

    expect(await screen.findByRole('heading', { name: texts.signInHeading })).toBeVisible();
    expect(screen.queryByRole('region', { name: texts.labelsHeading })).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('con la sesión perdida al crear vuelve a «Iniciar sesión»', async () => {
    stubServer({ session: signedInSession, createLabel: unauthorized });
    const user = userEvent.setup();
    render(<App />);

    await user.type(await screen.findByRole('textbox', { name: texts.newLabelLabel }), 'Casa');
    await user.click(screen.getByRole('button', { name: texts.createLabelButton }));

    expect(await screen.findByRole('heading', { name: texts.signInHeading })).toBeVisible();
    expect(screen.queryByRole('region', { name: texts.labelsHeading })).not.toBeInTheDocument();
  });
});
