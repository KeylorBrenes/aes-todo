import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TaskPanel } from './TaskPanel';
import { texts } from './i18n/es';
import { jsonResponse } from './test/responses';

type Handler = () => Promise<Response>;
type Routes = { get: Handler[]; post?: Handler[] };

const listed = (...tasks: Array<{ id: number; text: string }>): Handler => {
  return () => Promise.resolve(jsonResponse({ tasks }));
};
const created = (id: number, text: string): Handler => {
  return () => Promise.resolve(jsonResponse({ id, text }, 201));
};
const serverError: Handler = () => Promise.resolve(jsonResponse({ error: { code: 'internal' } }, 500));
const unauthorized: Handler = () =>
  Promise.resolve(jsonResponse({ error: { code: 'unauthorized' } }, 401));

/** Servidor simulado: cada método de `/api/tasks` consume su propia cola de respuestas. */
function stubTasksApi(routes: Routes) {
  const queues = { GET: [...routes.get], POST: [...(routes.post ?? [])] };
  const mock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const method = init?.method === 'POST' ? 'POST' : 'GET';
    const handler = String(input) === '/api/tasks' ? queues[method].shift() : undefined;

    return handler ? handler() : Promise.reject(new Error(`Llamada no simulada: ${method}`));
  });
  vi.stubGlobal('fetch', mock);
  return mock;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderPanel(initialDraft = '') {
  const onSessionLost = vi.fn();

  function Host() {
    const [draft, setDraft] = useState(initialDraft);

    return <TaskPanel draft={draft} onDraftChange={setDraft} onSessionLost={onSessionLost} />;
  }

  render(<Host />);

  return { onSessionLost };
}

const field = () => screen.getByRole('textbox', { name: texts.newTaskLabel });
const addButton = () => screen.getByRole('button', { name: texts.addTaskButton });
const items = () => screen.queryAllByRole('listitem').map((item) => item.textContent);

describe('TaskPanel', () => {
  it('muestra el formulario, el encabezado «Tareas» y la lista en el orden recibido', async () => {
    stubTasksApi({ get: [listed({ id: 2, text: 'segunda' }, { id: 1, text: 'primera' })] });

    renderPanel();

    expect(await screen.findByRole('list', { name: texts.tasksHeading })).toBeInTheDocument();
    expect(items()).toEqual(['segunda', 'primera']);
    expect(screen.getByRole('heading', { name: texts.tasksHeading, level: 2 })).toBeVisible();
    expect(field()).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('la sección es .tasks, con el formulario encima del encabezado', async () => {
    stubTasksApi({ get: [listed()] });

    renderPanel();

    const heading = screen.getByRole('heading', { name: texts.tasksHeading });
    expect(heading.closest('section')).toHaveClass('tasks');
    expect(
      field().compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('sin tareas no hay lista y el encabezado sigue', async () => {
    const fetchMock = stubTasksApi({ get: [listed()] });

    renderPanel();

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: texts.tasksHeading })).toBeVisible();
  });

  it('conserva las líneas del texto de una tarea', async () => {
    stubTasksApi({ get: [listed({ id: 1, text: 'uno\ndos' })] });

    renderPanel();

    expect((await screen.findByRole('listitem')).textContent).toBe('uno\ndos');
  });

  it('al agregar, la tarea queda primera y el campo vacío', async () => {
    stubTasksApi({
      get: [listed({ id: 1, text: 'vieja' })],
      post: [created(2, 'nueva')],
    });
    const user = userEvent.setup();
    renderPanel();
    await screen.findByRole('list');

    await user.type(field(), 'nueva');
    await user.click(addButton());

    await waitFor(() => expect(items()).toEqual(['nueva', 'vieja']));
    expect(field()).toHaveValue('');
  });

  it('no agrega la tarea a la lista antes de que el servidor responda', async () => {
    let finish: (response: Response) => void = () => undefined;
    const pending = new Promise<Response>((resolve) => {
      finish = resolve;
    });
    stubTasksApi({ get: [listed()], post: [() => pending] });
    const user = userEvent.setup();
    renderPanel('en espera');

    await user.click(addButton());

    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    finish(jsonResponse({ id: 1, text: 'en espera' }, 201));
    expect(await screen.findByRole('listitem')).toHaveTextContent('en espera');
  });

  it('un fallo al agregar muestra el aviso, no agrega nada y conserva el texto', async () => {
    stubTasksApi({ get: [listed()], post: [serverError] });
    const user = userEvent.setup();
    renderPanel('pendiente');

    await user.click(addButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(texts.addTaskFailed);
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(field()).toHaveValue('pendiente');
  });

  it('un 401 al agregar avisa de la sesión perdida y conserva el texto', async () => {
    stubTasksApi({ get: [listed()], post: [unauthorized] });
    const user = userEvent.setup();
    const { onSessionLost } = renderPanel('pendiente');

    await user.click(addButton());

    await waitFor(() => expect(onSessionLost).toHaveBeenCalledTimes(1));
    expect(field()).toHaveValue('pendiente');
  });

  it('un 401 al cargar avisa de la sesión perdida, sin avisos', async () => {
    stubTasksApi({ get: [unauthorized] });

    const { onSessionLost } = renderPanel();

    await waitFor(() => expect(onSessionLost).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: texts.retry })).not.toBeInTheDocument();
  });

  describe('fallo al cargar', () => {
    it('muestra el aviso, «Reintentar» fuera del aviso, y deja agregar', async () => {
      stubTasksApi({ get: [serverError], post: [created(1, 'a')] });
      const user = userEvent.setup();
      renderPanel('a');

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(texts.loadTasksFailed);
      expect(alert.querySelector('button')).toBeNull();
      const retry = screen.getByRole('button', { name: texts.retry });
      expect(retry).toHaveClass('secondary-button');
      expect(alert).not.toContainElement(retry);

      await user.click(addButton());

      expect(await screen.findByRole('listitem')).toHaveTextContent('a');
      expect(screen.getByRole('alert')).toHaveTextContent(texts.loadTasksFailed);
    });

    it('con la red caída también muestra el aviso', async () => {
      stubTasksApi({ get: [() => Promise.reject(new TypeError('Failed to fetch'))] });

      renderPanel();

      expect(await screen.findByRole('alert')).toHaveTextContent(texts.loadTasksFailed);
    });

    it('«Reintentar» con éxito quita aviso y botón, muestra todas las tareas y enfoca el encabezado', async () => {
      stubTasksApi({
        get: [serverError, listed({ id: 1, text: 'guardada' })],
      });
      const user = userEvent.setup();
      renderPanel();
      await screen.findByRole('alert');

      await user.click(screen.getByRole('button', { name: texts.retry }));

      await waitFor(() => expect(items()).toEqual(['guardada']));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: texts.retry })).not.toBeInTheDocument();
      const heading = screen.getByRole('heading', { name: texts.tasksHeading });
      expect(heading).toHaveFocus();
      expect(heading).toHaveAttribute('tabindex', '-1');
    });

    it('«Reintentar» en curso se queda en el botón, sin el texto del aviso, y una segunda pulsación no repite la petición', async () => {
      let finish: (response: Response) => void = () => undefined;
      const pending = new Promise<Response>((resolve) => {
        finish = resolve;
      });
      const fetchMock = stubTasksApi({ get: [serverError, () => pending] });
      const user = userEvent.setup();
      renderPanel();
      await screen.findByRole('alert');
      const retry = screen.getByRole('button', { name: texts.retry });

      await user.dblClick(retry);

      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(retry).toBeInTheDocument();
      expect(retry).toHaveFocus();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      finish(jsonResponse({ tasks: [] }));
      await waitFor(() => expect(screen.queryByRole('button', { name: texts.retry })).toBeNull());
    });

    it('«Reintentar» que falla vuelve a montar el aviso y deja el foco en el botón', async () => {
      stubTasksApi({ get: [serverError, serverError] });
      const user = userEvent.setup();
      renderPanel();
      await screen.findByRole('alert');
      const retry = screen.getByRole('button', { name: texts.retry });

      await user.click(retry);

      expect(await screen.findByRole('alert')).toHaveTextContent(texts.loadTasksFailed);
      expect(retry).toHaveFocus();
    });

    it('«Reintentar» con un 401 avisa de la sesión perdida', async () => {
      stubTasksApi({ get: [serverError, unauthorized] });
      const user = userEvent.setup();
      const { onSessionLost } = renderPanel();
      await screen.findByRole('alert');

      await user.click(screen.getByRole('button', { name: texts.retry }));

      await waitFor(() => expect(onSessionLost).toHaveBeenCalledTimes(1));
    });
  });

  describe('tareas agregadas mientras carga', () => {
    function stubSlowLoad(post: Handler[]) {
      let finish: (response: Response) => void = () => undefined;
      const pending = new Promise<Response>((resolve) => {
        finish = resolve;
      });
      stubTasksApi({ get: [() => pending], post });
      return finish;
    }

    it('no se pierde: queda antes de las de la respuesta', async () => {
      const finish = stubSlowLoad([created(3, 'local')]);
      const user = userEvent.setup();
      renderPanel('local');

      await user.click(addButton());
      await screen.findByRole('listitem');
      finish(jsonResponse({ tasks: [{ id: 2, text: 'b' }, { id: 1, text: 'a' }] }));

      await waitFor(() => expect(items()).toEqual(['local', 'b', 'a']));
    });

    it('no se duplica si la respuesta ya la trae', async () => {
      const finish = stubSlowLoad([created(2, 'dos')]);
      const user = userEvent.setup();
      renderPanel('dos');

      await user.click(addButton());
      await screen.findByRole('listitem');
      finish(jsonResponse({ tasks: [{ id: 2, text: 'dos' }, { id: 1, text: 'uno' }] }));

      await waitFor(() => expect(items()).toEqual(['dos', 'uno']));
    });

    it('si la carga falla, la tarea agregada se ve y el aviso sigue hasta «Reintentar»', async () => {
      stubTasksApi({
        get: [serverError, listed({ id: 5, text: 'cinco' }, { id: 1, text: 'uno' })],
        post: [created(5, 'cinco')],
      });
      const user = userEvent.setup();
      renderPanel('cinco');
      await screen.findByRole('alert');

      await user.click(addButton());
      await waitFor(() => expect(items()).toEqual(['cinco']));
      expect(screen.getByRole('alert')).toHaveTextContent(texts.loadTasksFailed);
      await user.click(screen.getByRole('button', { name: texts.retry }));

      await waitFor(() => expect(items()).toEqual(['cinco', 'uno']));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  it('no actualiza nada si se desmonta antes de que responda la carga', async () => {
    let finish: (response: Response) => void = () => undefined;
    const pending = new Promise<Response>((resolve) => {
      finish = resolve;
    });
    stubTasksApi({ get: [() => pending] });
    const { onSessionLost } = renderPanel();

    cleanup();
    finish(jsonResponse({ error: { code: 'unauthorized' } }, 401));
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(onSessionLost).not.toHaveBeenCalled();
  });
});
