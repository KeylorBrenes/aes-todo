import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TaskPanel } from './TaskPanel';
import { texts } from './i18n/es';
import {
  apiTask,
  createdTask,
  jsonResponse,
  serverError,
  START_DATE,
  startedTask,
  TASK_DATE,
  unauthorized,
  type ResponseHandler,
} from './test/responses';

type Routes = { get: ResponseHandler[]; post?: ResponseHandler[]; start?: ResponseHandler[] };

const listed = (...tasks: Array<ReturnType<typeof apiTask>>): ResponseHandler => {
  return () => Promise.resolve(jsonResponse({ tasks }));
};

/** Servidor simulado: cada método de `/api/tasks` consume su propia cola de respuestas. */
function stubTasksApi(routes: Routes) {
  const queues = {
    GET: [...routes.get],
    POST: [...(routes.post ?? [])],
    START: [...(routes.start ?? [])],
  };
  const mock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const method = init?.method === 'POST' ? 'POST' : 'GET';
    const url = String(input);
    const queue = /^\/api\/tasks\/\d+\/start$/.test(url) ? queues.START : queues[method];
    const handler = url === '/api/tasks' || queue === queues.START ? queue.shift() : undefined;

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
const items = () =>
  screen.queryAllByRole('listitem').map((item) => item.querySelector('.task-text')?.textContent);

describe('TaskPanel', () => {
  it('muestra el formulario, el encabezado «Tareas» y la lista en el orden recibido', async () => {
    stubTasksApi({ get: [listed(apiTask(2, 'segunda'), apiTask(1, 'primera'))] });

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

  describe('lista vacía', () => {
    const emptyText = () => screen.queryByText(texts.noTasks);

    it('con la carga terminada y sin tareas dice «No hay tareas pendientes.» después del encabezado', async () => {
      stubTasksApi({ get: [listed()] });

      renderPanel();

      const message = await screen.findByText('No hay tareas pendientes.');
      expect(message).toHaveClass('empty-text');
      expect(message).not.toHaveAttribute('role');
      expect(message).not.toHaveAttribute('aria-live');
      expect(message.closest('[aria-live], [role="status"], [role="alert"]')).toBeNull();
      const heading = screen.getByRole('heading', { name: texts.tasksHeading });
      expect(
        heading.compareDocumentPosition(message) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(screen.queryByRole('list')).not.toBeInTheDocument();
    });

    it('mientras carga no aparece', async () => {
      stubTasksApi({ get: [() => new Promise<Response>(() => undefined)] });

      renderPanel();

      await screen.findByRole('heading', { name: texts.tasksHeading });
      expect(emptyText()).not.toBeInTheDocument();
    });

    it('con tareas no aparece', async () => {
      stubTasksApi({ get: [listed(apiTask(1, 'una'))] });

      renderPanel();

      await screen.findByRole('list');
      expect(emptyText()).not.toBeInTheDocument();
    });

    it('si la carga falla no aparece, ni mientras se reintenta', async () => {
      let finish: (response: Response) => void = () => undefined;
      const pending = new Promise<Response>((resolve) => {
        finish = resolve;
      });
      stubTasksApi({ get: [serverError, () => pending] });
      const user = userEvent.setup();
      renderPanel();
      await screen.findByRole('alert');
      expect(emptyText()).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: texts.retry }));

      expect(emptyText()).not.toBeInTheDocument();
      finish(jsonResponse({ tasks: [] }));
      expect(await screen.findByText(texts.noTasks)).toBeInTheDocument();
    });

    it('al agregar la primera tarea desaparece en el mismo render', async () => {
      stubTasksApi({ get: [listed()], post: [createdTask(1, 'primera')] });
      const user = userEvent.setup();
      renderPanel('primera');
      await screen.findByText(texts.noTasks);

      await user.click(addButton());

      await waitFor(() => expect(items()).toEqual(['primera']));
      expect(emptyText()).not.toBeInTheDocument();
    });

    it('si falla agregar sigue, junto al aviso', async () => {
      stubTasksApi({ get: [listed()], post: [serverError] });
      const user = userEvent.setup();
      renderPanel('pendiente');
      await screen.findByText(texts.noTasks);

      await user.click(addButton());

      expect(await screen.findByRole('alert')).toHaveTextContent(texts.addTaskFailed);
      expect(emptyText()).toBeInTheDocument();
    });

    it('«Reintentar» que carga una lista vacía la muestra y lleva el foco al encabezado', async () => {
      stubTasksApi({ get: [serverError, listed()] });
      const user = userEvent.setup();
      renderPanel();
      await screen.findByRole('alert');

      await user.click(screen.getByRole('button', { name: texts.retry }));

      expect(await screen.findByText(texts.noTasks)).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: texts.tasksHeading })).toHaveFocus();
    });
  });

  it('conserva las líneas del texto de una tarea', async () => {
    stubTasksApi({ get: [listed(apiTask(1, 'uno\ndos'))] });

    renderPanel();

    await screen.findByRole('listitem');
    expect(items()).toEqual(['uno\ndos']);
  });

  it('cada tarea muestra su fecha de creación en un <time> con el instante en datetime', async () => {
    const older = '2026-12-07T08:05:00.000Z';
    stubTasksApi({
      get: [listed(apiTask(2, 'segunda', TASK_DATE), apiTask(1, 'primera', older))],
    });

    renderPanel();

    const times = (await screen.findAllByRole('listitem')).map((item) =>
      item.querySelector('time'),
    );
    expect(times.map((time) => time?.getAttribute('datetime'))).toEqual([TASK_DATE, older]);
    expect(times.map((time) => time?.textContent)).toEqual([
      texts.taskCreated(TASK_DATE),
      texts.taskCreated(older),
    ]);
    expect(times[0]).toHaveClass('task-meta');
    expect(times[0]?.textContent).toMatch(/^Creada el \d{1,2} [a-z]{3,4} \d{4}, \d{2}:\d{2}$/);
  });

  it('el texto va antes que la fecha dentro de la misma tarea', async () => {
    stubTasksApi({ get: [listed(apiTask(1, 'uno'))] });

    renderPanel();

    const item = await screen.findByRole('listitem');
    const text = item.querySelector('.task-text');
    const time = item.querySelector('time');
    expect(text?.tagName).toBe('P');
    expect(
      text && time && text.compareDocumentPosition(time) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('al agregar, la tarea queda primera y el campo vacío', async () => {
    stubTasksApi({
      get: [listed(apiTask(1, 'vieja'))],
      post: [createdTask(2, 'nueva', '2026-12-09T01:02:03.004Z')],
    });
    const user = userEvent.setup();
    renderPanel();
    await screen.findByRole('list');

    await user.type(field(), 'nueva');
    await user.click(addButton());

    await waitFor(() => expect(items()).toEqual(['nueva', 'vieja']));
    expect(field()).toHaveValue('');
    const [first] = screen.getAllByRole('listitem');
    const added = within(first as HTMLElement).getByText(/^Creada el/);
    expect(added).toHaveAttribute('datetime', '2026-12-09T01:02:03.004Z');
    expect(added).toHaveTextContent(texts.taskCreated('2026-12-09T01:02:03.004Z'));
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
    finish(jsonResponse(apiTask(1, 'en espera'), 201));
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
      stubTasksApi({ get: [serverError], post: [createdTask(1, 'a')] });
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
        get: [serverError, listed(apiTask(1, 'guardada'))],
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
    function stubSlowLoad(post: ResponseHandler[]) {
      let finish: (response: Response) => void = () => undefined;
      const pending = new Promise<Response>((resolve) => {
        finish = resolve;
      });
      stubTasksApi({ get: [() => pending], post });
      return finish;
    }

    it('no se pierde: queda antes de las de la respuesta', async () => {
      const finish = stubSlowLoad([createdTask(3, 'local')]);
      const user = userEvent.setup();
      renderPanel('local');

      await user.click(addButton());
      await screen.findByRole('listitem');
      finish(
        jsonResponse({
          tasks: [apiTask(2, 'b'), apiTask(1, 'a')],
        }),
      );

      await waitFor(() => expect(items()).toEqual(['local', 'b', 'a']));
    });

    it('no se duplica si la respuesta ya la trae', async () => {
      const finish = stubSlowLoad([createdTask(2, 'dos')]);
      const user = userEvent.setup();
      renderPanel('dos');

      await user.click(addButton());
      await screen.findByRole('listitem');
      finish(
        jsonResponse({
          tasks: [apiTask(2, 'dos'), apiTask(1, 'uno')],
        }),
      );

      await waitFor(() => expect(items()).toEqual(['dos', 'uno']));
    });

    it('si la carga falla, la tarea agregada se ve y el aviso sigue hasta «Reintentar»', async () => {
      stubTasksApi({
        get: [serverError, listed(apiTask(5, 'cinco'), apiTask(1, 'uno'))],
        post: [createdTask(5, 'cinco')],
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

  describe('iniciar una tarea', () => {
    const startButton = (text: string) =>
      screen.getByRole('button', { name: texts.startTaskLabel(text) });

    it('cada tarea sin iniciar tiene su botón y la iniciada no', async () => {
      stubTasksApi({
        get: [listed(apiTask(2, 'segunda'), apiTask(1, 'primera', TASK_DATE, START_DATE))],
      });

      renderPanel();

      await screen.findByRole('list');
      expect(screen.getAllByRole('button', { name: /^Iniciar: / })).toHaveLength(1);
      expect(startButton('segunda')).toBeVisible();
      expect(screen.getByText(texts.taskStarted(START_DATE))).toBeVisible();
    });

    it('iniciar una tarea la reemplaza en su lugar y las demás no cambian', async () => {
      stubTasksApi({
        get: [listed(apiTask(3, 'tres'), apiTask(2, 'dos'), apiTask(1, 'uno'))],
        start: [startedTask(2, 'dos')],
      });
      const user = userEvent.setup();
      renderPanel();
      await screen.findByRole('list');

      await user.click(startButton('dos'));

      const line = await screen.findByText(texts.taskStarted(START_DATE));
      expect(line).toHaveFocus();
      expect(items()).toEqual(['tres', 'dos', 'uno']);
      expect(screen.getAllByText(/^Iniciada el/)).toHaveLength(1);
      expect(startButton('tres')).toBeInTheDocument();
      expect(startButton('uno')).toBeInTheDocument();
    });

    it('un fallo al iniciar avisa dentro de esa tarea y las demás siguen igual', async () => {
      stubTasksApi({
        get: [listed(apiTask(2, 'dos'), apiTask(1, 'uno'))],
        start: [() => Promise.resolve(jsonResponse({ error: { code: 'not_found' } }, 404))],
      });
      const user = userEvent.setup();
      renderPanel();
      await screen.findByRole('list');

      await user.click(startButton('dos'));

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(texts.startTaskFailed);
      expect(alert.closest('li')).toHaveTextContent('dos');
      expect(items()).toEqual(['dos', 'uno']);
      expect(startButton('dos')).toHaveFocus();
    });

    it('un 401 al iniciar avisa de la sesión perdida', async () => {
      stubTasksApi({ get: [listed(apiTask(1, 'uno'))], start: [unauthorized] });
      const user = userEvent.setup();
      const { onSessionLost } = renderPanel();
      await screen.findByRole('list');

      await user.click(startButton('uno'));

      await waitFor(() => expect(onSessionLost).toHaveBeenCalledTimes(1));
    });

    it('si la carga llega mientras una tarea se inicia, la tarea conserva su estado', async () => {
      let finishList: (response: Response) => void = () => undefined;
      const slowList = new Promise<Response>((resolve) => {
        finishList = resolve;
      });
      let finishStart: (response: Response) => void = () => undefined;
      const slowStart = new Promise<Response>((resolve) => {
        finishStart = resolve;
      });
      stubTasksApi({
        get: [() => slowList],
        post: [createdTask(2, 'nueva')],
        start: [() => slowStart],
      });
      const user = userEvent.setup();
      renderPanel('nueva');
      await user.click(addButton());
      await waitFor(() => expect(items()).toEqual(['nueva']));
      await user.click(startButton('nueva'));

      finishList(jsonResponse({ tasks: [apiTask(1, 'vieja')] }));
      await waitFor(() => expect(items()).toEqual(['nueva', 'vieja']));

      expect(screen.getByRole('button', { name: 'Iniciando…: nueva' })).toBeInTheDocument();
      finishStart(jsonResponse(apiTask(2, 'nueva', TASK_DATE, START_DATE)));
      expect(await screen.findByText(texts.taskStarted(START_DATE))).toHaveFocus();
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
