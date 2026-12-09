import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LabelPanel } from './LabelPanel';
import { texts } from './i18n/es';
import {
  apiLabel,
  createdLabel,
  jsonResponse,
  serverError,
  unauthorized,
  type ResponseHandler,
} from './test/responses';

type Routes = { get: ResponseHandler[]; post?: ResponseHandler[] };

const listed =
  (...labels: Array<ReturnType<typeof apiLabel>>): ResponseHandler =>
  () =>
    Promise.resolve(jsonResponse({ labels }));

/** Servidor simulado: cada método de `/api/labels` consume su propia cola de respuestas. */
function stubLabelsApi(routes: Routes) {
  const queues = { GET: [...routes.get], POST: [...(routes.post ?? [])] };
  const mock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const method = init?.method === 'POST' ? 'POST' : 'GET';
    const handler = String(input) === '/api/labels' ? queues[method].shift() : undefined;

    return handler ? handler() : Promise.reject(new Error(`Llamada no simulada: ${method}`));
  });
  vi.stubGlobal('fetch', mock);
  return mock;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderLabelPanel() {
  const onSessionLost = vi.fn();

  render(<LabelPanel onSessionLost={onSessionLost} />);

  return { onSessionLost };
}

const region = () => screen.getByRole('region', { name: texts.labelsHeading });
const labelField = () => screen.getByRole('textbox', { name: texts.newLabelLabel });
const createLabelButton = () => screen.getByRole('button', { name: texts.createLabelButton });
const pillNames = () =>
  within(region())
    .queryAllByRole('listitem')
    .map((item) => item.textContent);

describe('LabelPanel', () => {
  it('es una región «Etiquetas» con encabezado, formulario y lista en orden alfabético', async () => {
    stubLabelsApi({
      get: [listed(apiLabel(1, 'compras'), apiLabel(2, 'Éxito'), apiLabel(3, 'árbol'))],
    });

    renderLabelPanel();

    expect(await within(region()).findByRole('list', { name: texts.labelsHeading })).toBeVisible();
    expect(pillNames()).toEqual(['árbol', 'compras', 'Éxito']);
    expect(region()).toHaveClass('labels');
    expect(screen.getByRole('heading', { name: texts.labelsHeading, level: 2 })).toBeVisible();
    expect(labelField()).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('cada píldora lleva su color en data-color y el nombre visible', async () => {
    stubLabelsApi({ get: [listed(apiLabel(1, 'Casa', 'blue'), apiLabel(2, 'Ana', 'slate'))] });

    renderLabelPanel();

    const items = await within(region()).findAllByRole('listitem');
    expect(items.map((item) => item.getAttribute('data-color'))).toEqual(['slate', 'blue']);
    expect(items).toHaveLength(2);
    expect(items.at(1)).toHaveTextContent('Casa');
    expect(items.at(1)?.querySelector('.label-dot')).toHaveAttribute('aria-hidden', 'true');
  });

  describe('«No hay etiquetas.»', () => {
    it('con la carga terminada y sin etiquetas aparece y no hay lista', async () => {
      stubLabelsApi({ get: [listed()] });

      renderLabelPanel();

      expect(await screen.findByText(texts.noLabels)).toBeVisible();
      expect(within(region()).queryByRole('list')).not.toBeInTheDocument();
    });

    it('mientras carga no aparece', () => {
      stubLabelsApi({ get: [() => new Promise<Response>(() => undefined)] });

      renderLabelPanel();

      expect(screen.queryByText(texts.noLabels)).not.toBeInTheDocument();
    });

    it('con etiquetas no aparece', async () => {
      stubLabelsApi({ get: [listed(apiLabel(1, 'Casa'))] });

      renderLabelPanel();

      await within(region()).findByRole('listitem');
      expect(screen.queryByText(texts.noLabels)).not.toBeInTheDocument();
    });

    it('si la carga falla no aparece, ni mientras se reintenta', async () => {
      stubLabelsApi({ get: [serverError, () => new Promise<Response>(() => undefined)] });
      const user = userEvent.setup();
      renderLabelPanel();
      await screen.findByRole('alert');
      expect(screen.queryByText(texts.noLabels)).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: texts.retry }));

      expect(screen.queryByText(texts.noLabels)).not.toBeInTheDocument();
    });

    it('al crear la primera etiqueta desaparece', async () => {
      stubLabelsApi({ get: [listed()], post: [createdLabel(1, 'Casa')] });
      const user = userEvent.setup();
      renderLabelPanel();
      await screen.findByText(texts.noLabels);

      await user.type(labelField(), 'Casa');
      await user.click(createLabelButton());

      await waitFor(() => expect(pillNames()).toEqual(['Casa']));
      expect(screen.queryByText(texts.noLabels)).not.toBeInTheDocument();
    });
  });

  it('al crear, la etiqueta queda en su lugar alfabético con lo que devolvió el servidor', async () => {
    stubLabelsApi({
      get: [listed(apiLabel(1, 'Ana'), apiLabel(2, 'Zoe'))],
      post: [createdLabel(3, 'Marta', 'olive')],
    });
    const user = userEvent.setup();
    renderLabelPanel();
    await within(region()).findAllByRole('listitem');

    await user.type(labelField(), ' marta ');
    await user.click(createLabelButton());

    await waitFor(() => expect(pillNames()).toEqual(['Ana', 'Marta', 'Zoe']));
    expect(within(region()).getAllByRole('listitem')[1]).toHaveAttribute('data-color', 'olive');
    expect(labelField()).toHaveFocus();
  });

  it('un nombre inválido no crea nada ni cambia la lista', async () => {
    const fetchMock = stubLabelsApi({ get: [listed(apiLabel(1, 'Ana'))] });
    const user = userEvent.setup();
    renderLabelPanel();
    await within(region()).findByRole('listitem');

    await user.click(createLabelButton());

    expect(screen.getByText(texts.labelRequired)).toBeVisible();
    expect(pillNames()).toEqual(['Ana']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('un fallo al crear muestra el aviso y no agrega nada', async () => {
    stubLabelsApi({ get: [listed()], post: [serverError] });
    const user = userEvent.setup();
    renderLabelPanel();
    await screen.findByText(texts.noLabels);

    await user.type(labelField(), 'Casa');
    await user.click(createLabelButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(texts.createLabelFailed);
    expect(pillNames()).toEqual([]);
    expect(screen.getByText(texts.noLabels)).toBeVisible();
  });

  it('un 401 al cargar avisa de la sesión perdida, sin avisos', async () => {
    stubLabelsApi({ get: [unauthorized] });

    const { onSessionLost } = renderLabelPanel();

    await waitFor(() => expect(onSessionLost).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('un 401 al crear avisa de la sesión perdida', async () => {
    stubLabelsApi({ get: [listed()], post: [unauthorized] });
    const user = userEvent.setup();
    const { onSessionLost } = renderLabelPanel();
    await screen.findByText(texts.noLabels);

    await user.type(labelField(), 'Casa');
    await user.click(createLabelButton());

    await waitFor(() => expect(onSessionLost).toHaveBeenCalledTimes(1));
  });

  describe('si la carga falla', () => {
    it('muestra el aviso y «Reintentar» dentro de la sección, y deja crear', async () => {
      stubLabelsApi({ get: [serverError], post: [createdLabel(1, 'Casa')] });
      const user = userEvent.setup();
      renderLabelPanel();

      expect(await within(region()).findByRole('alert')).toHaveTextContent(texts.loadLabelsFailed);
      expect(within(region()).getByRole('button', { name: texts.retry })).toBeVisible();
      await user.type(labelField(), 'Casa');
      await user.click(createLabelButton());

      await waitFor(() => expect(pillNames()).toEqual(['Casa']));
      expect(screen.getByRole('alert')).toHaveTextContent(texts.loadLabelsFailed);
    });

    it('con la red caída también muestra el aviso', async () => {
      stubLabelsApi({ get: [() => Promise.reject(new TypeError('Failed to fetch'))] });

      renderLabelPanel();

      expect(await screen.findByRole('alert')).toHaveTextContent(texts.loadLabelsFailed);
    });

    it('«Reintentar» con éxito quita aviso y botón, muestra todas y enfoca el encabezado', async () => {
      stubLabelsApi({ get: [serverError, listed(apiLabel(2, 'Beto'), apiLabel(1, 'Ana'))] });
      const user = userEvent.setup();
      renderLabelPanel();
      await screen.findByRole('alert');

      await user.click(screen.getByRole('button', { name: texts.retry }));

      await waitFor(() => expect(pillNames()).toEqual(['Ana', 'Beto']));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: texts.retry })).not.toBeInTheDocument();
      const heading = screen.getByRole('heading', { name: texts.labelsHeading });
      expect(heading).toHaveFocus();
      expect(heading).toHaveAttribute('tabindex', '-1');
    });

    it('«Reintentar» con una lista vacía muestra «No hay etiquetas.»', async () => {
      stubLabelsApi({ get: [serverError, listed()] });
      const user = userEvent.setup();
      renderLabelPanel();
      await screen.findByRole('alert');

      await user.click(screen.getByRole('button', { name: texts.retry }));

      expect(await screen.findByText(texts.noLabels)).toBeVisible();
    });

    it('«Reintentar» en curso quita el texto del aviso y una segunda pulsación no repite la petición', async () => {
      let finish: (response: Response) => void = () => undefined;
      const pending = new Promise<Response>((resolve) => {
        finish = resolve;
      });
      const fetchMock = stubLabelsApi({ get: [serverError, () => pending] });
      const user = userEvent.setup();
      renderLabelPanel();
      await screen.findByRole('alert');
      const retry = screen.getByRole('button', { name: texts.retry });

      await user.dblClick(retry);

      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(retry).toHaveFocus();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      finish(jsonResponse({ labels: [] }));
      await waitFor(() => expect(screen.queryByRole('button', { name: texts.retry })).toBeNull());
    });

    it('«Reintentar» que falla vuelve a montar el aviso', async () => {
      stubLabelsApi({ get: [serverError, serverError] });
      const user = userEvent.setup();
      renderLabelPanel();
      await screen.findByRole('alert');

      await user.click(screen.getByRole('button', { name: texts.retry }));

      expect(await screen.findByRole('alert')).toHaveTextContent(texts.loadLabelsFailed);
    });

    it('«Reintentar» con un 401 avisa de la sesión perdida', async () => {
      stubLabelsApi({ get: [serverError, unauthorized] });
      const user = userEvent.setup();
      const { onSessionLost } = renderLabelPanel();
      await screen.findByRole('alert');

      await user.click(screen.getByRole('button', { name: texts.retry }));

      await waitFor(() => expect(onSessionLost).toHaveBeenCalledTimes(1));
    });
  });

  describe('etiquetas creadas mientras carga', () => {
    function stubSlowLoad(post: ResponseHandler[]) {
      let finish: (response: Response) => void = () => undefined;
      const pending = new Promise<Response>((resolve) => {
        finish = resolve;
      });
      stubLabelsApi({ get: [() => pending], post });
      return finish;
    }

    it('no se pierde y queda en su lugar entre las de la respuesta', async () => {
      const finish = stubSlowLoad([createdLabel(3, 'Beto')]);
      const user = userEvent.setup();
      renderLabelPanel();

      await user.type(labelField(), 'Beto');
      await user.click(createLabelButton());
      await within(region()).findByRole('listitem');
      finish(jsonResponse({ labels: [apiLabel(1, 'Ana'), apiLabel(2, 'Zoe')] }));

      await waitFor(() => expect(pillNames()).toEqual(['Ana', 'Beto', 'Zoe']));
    });

    it('no se duplica si la respuesta ya la trae', async () => {
      const finish = stubSlowLoad([createdLabel(2, 'Beto')]);
      const user = userEvent.setup();
      renderLabelPanel();

      await user.type(labelField(), 'Beto');
      await user.click(createLabelButton());
      await within(region()).findByRole('listitem');
      finish(jsonResponse({ labels: [apiLabel(2, 'Beto'), apiLabel(1, 'Ana')] }));

      await waitFor(() => expect(pillNames()).toEqual(['Ana', 'Beto']));
    });
  });
});
