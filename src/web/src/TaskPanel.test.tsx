import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TaskPanel } from './TaskPanel';
import { texts } from './i18n/es';
import { stubDialog } from './test/dialog';
import {
  apiTask,
  COMPLETE_DATE,
  completedTask,
  restoredTask,
  createdTask,
  deletedTask,
  jsonResponse,
  savedTask,
  serverError,
  START_DATE,
  startedTask,
  TASK_DATE,
  unauthorized,
  unstartedTask,
  type ResponseHandler,
} from './test/responses';

type Routes = {
  get: ResponseHandler[];
  post?: ResponseHandler[];
  start?: ResponseHandler[];
  unstart?: ResponseHandler[];
  complete?: ResponseHandler[];
  delete?: ResponseHandler[];
  restore?: ResponseHandler[];
  patch?: ResponseHandler[];
};

const listed = (...tasks: Array<ReturnType<typeof apiTask>>): ResponseHandler => {
  return () => Promise.resolve(jsonResponse({ tasks }));
};

/** Servidor simulado: cada método de `/api/tasks` consume su propia cola de respuestas. */
function stubTasksApi(routes: Routes) {
  const queues = {
    GET: [...routes.get],
    POST: [...(routes.post ?? [])],
    START: [...(routes.start ?? [])],
    UNSTART: [...(routes.unstart ?? [])],
    COMPLETE: [...(routes.complete ?? [])],
    DELETE: [...(routes.delete ?? [])],
    RESTORE: [...(routes.restore ?? [])],
    PATCH: [...(routes.patch ?? [])],
  };
  const mock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const method = init?.method === 'POST' || init?.method === 'PATCH' ? init.method : 'GET';
    const url = String(input);
    let queue: ResponseHandler[] | undefined;

    if (/^\/api\/tasks\/\d+\/start$/.test(url)) {
      queue = queues.START;
    } else if (/^\/api\/tasks\/\d+\/unstart$/.test(url)) {
      queue = queues.UNSTART;
    } else if (/^\/api\/tasks\/\d+\/complete$/.test(url)) {
      queue = queues.COMPLETE;
    } else if (/^\/api\/tasks\/\d+\/restore$/.test(url)) {
      queue = queues.RESTORE;
    } else if (/^\/api\/tasks\/\d+\/delete$/.test(url)) {
      queue = queues.DELETE;
    } else if (/^\/api\/tasks\/\d+$/.test(url) && method === 'PATCH') {
      queue = queues.PATCH;
    } else if (url === '/api/tasks' && method !== 'PATCH') {
      queue = queues[method];
    }

    const handler = queue?.shift();

    return handler ? handler() : Promise.reject(new Error(`Llamada no simulada: ${method}`));
  });
  vi.stubGlobal('fetch', mock);
  return mock;
}

let restoreDialog: () => void;

beforeEach(() => {
  restoreDialog = stubDialog();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  restoreDialog();
});

function renderPanel(initialDraft = '') {
  const onSessionLost = vi.fn();

  function Host() {
    const [draft, setDraft] = useState(initialDraft);
    const [edits, setEdits] = useState<ReadonlyMap<number, string>>(new Map());

    function changeEdit(id: number, text: string | null) {
      setEdits((current) => {
        const next = new Map(current);
        if (text === null) {
          next.delete(id);
        } else {
          next.set(id, text);
        }
        return next;
      });
    }

    return (
      <TaskPanel
        draft={draft}
        onDraftChange={setDraft}
        edits={edits}
        onEditChange={changeEdit}
        onSessionLost={onSessionLost}
      />
    );
  }

  render(<Host />);

  return { onSessionLost };
}

const field = () => screen.getByRole('textbox', { name: texts.newTaskLabel });
const addButton = () => screen.getByRole('button', { name: texts.addTaskButton });
const undoNoticeButton = () => document.getElementById('deleted-notice-undo');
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

  describe('completar una tarea', () => {
    const completeButton = (text: string) =>
      screen.getByRole('button', { name: texts.completeTaskLabel(text) });
    const completedList = () => screen.getByRole('list', { name: texts.completedHeading });
    const pendingList = () => screen.getByRole('list', { name: texts.tasksHeading });

    it('cada pendiente tiene su botón y las completadas, ninguno', async () => {
      stubTasksApi({
        get: [
          listed(
            apiTask(3, 'tres'),
            apiTask(2, 'dos', TASK_DATE, null, COMPLETE_DATE),
            apiTask(1, 'uno', TASK_DATE, START_DATE),
          ),
        ],
      });

      renderPanel();

      await screen.findByRole('list', { name: texts.tasksHeading });
      expect(screen.getAllByRole('button', { name: /^Completar: / })).toHaveLength(2);
      expect(completeButton('tres')).toBeVisible();
      expect(completeButton('uno')).toBeVisible();
    });

    it('completar mueve la tarea a «Completadas», con el foco en su «Completada el …»', async () => {
      stubTasksApi({
        get: [listed(apiTask(3, 'tres'), apiTask(2, 'dos'), apiTask(1, 'uno'))],
        complete: [completedTask(2, 'dos')],
      });
      const user = userEvent.setup();
      renderPanel();
      await screen.findByRole('list');

      await user.click(completeButton('dos'));

      const line = await screen.findByText(texts.taskCompleted(COMPLETE_DATE));
      expect(line).toHaveFocus();
      expect(within(completedList()).getByText('dos')).toHaveClass('task-text--done');
      expect(completedList()).toContainElement(line);
      expect(within(pendingList()).queryByText('dos')).not.toBeInTheDocument();
      expect(items()).toEqual(['tres', 'uno', 'dos']);
      expect(screen.getByRole('heading', { name: texts.completedHeading, level: 2 })).toHaveClass(
        'section-title',
      );
    });

    it('la sección «Completadas» va debajo de la lista de pendientes', async () => {
      stubTasksApi({
        get: [listed(apiTask(2, 'dos'), apiTask(1, 'uno', TASK_DATE, null, COMPLETE_DATE))],
      });

      renderPanel();

      await screen.findByRole('list', { name: texts.completedHeading });
      expect(
        pendingList().compareDocumentPosition(completedList()) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(
        screen
          .getByRole('heading', { name: texts.completedHeading })
          .compareDocumentPosition(completedList()) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it('las completadas van por completedAt descendente y, con la misma hora, por id descendente', async () => {
      const early = '2026-12-09T10:00:00.000Z';
      const late = '2026-12-09T12:00:00.000Z';
      stubTasksApi({
        get: [
          listed(
            apiTask(4, 'cuatro', TASK_DATE, null, early),
            apiTask(3, 'tres', TASK_DATE, null, late),
            apiTask(2, 'dos', TASK_DATE, null, early),
            apiTask(1, 'uno', TASK_DATE, null, late),
          ),
        ],
      });

      renderPanel();

      await screen.findByRole('list', { name: texts.completedHeading });
      expect(
        within(completedList())
          .getAllByRole('listitem')
          .map((item) => item.querySelector('.task-text')?.textContent),
      ).toEqual(['tres', 'uno', 'cuatro', 'dos']);
    });

    it('el orden se compara por instante y no por texto, con zonas distintas', async () => {
      stubTasksApi({
        get: [
          listed(
            apiTask(2, 'dos', TASK_DATE, null, '2026-12-09T11:30:00.000+02:00'),
            apiTask(1, 'uno', TASK_DATE, null, '2026-12-09T10:00:00.000Z'),
          ),
        ],
      });

      renderPanel();

      await screen.findByRole('list', { name: texts.completedHeading });
      expect(items()).toEqual(['uno', 'dos']);
    });

    it('las pendientes no cambian de orden al completar otra', async () => {
      stubTasksApi({
        get: [listed(apiTask(3, 'tres'), apiTask(2, 'dos'), apiTask(1, 'uno'))],
        complete: [completedTask(3, 'tres')],
      });
      const user = userEvent.setup();
      renderPanel();
      await screen.findByRole('list');

      await user.click(completeButton('tres'));
      await screen.findByText(texts.taskCompleted(COMPLETE_DATE));

      expect(
        within(pendingList())
          .getAllByRole('listitem')
          .map((item) => item.querySelector('.task-text')?.textContent),
      ).toEqual(['dos', 'uno']);
    });

    it('sin completadas no hay segundo encabezado ni segunda lista', async () => {
      stubTasksApi({ get: [listed(apiTask(1, 'uno'))] });

      renderPanel();

      await screen.findByRole('list');
      expect(screen.getAllByRole('list')).toHaveLength(1);
      expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(1);
      expect(screen.queryByText(texts.completedHeading)).not.toBeInTheDocument();
    });

    it('si todas están completadas dice «No hay tareas pendientes.» y muestra las completadas', async () => {
      stubTasksApi({ get: [listed(apiTask(1, 'uno', TASK_DATE, null, COMPLETE_DATE))] });

      renderPanel();

      expect(await screen.findByText(texts.noTasks)).toBeVisible();
      expect(screen.queryByRole('list', { name: texts.tasksHeading })).not.toBeInTheDocument();
      expect(completedList()).toBeVisible();
    });

    it('completar la última pendiente sustituye la lista por «No hay tareas pendientes.»', async () => {
      stubTasksApi({ get: [listed(apiTask(1, 'uno'))], complete: [completedTask(1, 'uno')] });
      const user = userEvent.setup();
      renderPanel();
      await screen.findByRole('list');

      await user.click(completeButton('uno'));

      expect(await screen.findByText(texts.noTasks)).toBeVisible();
      expect(screen.queryByRole('list', { name: texts.tasksHeading })).not.toBeInTheDocument();
      expect(screen.getByText(texts.taskCompleted(COMPLETE_DATE))).toHaveFocus();
    });

    it('una iniciada que se completa muestra su duración en «Completadas»', async () => {
      stubTasksApi({
        get: [listed(apiTask(1, 'uno', TASK_DATE, START_DATE))],
        complete: [completedTask(1, 'uno', COMPLETE_DATE, START_DATE)],
      });
      const user = userEvent.setup();
      renderPanel();
      await screen.findByRole('list');

      await user.click(completeButton('uno'));

      expect(await screen.findByText(texts.taskDuration(START_DATE, COMPLETE_DATE))).toBeVisible();
    });

    it('un fallo al completar avisa dentro de esa tarea y las demás siguen igual', async () => {
      stubTasksApi({
        get: [listed(apiTask(2, 'dos'), apiTask(1, 'uno'))],
        complete: [() => Promise.resolve(jsonResponse({ error: { code: 'not_found' } }, 404))],
      });
      const user = userEvent.setup();
      renderPanel();
      await screen.findByRole('list');

      await user.click(completeButton('dos'));

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(texts.completeTaskFailed);
      expect(alert.closest('li')).toHaveTextContent('dos');
      expect(items()).toEqual(['dos', 'uno']);
      expect(completeButton('dos')).toHaveFocus();
      expect(screen.queryByRole('list', { name: texts.completedHeading })).not.toBeInTheDocument();
    });

    it('un 401 al completar avisa de la sesión perdida', async () => {
      stubTasksApi({ get: [listed(apiTask(1, 'uno'))], complete: [unauthorized] });
      const user = userEvent.setup();
      const { onSessionLost } = renderPanel();
      await screen.findByRole('list');

      await user.click(completeButton('uno'));

      await waitFor(() => expect(onSessionLost).toHaveBeenCalledTimes(1));
    });
  });

  describe('editar una tarea', () => {
    const editButton = (text: string) => {
      const item = screen.getByText(text, { selector: '.task-text' }).closest('li') as HTMLElement;

      return within(item).getByRole('button', { name: texts.editTask });
    };
    const editField = (index = 0) =>
      screen.getAllByRole('textbox', { name: texts.editTaskLabel })[index] as HTMLElement;
    const saveButton = (index = 0) =>
      screen.getAllByRole('button', { name: texts.saveTask })[index] as HTMLElement;
    const liveRegion = () => document.querySelector('section.tasks > p[aria-live="polite"]');

    it('guardar reemplaza la tarea en su lugar y las demás no cambian', async () => {
      stubTasksApi({
        get: [listed(apiTask(3, 'tres'), apiTask(2, 'dos'), apiTask(1, 'uno'))],
        patch: [savedTask(2, 'dos editada')],
      });
      const user = userEvent.setup();
      renderPanel();
      await screen.findByRole('list');

      await user.click(editButton('dos'));
      await user.type(editField(), ' editada');
      await user.click(saveButton());

      await waitFor(() => expect(items()).toEqual(['tres', 'dos editada', 'uno']));
      expect(screen.queryByRole('textbox', { name: texts.editTaskLabel })).not.toBeInTheDocument();
      expect(editButton('dos editada')).toHaveFocus();
      expect(screen.getAllByRole('button', { name: texts.editTask })).toHaveLength(3);
    });

    it('guardar envía el PATCH a la tarea con el texto escrito', async () => {
      const fetchMock = stubTasksApi({
        get: [listed(apiTask(4, 'cuatro'))],
        patch: [savedTask(4, 'cuatro y más')],
      });
      const user = userEvent.setup();
      renderPanel();
      await screen.findByRole('list');

      await user.click(editButton('cuatro'));
      await user.type(editField(), ' y más');
      await user.click(saveButton());

      await waitFor(() => expect(items()).toEqual(['cuatro y más']));
      expect(fetchMock).toHaveBeenCalledWith('/api/tasks/4', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ text: 'cuatro y más' }),
      });
    });

    it('la región «Tarea guardada» está montada desde el inicio, vacía, sin role y fuera de la lista', async () => {
      stubTasksApi({ get: [listed(apiTask(1, 'uno'))] });

      renderPanel();

      await screen.findByRole('list');
      const region = liveRegion();
      expect(region).toBeInTheDocument();
      expect(region).toBeEmptyDOMElement();
      expect(region).not.toHaveAttribute('role');
      expect(screen.getByRole('list')).not.toContainElement(region as HTMLElement);
    });

    it('anuncia «Tarea guardada» al guardar y vuelve a anunciar en un segundo guardado', async () => {
      let finish: (response: Response) => void = () => undefined;
      const pending = new Promise<Response>((resolve) => {
        finish = resolve;
      });
      stubTasksApi({
        get: [listed(apiTask(1, 'uno'))],
        patch: [savedTask(1, 'dos'), () => pending],
      });
      const user = userEvent.setup();
      renderPanel();
      await screen.findByRole('list');

      await user.click(editButton('uno'));
      await user.clear(editField());
      await user.type(editField(), 'dos');
      await user.click(saveButton());
      await waitFor(() => expect(liveRegion()).toHaveTextContent(texts.taskSaved));

      await user.click(editButton('dos'));
      await user.clear(editField());
      await user.type(editField(), 'tres');
      await user.click(saveButton());
      expect(liveRegion()).toBeEmptyDOMElement();
      finish(jsonResponse(apiTask(1, 'tres')));
      await waitFor(() => expect(liveRegion()).toHaveTextContent(texts.taskSaved));
      expect(items()).toEqual(['tres']);
    });

    it('un fallo al guardar no anuncia nada, avisa en la tarjeta y conserva lo escrito', async () => {
      stubTasksApi({
        get: [listed(apiTask(2, 'dos'), apiTask(1, 'uno'))],
        patch: [serverError],
      });
      const user = userEvent.setup();
      renderPanel();
      await screen.findByRole('list');

      await user.click(editButton('uno'));
      await user.type(editField(), ' más');
      await user.click(saveButton());

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(texts.saveTaskFailed);
      expect(alert.closest('li')).toHaveTextContent('Creada el');
      expect(editField()).toHaveValue('uno más');
      expect(liveRegion()).toBeEmptyDOMElement();
    });

    it('un 401 al guardar avisa de la sesión perdida', async () => {
      stubTasksApi({ get: [listed(apiTask(1, 'uno'))], patch: [unauthorized] });
      const user = userEvent.setup();
      const { onSessionLost } = renderPanel();
      await screen.findByRole('list');

      await user.click(editButton('uno'));
      await user.type(editField(), ' más');
      await user.click(saveButton());

      await waitFor(() => expect(onSessionLost).toHaveBeenCalledTimes(1));
    });

    it('dos tareas en edición a la vez son independientes', async () => {
      stubTasksApi({
        get: [listed(apiTask(2, 'dos'), apiTask(1, 'uno'))],
        patch: [savedTask(1, 'uno editada')],
      });
      const user = userEvent.setup();
      renderPanel();
      await screen.findByRole('list');
      await user.click(editButton('dos'));
      await user.click(editButton('uno'));
      await user.type(editField(0), ' A');
      await user.type(editField(1), ' B');

      expect(editField(0)).toHaveValue('dos A');
      expect(editField(1)).toHaveValue('uno B');
      await user.clear(editField(1));
      await user.type(editField(1), 'uno editada');
      await user.click(saveButton(1));

      await waitFor(() => expect(screen.getAllByRole('textbox')).toHaveLength(2));
      expect(editField()).toHaveValue('dos A');
      expect(items()).toEqual([undefined, 'uno editada']);
      await user.click(screen.getByRole('button', { name: texts.cancelEdit }));
      expect(items()).toEqual(['dos', 'uno editada']);
    });

    it('las tareas en edición que llegan en `edits` se ven en edición con lo escrito, sin mover el foco', async () => {
      stubTasksApi({ get: [listed(apiTask(2, 'dos'), apiTask(1, 'uno'))] });
      render(
        <TaskPanel
          draft=""
          onDraftChange={vi.fn()}
          edits={new Map([[1, 'uno a medias']])}
          onEditChange={vi.fn()}
          onSessionLost={vi.fn()}
        />,
      );

      await screen.findByRole('list');

      expect(editField()).toHaveValue('uno a medias');
      expect(editField()).not.toHaveFocus();
      expect(screen.getAllByRole('button', { name: texts.editTask })).toHaveLength(1);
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

  describe('deshacer el inicio de una tarea', () => {
    const undoButton = (text: string) =>
      screen.getByRole('button', { name: texts.undoStartLabel(text) });
    const startButton = (text: string) =>
      screen.getByRole('button', { name: texts.startTaskLabel(text) });

    async function confirmUndo(user: ReturnType<typeof userEvent.setup>, text: string) {
      await user.click(undoButton(text));
      await user.click(
        within(screen.getByRole('dialog', { name: texts.undoStartTitle })).getByRole('button', {
          name: texts.undoStartConfirm,
        }),
      );
    }

    it('deshacer una de dos tareas iniciadas deja la otra con su hora y el orden igual', async () => {
      const otherStart = '2026-12-09T10:00:00.000Z';
      stubTasksApi({
        get: [
          listed(
            apiTask(2, 'dos', TASK_DATE, START_DATE),
            apiTask(1, 'uno', TASK_DATE, otherStart),
          ),
        ],
        unstart: [unstartedTask(2, 'dos')],
      });
      const user = userEvent.setup();
      renderPanel();
      await screen.findByRole('list');

      await confirmUndo(user, 'dos');

      await waitFor(() => expect(startButton('dos')).toHaveFocus());
      expect(items()).toEqual(['dos', 'uno']);
      expect(screen.getAllByText(/^Iniciada el/)).toHaveLength(1);
      expect(screen.getByText(texts.taskStarted(otherStart))).toBeInTheDocument();
      expect(undoButton('uno')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: texts.undoStartLabel('dos') })).toBeNull();
    });

    it('un fallo al deshacer avisa dentro de esa tarea y las demás siguen igual', async () => {
      stubTasksApi({
        get: [
          listed(
            apiTask(2, 'dos', TASK_DATE, START_DATE),
            apiTask(1, 'uno', TASK_DATE, START_DATE),
          ),
        ],
        unstart: [() => Promise.resolve(jsonResponse({ error: { code: 'task_completed' } }, 409))],
      });
      const user = userEvent.setup();
      renderPanel();
      await screen.findByRole('list');

      await confirmUndo(user, 'dos');

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(texts.undoStartFailed);
      expect(alert.closest('li')).toHaveTextContent('dos');
      expect(items()).toEqual(['dos', 'uno']);
      expect(screen.getAllByText(/^Iniciada el/)).toHaveLength(2);
      expect(undoButton('dos')).toHaveFocus();
    });

    it('un 401 al deshacer avisa de la sesión perdida', async () => {
      stubTasksApi({
        get: [listed(apiTask(1, 'uno', TASK_DATE, START_DATE))],
        unstart: [unauthorized],
      });
      const user = userEvent.setup();
      const { onSessionLost } = renderPanel();
      await screen.findByRole('list');

      await confirmUndo(user, 'uno');

      await waitFor(() => expect(onSessionLost).toHaveBeenCalledTimes(1));
    });
  });

  describe('eliminar una tarea', () => {
    const deleteButton = (text: string) =>
      screen.getByRole('button', { name: texts.deleteTaskLabel(text) });
    const liveRegion = () => document.querySelector('section.tasks > p[aria-live="polite"]');
    const completedAt = (hour: number) => `2026-12-09T${hour}:00:00.000Z`;

    async function confirmDelete(user: ReturnType<typeof userEvent.setup>, text: string) {
      await user.click(deleteButton(text));
      await user.click(
        within(screen.getByRole('dialog', { name: texts.deleteTaskTitle })).getByRole('button', {
          name: texts.deleteTask,
        }),
      );
    }

    it('quita la tarea eliminada sin mover las demás y deja el foco en «Deshacer» del aviso', async () => {
      stubTasksApi({
        get: [listed(apiTask(3, 'tres'), apiTask(2, 'dos'), apiTask(1, 'uno'))],
        delete: [deletedTask(2, 'dos')],
      });
      const user = userEvent.setup();
      renderPanel();
      await screen.findByRole('list');

      await confirmDelete(user, 'dos');

      await waitFor(() => expect(items()).toEqual(['tres', 'uno']));
      expect(undoNoticeButton()).toHaveFocus();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('si era la última de la sección, quita solo esa y el foco va a «Deshacer»', async () => {
      stubTasksApi({
        get: [listed(apiTask(3, 'tres'), apiTask(2, 'dos'), apiTask(1, 'uno'))],
        delete: [deletedTask(1, 'uno')],
      });
      const user = userEvent.setup();
      renderPanel();
      await screen.findByRole('list');

      await confirmDelete(user, 'uno');

      await waitFor(() => expect(items()).toEqual(['tres', 'dos']));
      expect(undoNoticeButton()).toHaveFocus();
    });

    it('si era la única, la lista queda vacía con su texto y el foco va a «Deshacer»', async () => {
      stubTasksApi({ get: [listed(apiTask(1, 'uno'))], delete: [deletedTask(1, 'uno')] });
      const user = userEvent.setup();
      renderPanel();
      await screen.findByRole('list');

      await confirmDelete(user, 'uno');

      expect(await screen.findByText(texts.noTasks)).toBeVisible();
      expect(screen.queryByRole('list')).not.toBeInTheDocument();
      expect(undoNoticeButton()).toHaveFocus();
    });

    it('una completada sale de «Completadas» sin tocar las pendientes y el foco va a «Deshacer»', async () => {
      stubTasksApi({
        get: [
          listed(
            apiTask(4, 'pendiente'),
            apiTask(3, 'c3', TASK_DATE, null, completedAt(18)),
            apiTask(2, 'c2', TASK_DATE, null, completedAt(17)),
            apiTask(1, 'c1', TASK_DATE, null, completedAt(16)),
          ),
        ],
        delete: [deletedTask(3, 'c3', null, completedAt(18))],
      });
      const user = userEvent.setup();
      renderPanel();
      await screen.findByRole('list', { name: texts.completedHeading });

      await confirmDelete(user, 'c3');

      await waitFor(() => expect(items()).toEqual(['pendiente', 'c2', 'c1']));
      expect(undoNoticeButton()).toHaveFocus();
    });

    it('la última completada hace desaparecer la sección «Completadas» y el foco va a «Deshacer»', async () => {
      stubTasksApi({
        get: [listed(apiTask(2, 'c2', TASK_DATE, null, completedAt(17)))],
        delete: [deletedTask(2, 'c2', null, completedAt(17))],
      });
      const user = userEvent.setup();
      renderPanel();
      await screen.findByRole('list', { name: texts.completedHeading });

      await confirmDelete(user, 'c2');

      await waitFor(() =>
        expect(screen.queryByRole('heading', { name: texts.completedHeading })).toBeNull(),
      );
      expect(screen.getByText(texts.noTasks)).toBeVisible();
      expect(undoNoticeButton()).toHaveFocus();
    });

    it('anuncia «Tarea eliminada.» en la región polite, también dos veces seguidas', async () => {
      let finishSecond: (response: Response) => void = () => undefined;
      stubTasksApi({
        get: [listed(apiTask(3, 'tres'), apiTask(2, 'dos'), apiTask(1, 'uno'))],
        delete: [
          deletedTask(3, 'tres'),
          () =>
            new Promise<Response>((resolve) => {
              finishSecond = resolve;
            }),
        ],
      });
      const user = userEvent.setup();
      renderPanel();
      await screen.findByRole('list');
      expect(liveRegion()).toHaveTextContent('');

      await confirmDelete(user, 'tres');
      await waitFor(() => expect(liveRegion()).toHaveTextContent(texts.taskDeleted));

      await confirmDelete(user, 'dos');
      expect(liveRegion()).toHaveTextContent('');
      finishSecond(
        jsonResponse(apiTask(2, 'dos', TASK_DATE, null, null, '2026-12-10T09:30:00.000Z')),
      );

      await waitFor(() => expect(liveRegion()).toHaveTextContent(texts.taskDeleted));
      expect(items()).toEqual(['uno']);
    });

    it('lo que estaba en edición en la tarea eliminada se descarta y la edición de otra sigue', async () => {
      stubTasksApi({
        get: [listed(apiTask(2, 'dos'), apiTask(1, 'uno'))],
        delete: [deletedTask(2, 'dos')],
      });
      const user = userEvent.setup();
      renderPanel();
      await screen.findByRole('list');
      const editButtons = screen.getAllByRole('button', { name: texts.editTask });
      await user.click(editButtons[0] as HTMLElement);
      await user.click(screen.getByRole('button', { name: texts.editTask }));
      expect(screen.getAllByRole('textbox', { name: texts.editTaskLabel })).toHaveLength(2);

      await confirmDelete(user, 'dos');

      await waitFor(() => expect(items()).toEqual([undefined]));
      expect(screen.getAllByRole('textbox', { name: texts.editTaskLabel })).toHaveLength(1);
      expect(screen.getByRole('textbox', { name: texts.editTaskLabel })).toHaveValue('uno');
    });

    it('un fallo deja la tarea en su lugar con el aviso dentro de ella y sin anuncio', async () => {
      stubTasksApi({
        get: [listed(apiTask(2, 'dos'), apiTask(1, 'uno'))],
        delete: [() => Promise.resolve(jsonResponse({ error: { code: 'not_found' } }, 404))],
      });
      const user = userEvent.setup();
      renderPanel();
      await screen.findByRole('list');

      await confirmDelete(user, 'dos');

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(texts.deleteTaskFailed);
      expect(alert.closest('li')).toHaveTextContent('dos');
      expect(items()).toEqual(['dos', 'uno']);
      expect(deleteButton('dos')).toHaveFocus();
      expect(liveRegion()).toHaveTextContent('');
    });

    it('un 401 al eliminar avisa de la sesión perdida', async () => {
      stubTasksApi({ get: [listed(apiTask(1, 'uno'))], delete: [unauthorized] });
      const user = userEvent.setup();
      const { onSessionLost } = renderPanel();
      await screen.findByRole('list');

      await confirmDelete(user, 'uno');

      await waitFor(() => expect(onSessionLost).toHaveBeenCalledTimes(1));
      expect(items()).toEqual(['uno']);
    });
  });

  describe('el aviso de la tarea eliminada', () => {
    const NOTICE_MILLISECONDS = 8000;
    const completedAt = (hour: number) => `2026-12-09T${hour}:00:00.000Z`;
    const settle = () => act(() => vi.advanceTimersByTimeAsync(0));
    const advance = (milliseconds: number) => act(() => vi.advanceTimersByTimeAsync(milliseconds));
    const click = (element: HTMLElement) =>
      act(async () => {
        fireEvent.click(element);
      });
    const deleteButton = (text: string) =>
      screen.getByRole('button', { name: texts.deleteTaskLabel(text) });
    const undoButton = (text: string) =>
      screen.getByRole('button', { name: texts.undoDeleteLabel(text) });
    const section = () => document.querySelector('section.tasks');

    async function showPanel(routes: Routes) {
      stubTasksApi(routes);
      const panel = renderPanel();
      await settle();

      return panel;
    }

    async function deleteTask(text: string) {
      await click(deleteButton(text));
      await click(
        within(screen.getByRole('dialog', { name: texts.deleteTaskTitle })).getByRole('button', {
          name: texts.deleteTask,
        }),
      );
      await settle();
    }

    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('tras eliminar se ve el aviso con «Deshacer» enfocado, y la sección lleva su clase solo entonces', async () => {
      await showPanel({
        get: [listed(apiTask(2, 'dos'), apiTask(1, 'uno'))],
        delete: [deletedTask(2, 'dos')],
      });
      expect(undoNoticeButton()).toBeNull();
      expect(section()).not.toHaveClass('tasks--with-notice');

      await deleteTask('dos');

      expect(
        screen.getByText(texts.taskDeleted, { selector: '.deleted-notice-text' }),
      ).toBeVisible();
      expect(undoButton('dos')).toHaveFocus();
      expect(section()).toHaveClass('tasks--with-notice');
      expect(section()?.querySelector(':scope > .deleted-notice')).not.toBeNull();

      await advance(NOTICE_MILLISECONDS);

      expect(undoNoticeButton()).toBeNull();
      expect(section()).not.toHaveClass('tasks--with-notice');
    });

    it('recuperar una pendiente la devuelve a su lugar, con el foco en su «Eliminar» y sin aviso', async () => {
      await showPanel({
        get: [listed(apiTask(3, 'tres'), apiTask(2, 'dos'), apiTask(1, 'uno'))],
        delete: [deletedTask(2, 'dos')],
        restore: [restoredTask(2, 'dos')],
      });
      await deleteTask('dos');
      expect(items()).toEqual(['tres', 'uno']);

      await click(undoButton('dos'));
      await settle();

      expect(items()).toEqual(['tres', 'dos', 'uno']);
      expect(deleteButton('dos')).toHaveFocus();
      expect(undoNoticeButton()).toBeNull();
      expect(section()).not.toHaveClass('tasks--with-notice');
    });

    it('recuperar una completada la devuelve a «Completadas» en su lugar, con el foco en su «Eliminar»', async () => {
      await showPanel({
        get: [
          listed(
            apiTask(4, 'pendiente'),
            apiTask(3, 'c3', TASK_DATE, null, completedAt(18)),
            apiTask(2, 'c2', TASK_DATE, null, completedAt(17)),
            apiTask(1, 'c1', TASK_DATE, null, completedAt(16)),
          ),
        ],
        delete: [deletedTask(2, 'c2', null, completedAt(17))],
        restore: [restoredTask(2, 'c2', null, completedAt(17))],
      });
      await deleteTask('c2');
      expect(items()).toEqual(['pendiente', 'c3', 'c1']);

      await click(undoButton('c2'));
      await settle();

      expect(items()).toEqual(['pendiente', 'c3', 'c2', 'c1']);
      expect(deleteButton('c2')).toHaveFocus();
      expect(undoNoticeButton()).toBeNull();
    });

    it.each([
      ['la siguiente', 2, 'dos', 'uno'],
      ['la anterior si era la última', 1, 'uno', 'dos'],
    ])(
      'si vence con el foco en el aviso, el foco va a «Eliminar» de %s',
      async (_name, id, text, neighbour) => {
        await showPanel({
          get: [listed(apiTask(3, 'tres'), apiTask(2, 'dos'), apiTask(1, 'uno'))],
          delete: [deletedTask(id, text)],
        });
        await deleteTask(text);

        await advance(NOTICE_MILLISECONDS - 1);
        expect(undoNoticeButton()).not.toBeNull();
        await advance(1);

        expect(undoNoticeButton()).toBeNull();
        expect(deleteButton(neighbour)).toHaveFocus();
      },
    );

    it('si vence con el foco en el aviso y no queda otra tarea, el foco va al campo de nueva tarea', async () => {
      await showPanel({ get: [listed(apiTask(1, 'uno'))], delete: [deletedTask(1, 'uno')] });
      await deleteTask('uno');

      await advance(NOTICE_MILLISECONDS);

      expect(undoNoticeButton()).toBeNull();
      expect(field()).toHaveFocus();
    });

    it('si vence con el foco fuera del aviso, no lo mueve', async () => {
      await showPanel({
        get: [listed(apiTask(2, 'dos'), apiTask(1, 'uno'))],
        delete: [deletedTask(2, 'dos')],
      });
      await deleteTask('dos');
      act(() => deleteButton('uno').focus());

      await advance(NOTICE_MILLISECONDS);

      expect(undoNoticeButton()).toBeNull();
      expect(deleteButton('uno')).toHaveFocus();
    });

    it('una segunda eliminación reemplaza el aviso y vuelve a contar; la primera tarea sigue eliminada', async () => {
      await showPanel({
        get: [listed(apiTask(3, 'tres'), apiTask(2, 'dos'), apiTask(1, 'uno'))],
        delete: [deletedTask(3, 'tres'), deletedTask(2, 'dos')],
        restore: [restoredTask(2, 'dos')],
      });
      await deleteTask('tres');
      await advance(5000);

      await deleteTask('dos');

      expect(document.querySelectorAll('.deleted-notice')).toHaveLength(1);
      expect(screen.queryByRole('button', { name: texts.undoDeleteLabel('tres') })).toBeNull();
      expect(undoButton('dos')).toHaveFocus();
      expect(items()).toEqual(['uno']);
      await advance(NOTICE_MILLISECONDS - 1);
      expect(undoNoticeButton()).not.toBeNull();

      await click(undoButton('dos'));
      await settle();

      expect(items()).toEqual(['dos', 'uno']);
      await advance(NOTICE_MILLISECONDS);
      expect(items()).toEqual(['dos', 'uno']);
    });

    it('recuperar después de agregar una tarea con el aviso a la vista la devuelve entre sus vecinas de antes', async () => {
      await showPanel({
        get: [listed(apiTask(3, 'tres'), apiTask(2, 'dos'), apiTask(1, 'uno'))],
        post: [createdTask(4, 'cuatro', TASK_DATE)],
        delete: [deletedTask(2, 'dos')],
        restore: [restoredTask(2, 'dos')],
      });
      await deleteTask('dos');
      act(() => {
        fireEvent.change(field(), { target: { value: 'cuatro' } });
      });
      await click(addButton());
      await settle();
      expect(items()).toEqual(['cuatro', 'tres', 'uno']);

      await click(undoButton('dos'));
      await settle();

      expect(items()).toEqual(['cuatro', 'tres', 'dos', 'uno']);
      expect(deleteButton('dos')).toHaveFocus();
    });

    it('recuperar después de eliminar otra tarea la devuelve a su lugar por id', async () => {
      await showPanel({
        get: [listed(apiTask(3, 'tres'), apiTask(2, 'dos'), apiTask(1, 'uno'))],
        delete: [deletedTask(3, 'tres'), deletedTask(1, 'uno')],
        restore: [restoredTask(1, 'uno')],
      });
      await deleteTask('tres');
      await deleteTask('uno');
      expect(items()).toEqual(['dos']);

      await click(undoButton('uno'));
      await settle();

      expect(items()).toEqual(['dos', 'uno']);
      expect(deleteButton('uno')).toHaveFocus();
    });

    describe('con el aviso reemplazado mientras deshacía', () => {
      let finishRestore: (response: Response) => void = () => undefined;
      const pendingRestore: ResponseHandler = () =>
        new Promise<Response>((resolve) => {
          finishRestore = resolve;
        });

      async function deleteAThenBWhileUndoingA() {
        const panel = await showPanel({
          get: [listed(apiTask(3, 'C'), apiTask(2, 'B'), apiTask(1, 'A'))],
          delete: [deletedTask(1, 'A'), deletedTask(2, 'B')],
          restore: [pendingRestore],
        });
        await deleteTask('A');
        await click(undoButton('A'));
        await deleteTask('B');

        return panel;
      }

      const finish = (response: Response) => act(async () => finishRestore(response));

      it('si la recupera, A vuelve por su id y el aviso de B sigue con su foco y su temporizador', async () => {
        await deleteAThenBWhileUndoingA();
        expect(items()).toEqual(['C']);
        expect(undoButton('B')).toHaveFocus();

        await finish(jsonResponse(apiTask(1, 'A')));

        expect(items()).toEqual(['C', 'A']);
        expect(document.querySelectorAll('.deleted-notice')).toHaveLength(1);
        expect(undoButton('B')).toHaveFocus();
        await advance(NOTICE_MILLISECONDS - 1);
        expect(undoButton('B')).toBeVisible();
        await advance(1);
        expect(undoNoticeButton()).toBeNull();
        expect(items()).toEqual(['C', 'A']);
      });

      it('un 401 avisa de la sesión perdida y el aviso de B sigue igual', async () => {
        const { onSessionLost } = await deleteAThenBWhileUndoingA();

        await finish(jsonResponse({ error: { code: 'unauthorized' } }, 401));

        expect(onSessionLost).toHaveBeenCalledTimes(1);
        expect(items()).toEqual(['C']);
        expect(undoButton('B')).toHaveFocus();
      });

      it('si falla, A sigue eliminada y el aviso de B sigue igual', async () => {
        const { onSessionLost } = await deleteAThenBWhileUndoingA();

        await finish(jsonResponse({ error: { code: 'not_found' } }, 404));

        expect(onSessionLost).not.toHaveBeenCalled();
        expect(items()).toEqual(['C']);
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        expect(undoButton('B')).toHaveFocus();
        await advance(NOTICE_MILLISECONDS);
        expect(undoNoticeButton()).toBeNull();
      });
    });

    it('si deshacer falla, avisa dentro del aviso, deja el foco en «Deshacer» y la tarea sigue eliminada', async () => {
      await showPanel({
        get: [listed(apiTask(2, 'dos'), apiTask(1, 'uno'))],
        delete: [deletedTask(2, 'dos')],
        restore: [() => Promise.resolve(jsonResponse({ error: { code: 'not_found' } }, 404))],
      });
      await deleteTask('dos');

      await click(undoButton('dos'));
      await settle();

      expect(screen.getByRole('alert')).toHaveTextContent(texts.undoDeleteFailed);
      expect(screen.getByRole('alert').closest('.deleted-notice')).not.toBeNull();
      expect(undoButton('dos')).toHaveFocus();
      expect(items()).toEqual(['uno']);
    });

    it('un 401 al deshacer avisa de la sesión perdida y la tarea sigue eliminada', async () => {
      const { onSessionLost } = await showPanel({
        get: [listed(apiTask(2, 'dos'), apiTask(1, 'uno'))],
        delete: [deletedTask(2, 'dos')],
        restore: [unauthorized],
      });
      await deleteTask('dos');

      await click(undoButton('dos'));
      await settle();

      expect(onSessionLost).toHaveBeenCalledTimes(1);
      expect(items()).toEqual(['uno']);
    });
  });
});
