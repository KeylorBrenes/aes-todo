import { type Locator, type Page } from '@playwright/test';
import { test, expect, BASE_URL } from '../fixtures/app';
import { expireSessions, setTaskStartedAt, taskCompletedAt, taskStartedAt } from '../support/database';
import { COSTA_RICA, ISO_UTC_MS } from '../support/dates';
import { clearTimers, expectRetryDelays, retryDelays } from '../support/clock';
import { completePath, completedItemOf, completedTime, durationLine } from '../support/complete';
import { expectNoHorizontalScroll, expectNoWcagViolations, tabTo } from '../support/screen';
import { VIEWPORTS, expectInsideViewport, seed } from '../support/seed';
import {
  PASSWORD,
  USERNAME,
  apiLogin,
  createAccount,
  loginHeading,
  newApiContext,
  signIn,
  SESSION_PATH,
} from '../support/session';
import {
  expectNotStarted,
  expectStarted,
  listedTask,
  pressStart,
  startButton,
  startPath,
  startedTime,
} from '../support/start';
import {
  apiCreateTask,
  apiTaskList,
  createdTime,
  expectTaskTexts,
  itemOf,
  taskItems,
  uniqueText,
  type Task,
} from '../support/tasks';
import {
  UNDO_TEXT,
  UNDO_TITLE,
  UNSTART_FAILURE,
  confirmUndo,
  openUndoDialog,
  pressUnstart,
  routeUnstart,
  seedStarted,
  undoCancel,
  undoConfirm,
  undoDialog,
  unstartButton,
  unstartFailure,
  unstartPath,
  waitForUnstart,
} from '../support/unstart';

// Pruebas de aceptación de US-027 («Deshacer el inicio de una tarea»). Hablan con la app solo a través
// del contrato de interfaz de specs/US-027/plan.md: la ruta POST /api/tasks/{id}/unstart y, en la
// pantalla, el botón «Deshacer inicio» del `listitem`, el diálogo de confirmación (`dialog`), el botón
// «Iniciar» que vuelve y el aviso de fallo. La cuenta, el inicio de sesión, crear, iniciar y completar
// tareas (US-001, US-002, US-004, US-005, US-008 y US-009) son solo el punto de partida.
//
// Cada prueba arranca su propio servidor con una base vacía (fixtures/app.ts), crea su cuenta y
// encuentra sus tareas por un texto único: nunca compara totales. Las horas fijas se ponen en la base
// de la prueba (`task.started_at`, support/database.ts), no en la respuesta del servidor; la zona
// horaria es la del contexto del navegador (`timezoneId`). Lo que espera la pantalla (los reintentos a
// 1 s y 2 s) se comprueba con el reloj simulado (support/clock.ts), sin esperar tiempo real.

test.use({ timezoneId: COSTA_RICA });

/** Una hora de inicio anterior a cualquier hora real de la prueba: la «hora anterior» que se pierde. */
const OLD_START = '2026-12-08T10:15:30.000Z';

/** Los nombres de los botones de acción de la tarea que se ven, en orden (aria-label o, si no, texto). */
async function actionNames(item: Locator): Promise<string[]> {
  const names = await item
    .getByRole('button')
    .evaluateAll((buttons) =>
      buttons.map((b) => b.getAttribute('aria-label') ?? (b.textContent ?? '').trim()),
    );
  return names.filter((name) => /^(Iniciar|Deshacer inicio|Completar|Editar)/.test(name));
}

// ---------------------------------------------------------------------------------------------
// AC-01
// ---------------------------------------------------------------------------------------------

test(
  'AC-01 al pulsar «Deshacer inicio» y confirmarlo en el diálogo, la tarea iniciada deja de mostrar «Iniciada el …» y «Deshacer inicio», vuelve «Iniciar», y se ve igual al recargar y desde otro navegador',
  { tag: ['@US-027', '@US-027-AC-01'] },
  async ({ page, browser, app }) => {
    const text = uniqueText('AC-01 deshacer');
    const plain = uniqueText('AC-01 sin iniciar');
    const [task] = await seedStarted(page, [text]);
    await apiCreateTask(page.request, plain);
    await page.reload();
    await expect(taskItems(page)).toHaveCount(2);
    const item = itemOf(page, text);
    const plainItem = itemOf(page, plain);

    // Antes: la tarea iniciada con su hora y «Deshacer inicio» (con su nombre accesible), en el lugar
    // de «Iniciar» y antes de «Completar» y «Editar»; la que no se inició, solo con «Iniciar».
    await expectStarted(item, task.startedAt!);
    await expect(unstartButton(item)).toHaveText('Deshacer inicio');
    await expect(unstartButton(item)).toHaveAccessibleName(`Deshacer inicio: ${text}`);
    expect(await actionNames(item)).toEqual([
      `Deshacer inicio: ${text}`,
      `Completar: ${text}`,
      'Editar',
    ]);
    await expectNotStarted(plainItem, plain);
    // Ausencia, después del ancla positiva («Iniciar» de la otra tarea).
    await expect(unstartButton(plainItem)).toHaveCount(0);

    // El diálogo de confirmación (D-02): título, texto, los dos botones en orden y el foco en «Cancelar».
    await openUndoDialog(page, item);
    const dialog = undoDialog(page);
    await expect(dialog.getByRole('heading', { name: UNDO_TITLE, level: 2 })).toBeVisible();
    await expect(dialog.getByText(UNDO_TEXT, { exact: true })).toBeVisible();
    await expect(dialog.getByRole('button')).toHaveText(['Cancelar', 'Deshacer inicio']);
    await expect(undoCancel(page)).toBeFocused();
    // Todavía no se borró nada.
    expect(taskStartedAt(app.dbPath, task.id)).toBe(task.startedAt);

    // Confirmar: el servidor responde 200 con la tarea sin inicio.
    const response = waitForUnstart(page, task.id);
    await undoConfirm(page).click();
    const undone = (await (await response).json()) as Task;
    expect(undone.id).toBe(task.id);
    expect(undone.text).toBe(text);
    expect(undone.createdAt).toBe(task.createdAt);
    expect(undone.startedAt).toBeNull();
    expect(undone.completedAt).toBeNull();

    await expectNotStarted(item, text);
    // Ausencias, después del ancla positiva («Iniciar» ya volvió).
    await expect(unstartButton(item)).toHaveCount(0);
    await expect(undoDialog(page)).toHaveCount(0);
    await expect(createdTime(item)).toHaveCount(1);
    expect(taskStartedAt(app.dbPath, task.id)).toBeNull();
    expect((await listedTask(page, task.id)).startedAt).toBeNull();
    await expectNotStarted(plainItem, plain);

    // Al recargar, la misma.
    await page.reload();
    await expect(taskItems(page)).toHaveCount(2);
    await expectNotStarted(itemOf(page, text), text);
    await expect(unstartButton(itemOf(page, text))).toHaveCount(0);

    // Desde otro navegador (otro contexto, misma zona horaria): la misma.
    const other = await browser.newContext({ baseURL: BASE_URL, timezoneId: COSTA_RICA });
    try {
      const otherPage = await other.newPage();
      await otherPage.goto('/');
      await expect(loginHeading(otherPage)).toBeVisible();
      await signIn(otherPage, USERNAME, PASSWORD);
      await expect(taskItems(otherPage)).toHaveCount(2);
      await expectNotStarted(itemOf(otherPage, text), text);
      await expect(unstartButton(itemOf(otherPage, text))).toHaveCount(0);
    } finally {
      await other.close();
    }
  },
);

test(
  'AC-01 POST /api/tasks/{id}/unstart responde 200 con la tarea completa y startedAt null (ignora el cuerpo), borra la hora guardada, y la lista la entrega igual',
  { tag: ['@US-027', '@US-027-AC-01'] },
  async ({ app }) => {
    await createAccount();
    const api = await apiLogin();
    try {
      const created = await apiCreateTask(api, uniqueText('AC-01 api'));
      const other = await apiCreateTask(api, uniqueText('AC-01 api otra'));
      const started = await api.post(startPath(created.id));
      expect(started.status()).toBe(200);
      const startedAt = ((await started.json()) as Task).startedAt;
      expect(String(startedAt)).toMatch(ISO_UTC_MS);
      expect(taskStartedAt(app.dbPath, created.id)).toBe(startedAt);

      // Deshacer, con un cuerpo que se ignora: 200 con la tarea completa y sin inicio.
      const response = await api.post(unstartPath(created.id), {
        data: { startedAt: '2000-01-01T00:00:00.000Z', completedAt: '2000-01-02T00:00:00.000Z' },
      });
      expect(response.status()).toBe(200);
      const undone = (await response.json()) as Task;
      expect({
        id: undone.id,
        text: undone.text,
        createdAt: undone.createdAt,
        startedAt: undone.startedAt,
        completedAt: undone.completedAt,
      }).toEqual({
        id: created.id,
        text: created.text,
        createdAt: created.createdAt,
        startedAt: null,
        completedAt: null,
      });

      // La hora se borró en la base y la lista entrega las dos tareas sin iniciar, en el mismo orden.
      expect(taskStartedAt(app.dbPath, created.id)).toBeNull();
      expect(taskCompletedAt(app.dbPath, created.id)).toBeNull();
      expect(
        (await apiTaskList(api)).map(({ id, startedAt: value, completedAt }) => ({
          id,
          startedAt: value,
          completedAt,
        })),
      ).toEqual([
        { id: other.id, startedAt: null, completedAt: null },
        { id: created.id, startedAt: null, completedAt: null },
      ]);
    } finally {
      await api.dispose();
    }
  },
);

test(
  'AC-01 deshacer el inicio de una tarea que no existe, o con un id que no es un entero positivo, responde 404 not_found sin cambiar nada; otro método responde 405',
  { tag: ['@US-027', '@US-027-AC-01'] },
  async ({ app }) => {
    await createAccount();
    const api = await apiLogin();
    try {
      const task = await apiCreateTask(api, uniqueText('AC-01 api 404'));
      const started = await api.post(startPath(task.id));
      expect(started.status()).toBe(200);
      const startedAt = ((await started.json()) as Task).startedAt;

      for (const id of ['999999', '0', '-1', 'abc', '1.5', '99999999999999999999']) {
        const response = await api.post(unstartPath(id));
        expect(response.status(), `POST /unstart con id «${id}»`).toBe(404);
        expect((await response.json()).error.code, `POST /unstart con id «${id}»`).toBe('not_found');
      }
      for (const method of ['get', 'put', 'patch', 'delete'] as const) {
        const response = await api[method](unstartPath(task.id));
        expect(response.status(), `${method.toUpperCase()} /unstart`).toBe(405);
      }

      // Nada cambió: la tarea sigue iniciada, con su hora.
      expect(taskStartedAt(app.dbPath, task.id)).toBe(startedAt);
      expect((await apiTaskList(api)).map(({ id, startedAt: value }) => ({ id, startedAt: value }))).toEqual([
        { id: task.id, startedAt },
      ]);
    } finally {
      await api.dispose();
    }
  },
);

// ---------------------------------------------------------------------------------------------
// AC-02
// ---------------------------------------------------------------------------------------------

test(
  'AC-02 al iniciar otra vez una tarea con el inicio deshecho se ve la hora del nuevo inicio, no la anterior, también al recargar',
  { tag: ['@US-027', '@US-027-AC-02'] },
  async ({ page, app }) => {
    const text = uniqueText('AC-02 reiniciar');
    const [task] = await seedStarted(page, [text]);
    // La hora de antes se fija en la base de la prueba: bien distinta de la que tendrá el nuevo inicio.
    setTaskStartedAt(app.dbPath, task.id, OLD_START);
    await page.reload();
    await expect(taskItems(page)).toHaveCount(1);
    const item = itemOf(page, text);
    await expectStarted(item, OLD_START);

    await pressUnstart(page, item, task.id);
    await expectNotStarted(item, text);
    expect(taskStartedAt(app.dbPath, task.id)).toBeNull();

    // Se inicia otra vez: la hora es la del momento, no la anterior.
    const again = await pressStart(page, item, task.id);
    expect(again.startedAt).not.toBe(OLD_START);
    expect(again.startedAt! > OLD_START).toBe(true);
    expect(Math.abs(Date.parse(again.startedAt!) - Date.now())).toBeLessThan(10 * 60_000);
    await expectStarted(item, again.startedAt!);
    await expect(unstartButton(item)).toHaveText('Deshacer inicio');
    expect(taskStartedAt(app.dbPath, task.id)).toBe(again.startedAt);

    // Al recargar, la nueva.
    await page.reload();
    await expect(taskItems(page)).toHaveCount(1);
    await expectStarted(itemOf(page, text), again.startedAt!);
    expect((await listedTask(page, task.id)).startedAt).toBe(again.startedAt);
  },
);

test(
  'AC-02 por la API, iniciar una tarea con el inicio deshecho guarda la hora nueva y no la anterior',
  { tag: ['@US-027', '@US-027-AC-02'] },
  async ({ app }) => {
    await createAccount();
    const api = await apiLogin();
    try {
      const task = await apiCreateTask(api, uniqueText('AC-02 api'));
      expect((await api.post(startPath(task.id))).status()).toBe(200);
      setTaskStartedAt(app.dbPath, task.id, OLD_START);

      expect((await api.post(unstartPath(task.id))).status()).toBe(200);
      expect(taskStartedAt(app.dbPath, task.id)).toBeNull();

      const again = await api.post(startPath(task.id));
      expect(again.status()).toBe(200);
      const startedAt = ((await again.json()) as Task).startedAt;
      expect(String(startedAt)).toMatch(ISO_UTC_MS);
      expect(startedAt).not.toBe(OLD_START);
      expect(Math.abs(Date.parse(startedAt!) - Date.now())).toBeLessThan(10 * 60_000);
      expect(taskStartedAt(app.dbPath, task.id)).toBe(startedAt);
      expect((await apiTaskList(api)).map(({ startedAt: value }) => value)).toEqual([startedAt]);
    } finally {
      await api.dispose();
    }
  },
);

// ---------------------------------------------------------------------------------------------
// AC-03
// ---------------------------------------------------------------------------------------------

test(
  'AC-03 con varias tareas iniciadas, al deshacer el inicio de una solo esa vuelve a «Iniciar»: las otras conservan su hora y «Deshacer inicio», y el orden de la lista no cambia',
  { tag: ['@US-027', '@US-027-AC-03'] },
  async ({ page, app }) => {
    const oldest = uniqueText('AC-03 antigua');
    const middle = uniqueText('AC-03 media');
    const newest = uniqueText('AC-03 reciente');
    const [oldestTask, middleTask, newestTask] = await seedStarted(page, [oldest, middle, newest]);
    // Tres horas de inicio distintas, fijadas en la base de la prueba.
    const times = {
      [oldestTask.id]: '2026-12-07T09:00:00.000Z',
      [middleTask.id]: '2026-12-07T10:30:00.000Z',
      [newestTask.id]: '2026-12-08T08:15:00.000Z',
    };
    for (const [id, iso] of Object.entries(times)) setTaskStartedAt(app.dbPath, Number(id), iso);
    await page.reload();
    await expect(taskItems(page)).toHaveCount(3);
    await expectTaskTexts(page, [newest, middle, oldest]);
    for (const [task, text] of [
      [oldestTask, oldest],
      [middleTask, middle],
      [newestTask, newest],
    ] as const) {
      await expectStarted(itemOf(page, text), times[task.id]);
      await expect(unstartButton(itemOf(page, text))).toHaveText('Deshacer inicio');
    }

    await pressUnstart(page, itemOf(page, middle), middleTask.id);

    for (const reloaded of [false, true]) {
      if (reloaded) {
        await page.reload();
        await expect(taskItems(page)).toHaveCount(3);
      }
      // Solo la del medio vuelve a «Iniciar»; las otras, con su propia hora; el mismo orden.
      await expectNotStarted(itemOf(page, middle), middle);
      await expect(unstartButton(itemOf(page, middle))).toHaveCount(0);
      await expectStarted(itemOf(page, oldest), times[oldestTask.id]);
      await expectStarted(itemOf(page, newest), times[newestTask.id]);
      await expect(unstartButton(itemOf(page, oldest))).toHaveText('Deshacer inicio');
      await expect(unstartButton(itemOf(page, newest))).toHaveText('Deshacer inicio');
      await expectTaskTexts(page, [newest, middle, oldest]);
    }
    expect(taskStartedAt(app.dbPath, oldestTask.id)).toBe(times[oldestTask.id]);
    expect(taskStartedAt(app.dbPath, middleTask.id)).toBeNull();
    expect(taskStartedAt(app.dbPath, newestTask.id)).toBe(times[newestTask.id]);
    expect((await apiTaskList(page.request)).map(({ id, startedAt }) => ({ id, startedAt }))).toEqual([
      { id: newestTask.id, startedAt: times[newestTask.id] },
      { id: middleTask.id, startedAt: null },
      { id: oldestTask.id, startedAt: times[oldestTask.id] },
    ]);
  },
);

// ---------------------------------------------------------------------------------------------
// AC-04
// ---------------------------------------------------------------------------------------------

test(
  'AC-04 una tarea iniciada y completada no muestra «Deshacer inicio»; el servidor rechaza deshacer su inicio con 409 task_completed y la tarea sigue completada con su inicio, su fin y su duración',
  { tag: ['@US-027', '@US-027-AC-04'] },
  async ({ page, app }) => {
    const text = uniqueText('AC-04 completada');
    const [task] = await seedStarted(page, [text]);
    const completed = await page.request.post(completePath(task.id));
    expect(completed.status()).toBe(200);
    const done = (await completed.json()) as Task;
    expect(String(done.completedAt)).toMatch(ISO_UTC_MS);
    await page.reload();

    // La tarea completada, con su inicio, su fin y su duración (ancla positiva), y sin el botón.
    const item = completedItemOf(page, text);
    await expect(completedTime(item)).toHaveCount(1);
    await expectStarted(item, task.startedAt!);
    await expect(durationLine(item)).toHaveCount(1);
    const duration = await durationLine(item).innerText();
    expect(duration).toMatch(/^Duró /);
    await expect(unstartButton(item)).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Deshacer inicio/ })).toHaveCount(0);

    // Pedido directo al servidor, con y sin cuerpo: 409 y nada cambia.
    for (const data of [undefined, { startedAt: null }]) {
      const response = await page.request.post(unstartPath(task.id), data ? { data } : undefined);
      expect(response.status()).toBe(409);
      const body = await response.json();
      expect(body.error.code).toBe('task_completed');
      expect(body.error.message).toBe('La tarea está completada');
    }
    expect(taskStartedAt(app.dbPath, task.id)).toBe(task.startedAt);
    expect(taskCompletedAt(app.dbPath, task.id)).toBe(done.completedAt);
    expect(await listedTask(page, task.id)).toEqual({ ...task, completedAt: done.completedAt });

    // Al recargar, la misma tarea completada, con la misma duración.
    await page.reload();
    await expect(completedTime(completedItemOf(page, text))).toHaveCount(1);
    await expectStarted(completedItemOf(page, text), task.startedAt!);
    await expect(durationLine(completedItemOf(page, text))).toHaveText(duration);
    await expect(unstartButton(completedItemOf(page, text))).toHaveCount(0);
  },
);

test(
  'AC-04 si la tarea se completó en otra pestaña y se confirma «Deshacer inicio» con la lista vieja, el servidor lo rechaza, no se reintenta y se lee el aviso con la tarea sin cambios',
  { tag: ['@US-027', '@US-027-AC-04'] },
  async ({ page, app }) => {
    const text = uniqueText('AC-04 completada en otra pestaña');
    const [task] = await seedStarted(page, [text], true);
    const item = itemOf(page, text);
    const net = await routeUnstart(page, []);

    // Otra pestaña completa la tarea; esta pantalla todavía la ve iniciada y sin completar.
    const completed = await page.request.post(completePath(task.id));
    expect(completed.status()).toBe(200);
    const done = (await completed.json()) as Task;
    await expectStarted(item, task.startedAt!);

    await clearTimers(page);
    await confirmUndo(page, item);

    await expect(unstartFailure(item)).toHaveText(UNSTART_FAILURE);
    await expect(unstartButton(item)).toHaveText('Deshacer inicio');
    await expectStarted(item, task.startedAt!);
    // Sin reintentos: un solo intento y ninguna espera programada, aunque pase el tiempo.
    await page.clock.runFor(10_000);
    await net.settle();
    expect(net.attempts()).toBe(1);
    expect(await retryDelays(page)).toEqual([]);
    expect(taskStartedAt(app.dbPath, task.id)).toBe(task.startedAt);
    expect(taskCompletedAt(app.dbPath, task.id)).toBe(done.completedAt);
  },
);

// ---------------------------------------------------------------------------------------------
// AC-05
// ---------------------------------------------------------------------------------------------

for (const [failure, step] of [
  ['no hay conexión', 'abort'],
  ['el servidor responde 503', '503'],
] as const) {
  test(
    `AC-05 si el primer intento de deshacer falla (${failure}) y el siguiente funciona, se ve «Deshaciendo…» sin aceptar un segundo clic, y después la tarea sin iniciar, sin ningún aviso`,
    { tag: ['@US-027', '@US-027-AC-05'] },
    async ({ page, app }) => {
      const text = uniqueText('AC-05 reintento');
      const [task] = await seedStarted(page, [text], true);
      const item = itemOf(page, text);
      const net = await routeUnstart(page, [step, 'pass']);

      await clearTimers(page);
      await expectStarted(item, task.startedAt!);
      await confirmUndo(page, item);

      // Mientras tanto: «Deshaciendo…», sin poder pulsarlo, y el reintento a 1 s.
      await expect(unstartButton(item)).toHaveText('Deshaciendo…');
      await expect(unstartButton(item)).toHaveAccessibleName(`Deshaciendo…: ${text}`);
      await expect(unstartButton(item)).toHaveAttribute('aria-disabled', 'true');
      await expectRetryDelays(page, [1000]);
      expect(net.attempts()).toBe(1);

      // Un segundo clic no hace nada: no sale otra petición ni se abre otro diálogo.
      await unstartButton(item)
        .click({ force: true, timeout: 2_000 })
        .catch(() => undefined);
      await net.settle();
      expect(net.attempts()).toBe(1);
      await expect(unstartButton(item)).toHaveText('Deshaciendo…');
      // Ausencias, después del ancla positiva («Deshaciendo…»).
      await expect(undoDialog(page)).toHaveCount(0);
      await expect(unstartFailure(item)).toHaveCount(0);

      // El reintento llega a 1 s, no antes.
      await page.clock.runFor(999);
      await net.settle();
      expect(net.attempts()).toBe(1);
      await expect(unstartButton(item)).toHaveText('Deshaciendo…');

      const response = waitForUnstart(page, task.id);
      await page.clock.runFor(1);
      const undone = (await (await response).json()) as Task;
      expect(undone.startedAt).toBeNull();
      expect(net.attempts()).toBe(2);

      await expectNotStarted(item, text);
      await expect(page.getByRole('alert')).toHaveCount(0);
      await expect(unstartButton(item)).toHaveCount(0);
      expect(taskStartedAt(app.dbPath, task.id)).toBeNull();
      expect((await listedTask(page, task.id)).startedAt).toBeNull();
    },
  );
}

// ---------------------------------------------------------------------------------------------
// AC-06
// ---------------------------------------------------------------------------------------------

for (const [failure, steps] of [
  ['sin conexión en los tres', ['abort', 'abort', 'abort']],
  ['503 en los tres', ['503', '503', '503']],
  ['503, sin conexión y 503', ['503', 'abort', '503']],
] as const) {
  test(
    `AC-06 si los tres intentos de deshacer fallan (${failure}), a 1 s y a 2 s, se lee «No se pudo deshacer el inicio. Intentar de nuevo.» con la tarea iniciada con su hora y «Deshacer inicio» disponible; al intentarlo otra vez el aviso desaparece y la tarea queda sin iniciar`,
    { tag: ['@US-027', '@US-027-AC-06'] },
    async ({ page, app }) => {
      const text = uniqueText('AC-06 tres fallos');
      const [task] = await seedStarted(page, [text], true);
      const item = itemOf(page, text);
      const net = await routeUnstart(page, [...steps]);

      await clearTimers(page);
      await confirmUndo(page, item);
      await expect(unstartButton(item)).toHaveText('Deshaciendo…');
      await expectRetryDelays(page, [1000]);
      expect(net.attempts()).toBe(1);

      // Segundo intento a 1 s; tercero 2 s después.
      await page.clock.runFor(1000);
      await expect.poll(() => net.attempts()).toBe(2);
      await expectRetryDelays(page, [1000, 2000]);
      await expect(unstartButton(item)).toHaveText('Deshaciendo…');
      await expect(unstartFailure(item)).toHaveCount(0);
      await page.clock.runFor(1999);
      await net.settle();
      expect(net.attempts()).toBe(2);
      await expect(unstartFailure(item)).toHaveCount(0);
      await page.clock.runFor(1);

      // El aviso, dentro del elemento de la tarea; la tarea iniciada, con su hora, y «Deshacer inicio».
      await expect(unstartFailure(item)).toHaveText(UNSTART_FAILURE);
      expect(net.attempts()).toBe(3);
      await expect(unstartButton(item)).toHaveText('Deshacer inicio');
      await expect(unstartButton(item)).not.toHaveAttribute('aria-disabled', 'true');
      await expectStarted(item, task.startedAt!);
      expect(taskStartedAt(app.dbPath, task.id)).toBe(task.startedAt);
      expect((await listedTask(page, task.id)).startedAt).toBe(task.startedAt);

      // No hay un cuarto intento por su cuenta.
      await page.clock.runFor(10_000);
      await net.settle();
      expect(net.attempts()).toBe(3);
      expect(await retryDelays(page)).toEqual([1000, 2000]);
      await expect(unstartFailure(item)).toHaveText(UNSTART_FAILURE);

      // Con el servidor disponible: al intentarlo otra vez el aviso desaparece (aunque la respuesta
      // aún no llegue) y la tarea queda sin iniciar.
      net.setFallback('hold');
      await confirmUndo(page, item);
      await expect(unstartButton(item)).toHaveText('Deshaciendo…');
      // Ausencia, después del ancla positiva («Deshaciendo…»).
      await expect(unstartFailure(item)).toHaveCount(0);
      const response = waitForUnstart(page, task.id);
      net.release();
      expect(((await (await response).json()) as Task).startedAt).toBeNull();

      await expectNotStarted(item, text);
      await expect(page.getByRole('alert')).toHaveCount(0);
      expect(net.attempts()).toBe(4);
      expect(taskStartedAt(app.dbPath, task.id)).toBeNull();
      expect((await listedTask(page, task.id)).startedAt).toBeNull();
    },
  );
}

test(
  'AC-06 una respuesta que no es de red ni 5xx (404) muestra el aviso sin reintentar (D-05), con la tarea iniciada con su hora',
  { tag: ['@US-027', '@US-027-AC-06'] },
  async ({ page, app }) => {
    const text = uniqueText('AC-06 sin reintento');
    const [task] = await seedStarted(page, [text], true);
    const item = itemOf(page, text);
    const net = await routeUnstart(page, ['404']);

    await clearTimers(page);
    await confirmUndo(page, item);

    await expect(unstartFailure(item)).toHaveText(UNSTART_FAILURE);
    await expect(unstartButton(item)).toHaveText('Deshacer inicio');
    await expectStarted(item, task.startedAt!);
    // Sin reintentos: ni espera programada ni otra petición, aunque pase el tiempo.
    await page.clock.runFor(10_000);
    await net.settle();
    expect(net.attempts()).toBe(1);
    expect(await retryDelays(page)).toEqual([]);
    expect(taskStartedAt(app.dbPath, task.id)).toBe(task.startedAt);
  },
);

// ---------------------------------------------------------------------------------------------
// AC-07
// ---------------------------------------------------------------------------------------------

test(
  'AC-07 si el servidor deshizo el inicio pero la respuesta no llegó, el reintento deja la tarea sin iniciar y sin aviso, igual que al recargar',
  { tag: ['@US-027', '@US-027-AC-07'] },
  async ({ page, app }) => {
    const text = uniqueText('AC-07 respuesta perdida');
    const [task] = await seedStarted(page, [text], true);
    const item = itemOf(page, text);
    const net = await routeUnstart(page, ['lost', 'pass']);

    await clearTimers(page);
    await confirmUndo(page, item);
    await expect(unstartButton(item)).toHaveText('Deshaciendo…');
    await expectRetryDelays(page, [1000]);
    // El primer intento llegó al servidor y borró la hora; la pantalla no recibió la respuesta.
    expect(taskStartedAt(app.dbPath, task.id)).toBeNull();
    await expect(startedTime(item)).toHaveCount(1);

    const response = waitForUnstart(page, task.id);
    await page.clock.runFor(1000);
    expect(((await (await response).json()) as Task).startedAt).toBeNull();
    expect(net.attempts()).toBe(2);

    await expectNotStarted(item, text);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(unstartButton(item)).toHaveCount(0);
    expect(taskStartedAt(app.dbPath, task.id)).toBeNull();

    // Al recargar, la misma.
    await page.clock.resume();
    await page.reload();
    await expect(taskItems(page)).toHaveCount(1);
    await expectNotStarted(itemOf(page, text), text);
  },
);

test(
  'AC-07 deshacer el inicio de una tarea que ya no está iniciada responde 200 con la tarea como está y no cambia nada',
  { tag: ['@US-027', '@US-027-AC-07'] },
  async ({ app }) => {
    await createAccount();
    const api = await apiLogin();
    try {
      const task = await apiCreateTask(api, uniqueText('AC-07 api'));

      // Sin haberla iniciado nunca: 200 con la tarea como está.
      const never = await api.post(unstartPath(task.id));
      expect(never.status()).toBe(200);
      expect(await never.json()).toEqual({ ...task, startedAt: null, completedAt: null });

      // Iniciada, deshecha y deshecha otra vez: las dos veces 200 y sin inicio.
      expect((await api.post(startPath(task.id))).status()).toBe(200);
      for (const attempt of [1, 2]) {
        const response = await api.post(unstartPath(task.id));
        expect(response.status(), `intento ${attempt}`).toBe(200);
        expect(((await response.json()) as Task).startedAt, `intento ${attempt}`).toBeNull();
        expect(taskStartedAt(app.dbPath, task.id), `intento ${attempt}`).toBeNull();
      }
      expect((await apiTaskList(api)).map(({ startedAt }) => startedAt)).toEqual([null]);
    } finally {
      await api.dispose();
    }
  },
);

// ---------------------------------------------------------------------------------------------
// AC-08
// ---------------------------------------------------------------------------------------------

test(
  'AC-08 si la sesión venció, al confirmar «Deshacer inicio» se vuelve a la pantalla de entrar, sin reintentos, y al entrar de nuevo la tarea sigue iniciada con su hora',
  { tag: ['@US-027', '@US-027-AC-08'] },
  async ({ page, app }) => {
    const text = uniqueText('AC-08 sesión vencida');
    const [task] = await seedStarted(page, [text], true);
    const item = itemOf(page, text);
    const net = await routeUnstart(page, []);

    // La sesión vence en la base de la prueba; la pantalla todavía no lo sabe.
    expireSessions(app.dbPath);
    await clearTimers(page);
    await confirmUndo(page, item);

    await expect(loginHeading(page)).toBeVisible();
    // Ausencias, después del ancla positiva (la pantalla de entrar).
    await expect(taskItems(page)).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.getByText(text)).toHaveCount(0);

    // Sin reintentos: un solo intento y ninguna espera programada, aunque pase el tiempo.
    await page.clock.runFor(10_000);
    await net.settle();
    expect(net.attempts()).toBe(1);
    expect(await retryDelays(page)).toEqual([]);
    await expect(loginHeading(page)).toBeVisible();

    // Al entrar de nuevo, la tarea sigue iniciada, con su hora.
    await page.clock.resume();
    await signIn(page, USERNAME, PASSWORD);
    await expect(taskItems(page)).toHaveCount(1);
    await expectStarted(itemOf(page, text), task.startedAt!);
    await expect(unstartButton(itemOf(page, text))).toHaveText('Deshacer inicio');
    expect((await listedTask(page, task.id)).startedAt).toBe(task.startedAt);
    expect(taskStartedAt(app.dbPath, task.id)).toBe(task.startedAt);
  },
);

test(
  'AC-08 deshacer el inicio sin sesión, con una cookie desconocida o con una sesión cerrada responde 401 unauthorized y no lo deshace',
  { tag: ['@US-027', '@US-027-AC-08'] },
  async ({ app }) => {
    await createAccount();
    const owner = await apiLogin();
    const anonymous = await newApiContext();
    const unknown = await newApiContext({ Cookie: 'aes_session=cookie-que-no-existe' });
    const closed = await apiLogin();
    try {
      const task = await apiCreateTask(owner, uniqueText('AC-08 api'));
      const started = await owner.post(startPath(task.id));
      expect(started.status()).toBe(200);
      const startedAt = ((await started.json()) as Task).startedAt;
      expect((await closed.delete(SESSION_PATH)).status()).toBe(204);

      for (const [label, api] of [
        ['sin cookie', anonymous],
        ['con una cookie desconocida', unknown],
        ['con una sesión cerrada', closed],
      ] as const) {
        const response = await api.post(unstartPath(task.id));
        expect(response.status(), `POST /unstart ${label}`).toBe(401);
        expect((await response.json()).error.code, `POST /unstart ${label}`).toBe('unauthorized');
      }

      // La tarea sigue iniciada, con su hora.
      expect(taskStartedAt(app.dbPath, task.id)).toBe(startedAt);
      expect((await apiTaskList(owner)).map(({ startedAt: value }) => value)).toEqual([startedAt]);
    } finally {
      await owner.dispose();
      await anonymous.dispose();
      await unknown.dispose();
      await closed.dispose();
    }
  },
);

// ---------------------------------------------------------------------------------------------
// AC-09
// ---------------------------------------------------------------------------------------------

for (const { name, size } of VIEWPORTS) {
  test(
    `AC-09 en ${name} la lista con tareas iniciadas, también con una palabra de 500 letras, con el diálogo cerrado y abierto, se ve completa sin desplazamiento horizontal y sin incumplimientos WCAG 2.2 AA`,
    { tag: ['@US-027', '@US-027-AC-09'] },
    async ({ page }) => {
      await page.setViewportSize(size);
      const started = uniqueText('AC-09 iniciada');
      const plain = uniqueText('AC-09 sin iniciar');
      const longWord = 'M'.repeat(500);
      await seedStarted(page, [longWord, `${started}\nsegunda línea`]);
      await apiCreateTask(page.request, plain);
      await page.reload();
      await expect(taskItems(page)).toHaveCount(3);

      // Diálogo cerrado: los botones «Deshacer inicio» a la vista, dentro de la pantalla.
      await expect(unstartButton(itemOf(page, started))).toBeVisible();
      await expect(unstartButton(itemOf(page, longWord))).toBeVisible();
      await expect(startButton(itemOf(page, plain))).toBeVisible();
      await expect(unstartButton(itemOf(page, plain))).toHaveCount(0);
      await expectInsideViewport(page, [
        page.locator('li time'),
        taskItems(page).getByRole('button'),
      ]);
      await expectNoHorizontalScroll(page);
      await expectNoWcagViolations(page);

      // Diálogo abierto (sobre la tarea de la palabra larga): completo y accesible.
      await openUndoDialog(page, itemOf(page, longWord));
      await expect(undoCancel(page)).toBeFocused();
      await expectInsideViewport(page, [undoDialog(page), undoDialog(page).getByRole('button')]);
      await expectNoHorizontalScroll(page);
      await expectNoWcagViolations(page);

      // Cerrado otra vez: la lista sigue completa y accesible.
      await undoCancel(page).click();
      await expect(unstartButton(itemOf(page, longWord))).toBeFocused();
      await expect(undoDialog(page)).toHaveCount(0);
      await expectNoHorizontalScroll(page);
      await expectNoWcagViolations(page);
    },
  );

  test(
    `AC-09 en ${name} se deshace un inicio solo con el teclado (Enter y Espacio) y el foco queda en «Iniciar» de esa tarea`,
    { tag: ['@US-027', '@US-027-AC-09'] },
    async ({ page }) => {
      await page.setViewportSize(size);
      const older = uniqueText('AC-09 teclado antigua');
      const newer = uniqueText('AC-09 teclado reciente');
      const [olderTask, newerTask] = await seedStarted(page, [older, newer]);

      // Tab hasta «Deshacer inicio» de la de arriba y Enter: el diálogo con el foco en «Cancelar».
      await expect(unstartButton(itemOf(page, newer))).toBeVisible();
      await tabTo(page, unstartButton(itemOf(page, newer)));
      await expect(unstartButton(itemOf(page, newer))).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(undoDialog(page)).toBeVisible();
      await expect(undoCancel(page)).toBeFocused();
      // Tab pasa a «Deshacer inicio» del diálogo; Enter lo confirma.
      await page.keyboard.press('Tab');
      await expect(undoConfirm(page)).toBeFocused();
      const first = waitForUnstart(page, newerTask.id);
      await page.keyboard.press('Enter');
      await first;
      await expectNotStarted(itemOf(page, newer), newer);
      // El botón desapareció y el foco no se perdió: queda en «Iniciar» de esa tarea.
      await expect(startButton(itemOf(page, newer))).toBeFocused();
      await expect(undoDialog(page)).toHaveCount(0);

      // Desde ahí, Tab hasta «Deshacer inicio» de la otra y Espacio, también para confirmar.
      await expect(unstartButton(itemOf(page, older))).toBeVisible();
      await tabTo(page, unstartButton(itemOf(page, older)));
      await expect(unstartButton(itemOf(page, older))).toBeFocused();
      await page.keyboard.press('Space');
      await expect(undoDialog(page)).toBeVisible();
      await expect(undoCancel(page)).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(undoConfirm(page)).toBeFocused();
      const second = waitForUnstart(page, olderTask.id);
      await page.keyboard.press('Space');
      await second;
      await expectNotStarted(itemOf(page, older), older);
      await expect(startButton(itemOf(page, older))).toBeFocused();
      await expectTaskTexts(page, [newer, older]);
    },
  );
}

// ---------------------------------------------------------------------------------------------
// AC-10
// ---------------------------------------------------------------------------------------------

for (const [name, close] of [
  ['pulsa «Cancelar»', (page: Page) => undoCancel(page).click()],
  ['pulsa Escape', (page: Page) => page.keyboard.press('Escape')],
  [
    'pulsa Intro con el foco donde empieza («Cancelar»)',
    (page: Page) => page.keyboard.press('Enter'),
  ],
] as const) {
  test(
    `AC-10 con el diálogo abierto, si el dueño ${name}, se cierra sin pedir nada, la tarea sigue iniciada con su hora (también al recargar) y el foco vuelve a «Deshacer inicio»`,
    { tag: ['@US-027', '@US-027-AC-10'] },
    async ({ page, app }) => {
      const text = uniqueText('AC-10 cancelar');
      const [task] = await seedStarted(page, [text]);
      const item = itemOf(page, text);
      const net = await routeUnstart(page, ['pass']);

      await openUndoDialog(page, item);
      await expect(undoCancel(page)).toBeFocused();
      await close(page);

      // El diálogo se cierra y el foco vuelve al botón de la tarea.
      await expect(unstartButton(item)).toBeFocused();
      await expect(undoDialog(page)).toHaveCount(0);
      await expect(unstartButton(item)).toHaveText('Deshacer inicio');
      await expectStarted(item, task.startedAt!);
      await expect(page.getByRole('alert')).toHaveCount(0);

      // No salió ninguna petición para deshacer, y la hora sigue guardada.
      await net.settle();
      expect(net.attempts()).toBe(0);
      expect(taskStartedAt(app.dbPath, task.id)).toBe(task.startedAt);

      // Al recargar, la misma.
      await page.reload();
      await expect(taskItems(page)).toHaveCount(1);
      await expectStarted(itemOf(page, text), task.startedAt!);
      await expect(unstartButton(itemOf(page, text))).toHaveText('Deshacer inicio');
      expect((await listedTask(page, task.id)).startedAt).toBe(task.startedAt);

      // Y después de cancelar se puede volver a abrir el diálogo y confirmar.
      await pressUnstart(page, itemOf(page, text), task.id);
      await expectNotStarted(itemOf(page, text), text);
    },
  );
}
