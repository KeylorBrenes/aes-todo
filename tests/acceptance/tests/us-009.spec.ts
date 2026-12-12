import { type Locator, type Page } from '@playwright/test';
import { test, expect, BASE_URL } from '../fixtures/app';
import {
  expireSessions,
  setTaskCompletedAt,
  setTaskStartedAt,
  taskCompletedAt,
  taskStartedAt,
} from '../support/database';
import {
  COSTA_RICA,
  ISO_UTC_MS,
  completedLabel,
  createdLabel,
  startedLabel,
} from '../support/dates';
import { clearTimers, expectRetryDelays, installClock, pauseClock, retryDelays } from '../support/clock';
import {
  COMPLETE_FAILURE,
  completeButton,
  completeFailure,
  completePath,
  completedHeading,
  completedItemOf,
  completedItems,
  completedList,
  completedTime,
  durationLine,
  routeComplete,
  taskTextOfItem,
  waitForComplete,
} from '../support/complete';
import { VIEWPORTS, expectInsideViewport, seed, seedWithClock } from '../support/seed';
import { expectNoHorizontalScroll, expectNoWcagViolations, tabTo } from '../support/screen';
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
import { editButton, editField, openEdit, pressSave, saveButton } from '../support/edit';
import { listedTask, startButton, startPath, startedTime } from '../support/start';
import {
  EMPTY_LIST,
  TASKS_PATH,
  apiCreateTask,
  apiTaskList,
  createdTime,
  emptyMessage,
  expectTaskTexts,
  itemOf,
  taskItems,
  tasksHeading,
  uniqueText,
  type Task,
} from '../support/tasks';

// Pruebas de aceptación de US-009 («Completar una tarea y ver cuánto duró»). Hablan con la app solo a
// través del contrato de interfaz de specs/US-009/plan.md: `completedAt` en las tareas de la API, la
// ruta POST /api/tasks/{id}/complete y, en la pantalla, el botón «Completar» del `listitem`, la
// sección «Completadas», la línea «Completada el …» (`<time>`), «Duró …» y el aviso de fallo. La
// cuenta, el inicio de sesión, crear, ver, iniciar y editar tareas (US-001, US-002, US-004, US-005,
// US-006 y US-008) son solo el punto de partida.
//
// Cada prueba arranca su propio servidor con una base vacía (fixtures/app.ts), crea su cuenta y
// encuentra sus tareas por un texto único: nunca compara totales. Las horas fijas (AC-03, AC-04,
// AC-07, AC-09) se ponen en la base de la prueba (`task.started_at` y `task.completed_at`,
// support/database.ts), no en la respuesta del servidor; la zona horaria es la del contexto del
// navegador (`timezoneId`). Lo que espera la pantalla (los reintentos a 1 s y 2 s) se comprueba con el
// reloj simulado (support/clock.ts), sin esperar tiempo real.

// Costa Rica (UTC−6, sin horario de verano): la zona de las pruebas que no hablan de zonas.
test.use({ timezoneId: COSTA_RICA });

/** La tarea con «Completar» a la vista y sin ninguna línea de fin. */
async function expectPendingItem(item: Locator, text: string): Promise<void> {
  await expect(completeButton(item)).toHaveText('Completar');
  await expect(completeButton(item)).toHaveAccessibleName(`Completar: ${text}`);
  await expect(completedTime(item)).toHaveCount(0);
}

/**
 * La tarea completada en «Completadas»: texto tachado, «Completada el …» con su `datetime`, «Duró …» (o
 * ninguna, con `duration` en `null`), sin «Iniciar» ni «Completar», y ya no entre las pendientes.
 */
async function expectCompletedItem(
  page: Page,
  text: string,
  iso: string,
  duration: string | null,
  zone = COSTA_RICA,
): Promise<void> {
  const item = completedItemOf(page, text);
  await expect(item).toHaveCount(1);
  await expect(completedTime(item)).toHaveCount(1);
  await expect(completedTime(item)).toHaveText(completedLabel(iso, zone));
  await expect(completedTime(item)).toHaveAttribute('datetime', iso);
  await expect(taskTextOfItem(item)).toHaveClass(/task-text--done/);
  await expect(taskTextOfItem(item)).toHaveCSS('text-decoration-line', 'line-through');
  if (duration === null) {
    // Ausencia, después del ancla positiva (la línea de fin ya está).
    await expect(durationLine(item)).toHaveCount(0);
  } else {
    await expect(durationLine(item)).toHaveText(duration);
  }
  await expect(completeButton(item)).toHaveCount(0);
  await expect(startButton(item)).toHaveCount(0);
  await expect(itemOf(page, text)).toHaveCount(0);
}

/** Pulsa «Completar» de un elemento (antes comprueba que está a la vista: sin él, falla de inmediato). */
async function clickComplete(item: Locator): Promise<void> {
  await expect(completeButton(item)).toBeVisible();
  await completeButton(item).click();
}

/** Pulsa «Completar» de un elemento y devuelve la tarea que respondió el servidor (exige el 200). */
async function pressComplete(page: Page, item: Locator, id: number): Promise<Task> {
  const response = waitForComplete(page, id);
  await clickComplete(item);
  const task = (await (await response).json()) as Task;
  expect(String(task.completedAt), 'completedAt de la respuesta 200').toMatch(ISO_UTC_MS);
  return task;
}

/** Los segundos enteros que pasaron entre el inicio y el fin de una tarea, cortados hacia abajo. */
function elapsedSeconds(task: Task): number {
  return Math.floor((Date.parse(task.completedAt!) - Date.parse(task.startedAt!)) / 1000);
}

/** El instante ISO que queda `offsetMs` después de `iso` (negativo: antes), con milisegundos y Z. */
function shifted(iso: string, offsetMs: number): string {
  return new Date(Date.parse(iso) + offsetMs).toISOString();
}

// ---------------------------------------------------------------------------------------------
// AC-01
// ---------------------------------------------------------------------------------------------

test(
  'AC-01 al pulsar «Completar» en una tarea iniciada pasa a «Completadas» tachada, con «Completada el …» (la hora en que se guardó) y «Duró …», ya no tiene «Completar», y se ve igual al recargar y desde otro navegador',
  { tag: ['@US-009', '@US-009-AC-01'] },
  async ({ page, browser }) => {
    const text = uniqueText('AC-01 completar iniciada');
    const [task] = await seed(page, [text]);
    // Una tarea iniciada: se inicia por la API (US-008) y se recarga la pantalla.
    const started = await page.request.post(startPath(task.id));
    expect(started.status()).toBe(200);
    const startedAt = ((await started.json()) as Task).startedAt!;
    await page.reload();
    await expect(taskItems(page)).toHaveCount(1);
    const item = itemOf(page, text);

    // Antes: «Completar», con su nombre accesible, la línea de inicio y ninguna sección «Completadas».
    await expect(startedTime(item)).toHaveText(startedLabel(startedAt, COSTA_RICA));
    await expectPendingItem(item, text);
    await expect(completedHeading(page)).toHaveCount(0);

    const done = await pressComplete(page, item, task.id);
    expect(done.id).toBe(task.id);
    expect(done.text).toBe(text);
    expect(done.createdAt).toBe(task.createdAt);
    expect(done.startedAt).toBe(startedAt);
    // La hora la fijó el servidor, en el momento de recibir la acción.
    expect(done.completedAt! >= startedAt).toBe(true);
    expect(Math.abs(Date.parse(done.completedAt!) - Date.now())).toBeLessThan(10 * 60_000);
    const seconds = elapsedSeconds(done);
    expect(seconds, 'la prueba completa la tarea segundos después de iniciarla').toBeLessThan(60);

    await expect(completedHeading(page)).toBeVisible();
    await expectCompletedItem(page, text, done.completedAt!, `Duró ${seconds} s`);
    // Las fechas de creación y de inicio siguen ahí, y la de fin va debajo de ellas.
    const completed = completedItemOf(page, text);
    await expect(createdTime(completed)).toHaveText(createdLabel(task.createdAt, COSTA_RICA));
    await expect(startedTime(completed)).toHaveText(startedLabel(startedAt, COSTA_RICA));
    const created = await createdTime(completed).boundingBox();
    const startedBox = await startedTime(completed).boundingBox();
    const endBox = await completedTime(completed).boundingBox();
    expect(created, 'la fecha de creación tiene caja').not.toBeNull();
    expect(startedBox, 'la hora de inicio tiene caja').not.toBeNull();
    expect(endBox, 'la hora de fin tiene caja').not.toBeNull();
    expect(startedBox!.y).toBeGreaterThanOrEqual(created!.y + created!.height - 1);
    expect(endBox!.y).toBeGreaterThanOrEqual(startedBox!.y + startedBox!.height - 1);

    // Al recargar, la misma.
    await page.reload();
    await expect(completedItems(page)).toHaveCount(1);
    await expectCompletedItem(page, text, done.completedAt!, `Duró ${seconds} s`);

    // Desde otro navegador (otro contexto, misma zona horaria): la misma.
    const other = await browser.newContext({ baseURL: BASE_URL, timezoneId: COSTA_RICA });
    try {
      const otherPage = await other.newPage();
      await otherPage.goto('/');
      await expect(loginHeading(otherPage)).toBeVisible();
      await signIn(otherPage, USERNAME, PASSWORD);
      await expect(completedItems(otherPage)).toHaveCount(1);
      await expectCompletedItem(otherPage, text, done.completedAt!, `Duró ${seconds} s`);
    } finally {
      await other.close();
    }
  },
);

test(
  'AC-01 la API entrega cada tarea con completedAt null hasta completarla; POST /api/tasks/{id}/complete responde 200 con la tarea completa y la hora que fija el servidor (ignora el cuerpo), sin tocar startedAt, y la lista la entrega igual y en el mismo orden',
  { tag: ['@US-009', '@US-009-AC-01'] },
  async () => {
    await createAccount();
    const api = await apiLogin();
    try {
      // Las tareas nuevas se entregan sin completar, en el 201 y en la lista (también las de antes).
      const first = await apiCreateTask(api, uniqueText('AC-01 api primera'));
      const second = await apiCreateTask(api, uniqueText('AC-01 api segunda'));
      const third = await apiCreateTask(api, uniqueText('AC-01 api iniciada'));
      expect(first.completedAt).toBeNull();
      const startedResponse = await api.post(startPath(third.id));
      expect(startedResponse.status()).toBe(200);
      const startedAt = ((await startedResponse.json()) as Task).startedAt;
      expect(String(startedAt)).toMatch(ISO_UTC_MS);
      expect(
        (await apiTaskList(api)).map(({ id, startedAt: s, completedAt }) => ({ id, s, completedAt })),
      ).toEqual([
        { id: third.id, s: startedAt, completedAt: null },
        { id: second.id, s: null, completedAt: null },
        { id: first.id, s: null, completedAt: null },
      ]);

      // Completar una tarea sin iniciar: 200 con la tarea completa; la hora es del servidor.
      const response = await api.post(completePath(first.id), {
        data: { completedAt: '2000-01-01T00:00:00.000Z', startedAt: '2000-01-01T00:00:00.000Z' },
      });
      expect(response.status()).toBe(200);
      const done = (await response.json()) as Task;
      // Neutral ante US-007 (que agrega `deletedAt`): trae al menos los campos de US-005 a US-009 y
      // se comparan solo esos.
      expect(Object.keys(done)).toEqual(
        expect.arrayContaining(['completedAt', 'createdAt', 'id', 'startedAt', 'text']),
      );
      expect({
        id: done.id,
        text: done.text,
        createdAt: done.createdAt,
        startedAt: done.startedAt,
        completedAt: done.completedAt,
      }).toEqual({
        id: first.id,
        text: first.text,
        createdAt: first.createdAt,
        startedAt: null,
        completedAt: done.completedAt,
      });
      expect(String(done.completedAt)).toMatch(ISO_UTC_MS);
      expect(done.completedAt).not.toBe('2000-01-01T00:00:00.000Z');
      expect(done.completedAt! >= first.createdAt).toBe(true);
      expect(Math.abs(Date.parse(done.completedAt!) - Date.now())).toBeLessThan(10 * 60_000);

      // Completar una iniciada: no toca `startedAt`.
      const startedDone = (await (await api.post(completePath(third.id))).json()) as Task;
      expect(startedDone.startedAt).toBe(startedAt);
      expect(String(startedDone.completedAt)).toMatch(ISO_UTC_MS);
      expect(startedDone.completedAt! >= startedAt!).toBe(true);

      // La lista las entrega con su hora, la otra sigue sin completar, y el orden no cambia.
      expect(await apiTaskList(api)).toEqual([
        { ...third, startedAt, completedAt: startedDone.completedAt },
        { ...second, completedAt: null },
        { ...first, completedAt: done.completedAt },
      ]);
    } finally {
      await api.dispose();
    }
  },
);

test(
  'AC-01 completar una tarea que no existe, o con un id que no es un entero positivo, responde 404 not_found sin cambiar nada; otro método responde 405',
  { tag: ['@US-009', '@US-009-AC-01'] },
  async () => {
    await createAccount();
    const api = await apiLogin();
    try {
      const task = await apiCreateTask(api, uniqueText('AC-01 api 404'));

      for (const id of ['999999', '0', '-1', 'abc', '1.5', '99999999999999999999']) {
        const response = await api.post(completePath(id));
        expect(response.status(), `POST /complete con id «${id}»`).toBe(404);
        expect((await response.json()).error.code, `POST /complete con id «${id}»`).toBe('not_found');
      }
      for (const method of ['get', 'put', 'patch', 'delete'] as const) {
        const response = await api[method](completePath(task.id));
        expect(response.status(), `${method.toUpperCase()} /complete`).toBe(405);
      }

      // Nada cambió: la tarea sigue sin completar (y la lista ya la entrega con `completedAt`).
      expect(
        (await apiTaskList(api)).map(({ id, completedAt }) => ({ id, completedAt })),
      ).toEqual([{ id: task.id, completedAt: null }]);
    } finally {
      await api.dispose();
    }
  },
);

// ---------------------------------------------------------------------------------------------
// AC-02
// ---------------------------------------------------------------------------------------------

test(
  'AC-02 al pulsar «Completar» en una tarea sin iniciar pasa a «Completadas» tachada, con «Completada el …», sin «Iniciada el …» ni «Duró …» y sin «Iniciar» ni «Completar»; se ve igual al recargar',
  { tag: ['@US-009', '@US-009-AC-02'] },
  async ({ page }) => {
    const text = uniqueText('AC-02 completar sin iniciar');
    const [task] = await seed(page, [text]);
    const item = itemOf(page, text);
    // Antes: tiene «Iniciar» y «Completar» a la vez (D-02), y ninguna línea de fin.
    await expect(startButton(item)).toHaveText('Iniciar');
    await expectPendingItem(item, text);

    const done = await pressComplete(page, item, task.id);
    expect(done.startedAt).toBeNull();

    await expectCompletedItem(page, text, done.completedAt!, null);
    // Ausencia de la línea de inicio, después del ancla positiva (la línea de fin ya está).
    const completed = completedItemOf(page, text);
    await expect(startedTime(completed)).toHaveCount(0);
    await expect(createdTime(completed)).toHaveText(createdLabel(task.createdAt, COSTA_RICA));

    await page.reload();
    await expect(completedItems(page)).toHaveCount(1);
    await expectCompletedItem(page, text, done.completedAt!, null);
    await expect(startedTime(completedItemOf(page, text))).toHaveCount(0);
  },
);

test(
  'AC-02 completar una tarea sin iniciar por la API la deja con startedAt null, e iniciar una tarea completada responde 200 con la tarea como está',
  { tag: ['@US-009', '@US-009-AC-02'] },
  async ({ app }) => {
    await createAccount();
    const api = await apiLogin();
    try {
      const task = await apiCreateTask(api, uniqueText('AC-02 api'));
      const done = (await (await api.post(completePath(task.id))).json()) as Task;
      expect(done.startedAt).toBeNull();
      expect(String(done.completedAt)).toMatch(ISO_UTC_MS);

      // Iniciar una tarea completada no cambia nada: 200 con la tarea como está.
      const start = await api.post(startPath(task.id));
      expect(start.status()).toBe(200);
      expect(await start.json()).toEqual(done);
      expect(taskStartedAt(app.dbPath, task.id)).toBeNull();
      expect(taskCompletedAt(app.dbPath, task.id)).toBe(done.completedAt);
      expect(await apiTaskList(api)).toEqual([done]);
    } finally {
      await api.dispose();
    }
  },
);

test(
  'AC-02 una tarea completada se puede seguir editando: «Editar» sigue, el texto nuevo se guarda y la tarea sigue en «Completadas» con la misma hora de fin',
  { tag: ['@US-009', '@US-009-AC-02'] },
  async ({ page }) => {
    const text = uniqueText('AC-02 editar completada');
    const corrected = uniqueText('AC-02 editada completada');
    const [task] = await seed(page, [text]);
    const done = (await (await page.request.post(completePath(task.id))).json()) as Task;
    await page.reload();
    await expect(completedItems(page)).toHaveCount(1);

    // Una tarea en edición ya no tiene su texto como contenido: se la encuentra por su posición.
    const item = completedItems(page).first();
    await expect(editButton(item)).toBeVisible();
    await openEdit(item);
    await editField(item).fill(corrected);
    await expect(saveButton(item)).toBeVisible();
    const response = await pressSave(page, item);
    expect(response.status()).toBe(200);
    const saved = (await response.json()) as Task;
    expect(saved.text).toBe(corrected);
    expect(saved.completedAt).toBe(done.completedAt);

    await expectCompletedItem(page, corrected, done.completedAt!, null);
    await expect(completedItems(page)).toHaveCount(1);
    expect((await listedTask(page, task.id)).completedAt).toBe(done.completedAt);
  },
);

// ---------------------------------------------------------------------------------------------
// AC-03
// ---------------------------------------------------------------------------------------------

// Dos instantes de fin cerca de la medianoche UTC (fin de año y comienzo de marzo), con su duración, y
// las horas locales esperadas en cada zona, calculadas a mano (las mismas de US-005 y US-008).
const NEAR_MIDNIGHT = {
  finDeAño: { completed: '2026-12-31T23:30:00.000Z', seconds: 93_784, duration: 'Duró 1 d 2 h 3 min 4 s' },
  marzo: { completed: '2026-03-01T00:30:00.000Z', seconds: 3_605, duration: 'Duró 1 h 5 s' },
} as const;

const ZONES: { zone: string; offset: string; expected: Record<keyof typeof NEAR_MIDNIGHT, string> }[] = [
  {
    zone: 'UTC',
    offset: 'UTC+0',
    expected: {
      finDeAño: 'Completada el 31 dic 2026, 23:30',
      marzo: 'Completada el 1 mar 2026, 00:30',
    },
  },
  {
    zone: 'America/Costa_Rica',
    offset: 'UTC−6, el día anterior',
    expected: {
      finDeAño: 'Completada el 31 dic 2026, 17:30',
      marzo: 'Completada el 28 feb 2026, 18:30',
    },
  },
  {
    zone: 'Asia/Tokyo',
    offset: 'UTC+9, el día y el año siguientes',
    expected: {
      finDeAño: 'Completada el 1 ene 2027, 08:30',
      marzo: 'Completada el 1 mar 2026, 09:30',
    },
  },
  {
    zone: 'Pacific/Kiritimati',
    offset: 'UTC+14',
    expected: {
      finDeAño: 'Completada el 1 ene 2027, 13:30',
      marzo: 'Completada el 1 mar 2026, 14:30',
    },
  },
  {
    zone: 'Asia/Kolkata',
    offset: 'UTC+5:30, media hora',
    expected: {
      finDeAño: 'Completada el 1 ene 2027, 05:00',
      marzo: 'Completada el 1 mar 2026, 06:00',
    },
  },
  {
    zone: 'America/New_York',
    offset: 'con horario de verano (UTC−5 y UTC−4)',
    expected: {
      finDeAño: 'Completada el 31 dic 2026, 18:30',
      marzo: 'Completada el 28 feb 2026, 19:30',
    },
  },
];

for (const { zone, offset, expected } of ZONES) {
  test(
    `AC-03 una tarea completada cerca de la medianoche se ve con la fecha y la hora de fin locales de un equipo en ${zone} (${offset}) y con la misma duración que en cualquier otra zona`,
    { tag: ['@US-009', '@US-009-AC-03'] },
    async ({ browser, app }) => {
      await createAccount();
      const api = await apiLogin();
      const entries: { key: keyof typeof NEAR_MIDNIGHT; text: string }[] = [];
      try {
        for (const key of Object.keys(NEAR_MIDNIGHT) as (keyof typeof NEAR_MIDNIGHT)[]) {
          const text = uniqueText(`AC-03 ${key}`);
          const task = await apiCreateTask(api, text);
          const { completed, seconds } = NEAR_MIDNIGHT[key];
          // Inicio y fin se fijan en la base de la prueba, sin simular la respuesta del servidor.
          setTaskStartedAt(app.dbPath, task.id, shifted(completed, -seconds * 1000));
          setTaskCompletedAt(app.dbPath, task.id, completed);
          entries.push({ key, text });
        }
      } finally {
        await api.dispose();
      }

      const context = await browser.newContext({ baseURL: BASE_URL, timezoneId: zone });
      try {
        const page = await context.newPage();
        await page.goto('/');
        await expect(loginHeading(page)).toBeVisible();
        await signIn(page, USERNAME, PASSWORD);
        await expect(completedItems(page)).toHaveCount(entries.length);

        for (const { key, text } of entries) {
          const item = completedItemOf(page, text);
          const { completed, duration } = NEAR_MIDNIGHT[key];
          // La tabla calculada a mano y la del navegador (`Intl`) dicen lo mismo.
          expect(completedLabel(completed, zone)).toBe(expected[key]);
          await expect(completedTime(item)).toHaveText(expected[key]);
          await expect(completedTime(item)).toHaveAttribute('datetime', completed);
          await expect(durationLine(item)).toHaveText(duration);
          await expect(completeButton(item)).toHaveCount(0);
        }
      } finally {
        await context.close();
      }
    },
  );
}

// La duración, de mayor a menor unidad, sin las que valen 0, con los segundos cortados hacia abajo.
const DURATIONS: { elapsedMs: number; expected: string; note: string }[] = [
  { elapsedMs: 4_625_000, expected: 'Duró 1 h 17 min 5 s', note: 'horas, minutos y segundos' },
  { elapsedMs: 93_784_000, expected: 'Duró 1 d 2 h 3 min 4 s', note: 'las cuatro unidades' },
  { elapsedMs: 3_605_000, expected: 'Duró 1 h 5 s', note: 'sin minutos' },
  { elapsedMs: 86_405_000, expected: 'Duró 1 d 5 s', note: 'sin horas ni minutos' },
  { elapsedMs: 86_400_000, expected: 'Duró 1 d', note: 'un día exacto' },
  { elapsedMs: 864_000_000, expected: 'Duró 10 d', note: 'más de un día' },
  { elapsedMs: 3_600_000, expected: 'Duró 1 h', note: 'una hora exacta' },
  { elapsedMs: 60_000, expected: 'Duró 1 min', note: 'un minuto exacto' },
  { elapsedMs: 3_661_000, expected: 'Duró 1 h 1 min 1 s', note: 'tres unidades de 1' },
  { elapsedMs: 59_000, expected: 'Duró 59 s', note: 'solo segundos' },
  { elapsedMs: 59_999, expected: 'Duró 59 s', note: 'los segundos se cortan hacia abajo' },
  { elapsedMs: 999, expected: 'Duró 0 s', note: 'menos de un segundo' },
  { elapsedMs: 0, expected: 'Duró 0 s', note: 'inicio y fin en el mismo instante' },
  { elapsedMs: -5_000, expected: 'Duró 0 s', note: 'el fin guardado antes del inicio' },
];

test(
  'AC-03 la duración se lee en días, horas, minutos y segundos, sin las unidades que valen 0, con los segundos cortados hacia abajo y «Duró 0 s» si duró menos de un segundo',
  { tag: ['@US-009', '@US-009-AC-03'] },
  async ({ page, app }) => {
    const saved = await seed(page, DURATIONS.map(({ note }) => uniqueText(`AC-03 duración ${note}`)));
    const completed = '2026-12-09T15:15:00.000Z';
    const rows = DURATIONS.map((entry, index) => ({ ...entry, task: saved[index] }));
    for (const { task, elapsedMs } of rows) {
      setTaskStartedAt(app.dbPath, task.id, shifted(completed, -elapsedMs));
      setTaskCompletedAt(app.dbPath, task.id, completed);
    }
    await page.reload();
    await expect(completedItems(page)).toHaveCount(rows.length);

    for (const { task, expected, note } of rows) {
      const item = completedItemOf(page, task.text);
      await expect(durationLine(item), note).toHaveText(expected);
    }
  },
);

// ---------------------------------------------------------------------------------------------
// AC-04
// ---------------------------------------------------------------------------------------------

test(
  'AC-04 al completar dos tareas, una después de otra, la última completada queda arriba en «Completadas», las pendientes conservan su orden y, con todas completadas, se lee «No hay tareas pendientes.»',
  { tag: ['@US-009', '@US-009-AC-04'] },
  async ({ page }) => {
    const oldest = uniqueText('AC-04 antigua');
    const middle = uniqueText('AC-04 media');
    const newest = uniqueText('AC-04 reciente');
    const [oldestTask, middleTask, newestTask] = await seed(page, [oldest, middle, newest]);
    await expectTaskTexts(page, [newest, middle, oldest]);
    // Sin ninguna completada, la sección no se ve (ancla: las pendientes ya están).
    await expect(completedHeading(page)).toHaveCount(0);
    await expect(completedList(page)).toHaveCount(0);

    // Se completa la del medio y después la más antigua.
    const first = await pressComplete(page, itemOf(page, middle), middleTask.id);
    await expect(completedItems(page)).toHaveCount(1);
    await expectCompletedItem(page, middle, first.completedAt!, null);
    await expectTaskTexts(page, [newest, oldest]);
    await expect(completedHeading(page)).toBeVisible();

    const second = await pressComplete(page, itemOf(page, oldest), oldestTask.id);
    expect(second.completedAt! > first.completedAt!).toBe(true);

    for (const reloaded of [false, true]) {
      if (reloaded) {
        await page.reload();
        await expect(taskItems(page)).toHaveCount(1);
      }
      // La última completada arriba; las pendientes, como estaban.
      await expect(taskTextOfItem(completedItems(page))).toHaveText([oldest, middle]);
      await expectTaskTexts(page, [newest]);
      await expectCompletedItem(page, oldest, second.completedAt!, null);
      await expectCompletedItem(page, middle, first.completedAt!, null);
    }

    // La sección está debajo de las pendientes.
    const pending = await taskItems(page).first().boundingBox();
    const heading = await completedHeading(page).boundingBox();
    const firstCompleted = await completedItems(page).first().boundingBox();
    expect(pending, 'la tarea pendiente tiene caja').not.toBeNull();
    expect(heading, 'el encabezado «Completadas» tiene caja').not.toBeNull();
    expect(firstCompleted, 'la primera completada tiene caja').not.toBeNull();
    expect(heading!.y).toBeGreaterThanOrEqual(pending!.y + pending!.height - 1);
    expect(firstCompleted!.y).toBeGreaterThanOrEqual(heading!.y + heading!.height - 1);
    await expect(tasksHeading(page)).toBeVisible();

    // Con todas completadas: el aviso en las pendientes, y la última completada arriba.
    const third = await pressComplete(page, itemOf(page, newest), newestTask.id);
    await expect(emptyMessage(page)).toHaveText(EMPTY_LIST);
    await expect(taskItems(page)).toHaveCount(0);
    await expect(taskTextOfItem(completedItems(page))).toHaveText([newest, oldest, middle]);
    await expectCompletedItem(page, newest, third.completedAt!, null);

    await page.reload();
    await expect(emptyMessage(page)).toHaveText(EMPTY_LIST);
    await expect(taskTextOfItem(completedItems(page))).toHaveText([newest, oldest, middle]);
  },
);

test(
  'AC-04 «Completadas» se ordena por la hora de fin, no por la de creación, y con la misma hora de fin queda arriba la tarea con el id mayor; las pendientes siguen con la más reciente arriba',
  { tag: ['@US-009', '@US-009-AC-04'] },
  async ({ page, app }) => {
    const texts = ['uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis'].map((name) =>
      uniqueText(`AC-04 orden ${name}`),
    );
    const saved = await seed(page, texts);
    // `seis` sigue pendiente. El fin de cada una se fija en la base, en un orden distinto al de creación.
    const ends = [
      '2026-12-09T12:00:00.000Z',
      '2026-12-09T14:00:00.000Z',
      '2026-12-09T13:00:00.000Z',
      '2026-12-09T11:00:00.000Z',
      '2026-12-09T11:00:00.000Z',
    ];
    ends.forEach((iso, index) => setTaskCompletedAt(app.dbPath, saved[index].id, iso));
    await page.reload();
    await expect(completedItems(page)).toHaveCount(5);

    // Arriba la de fin más reciente (dos, 14:00; tres, 13:00; uno, 12:00) y, con el mismo fin
    // (cuatro y cinco, 11:00), la de id mayor primero.
    await expect(taskTextOfItem(completedItems(page))).toHaveText([
      texts[1],
      texts[2],
      texts[0],
      texts[4],
      texts[3],
    ]);
    await expectTaskTexts(page, [texts[5]]);
    // La API entrega las tareas en el mismo orden de siempre (id descendente): la pantalla las ordena.
    expect((await apiTaskList(page.request)).map(({ id }) => id)).toEqual(
      [...saved].reverse().map(({ id }) => id),
    );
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
    `AC-05 si el primer intento falla (${failure}) y el siguiente funciona, se ve «Completando…» sin aceptar un segundo clic, y después la tarea completada, sin ningún aviso`,
    { tag: ['@US-009', '@US-009-AC-05'] },
    async ({ page }) => {
      const text = uniqueText('AC-05 reintento');
      const [task] = await seedWithClock(page, [text]);
      const item = itemOf(page, text);
      const net = await routeComplete(page, [step, 'pass']);

      await clearTimers(page);
      await expectPendingItem(item, text);
      await clickComplete(item);

      // Mientras tanto: «Completando…», sin poder pulsarlo, y el reintento a 1 s.
      await expect(completeButton(item)).toHaveText('Completando…');
      await expect(completeButton(item)).toHaveAccessibleName(`Completando…: ${text}`);
      await expect(completeButton(item)).toHaveAttribute('aria-disabled', 'true');
      await expectRetryDelays(page, [1000]);
      expect(net.attempts()).toBe(1);

      // Un segundo clic no hace nada: no sale otra petición.
      await completeButton(item)
        .click({ force: true, timeout: 2_000 })
        .catch(() => undefined);
      await net.settle();
      expect(net.attempts()).toBe(1);
      await expect(completeButton(item)).toHaveText('Completando…');
      // Ausencias, después del ancla positiva («Completando…»).
      await expect(completeFailure(item)).toHaveCount(0);
      await expect(completedHeading(page)).toHaveCount(0);

      // El reintento llega a 1 s, no antes.
      await page.clock.runFor(999);
      await net.settle();
      expect(net.attempts()).toBe(1);
      await expect(completeButton(item)).toHaveText('Completando…');

      const response = waitForComplete(page, task.id);
      await page.clock.runFor(1);
      const done = (await (await response).json()) as Task;
      expect(net.attempts()).toBe(2);

      await expectCompletedItem(page, text, done.completedAt!, null);
      await expect(page.getByRole('alert')).toHaveCount(0);
      expect((await listedTask(page, task.id)).completedAt).toBe(done.completedAt);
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
    `AC-06 si los tres intentos de completar fallan (${failure}), a 1 s y a 2 s, se lee «No se pudo completar la tarea. Intentar de nuevo.» con la tarea pendiente y «Completar» disponible; al pulsarlo otra vez el aviso desaparece y la tarea queda completada`,
    { tag: ['@US-009', '@US-009-AC-06'] },
    async ({ page }) => {
      const text = uniqueText('AC-06 tres fallos');
      const [task] = await seedWithClock(page, [text]);
      const item = itemOf(page, text);
      const net = await routeComplete(page, [...steps]);

      await clearTimers(page);
      await clickComplete(item);
      await expect(completeButton(item)).toHaveText('Completando…');
      await expectRetryDelays(page, [1000]);
      expect(net.attempts()).toBe(1);

      // Segundo intento a 1 s; tercero 2 s después.
      await page.clock.runFor(1000);
      await expect.poll(() => net.attempts()).toBe(2);
      await expectRetryDelays(page, [1000, 2000]);
      await expect(completeButton(item)).toHaveText('Completando…');
      await expect(completeFailure(item)).toHaveCount(0);
      await page.clock.runFor(1999);
      await net.settle();
      expect(net.attempts()).toBe(2);
      await expect(completeFailure(item)).toHaveCount(0);
      await page.clock.runFor(1);

      // El aviso, dentro del elemento de la tarea; la tarea pendiente y «Completar» disponible.
      await expect(completeFailure(item)).toHaveText(COMPLETE_FAILURE);
      expect(net.attempts()).toBe(3);
      await expect(completeButton(item)).toHaveText('Completar');
      await expect(completeButton(item)).not.toHaveAttribute('aria-disabled', 'true');
      await expect(completeButton(item)).toBeFocused();
      await expect(completedTime(item)).toHaveCount(0);
      await expect(completedHeading(page)).toHaveCount(0);
      expect((await listedTask(page, task.id)).completedAt).toBeNull();

      // No hay un cuarto intento por su cuenta.
      await page.clock.runFor(10_000);
      await net.settle();
      expect(net.attempts()).toBe(3);
      expect(await retryDelays(page)).toEqual([1000, 2000]);
      await expect(completeFailure(item)).toHaveText(COMPLETE_FAILURE);

      // Con el servidor disponible: al pulsarlo el aviso desaparece (aunque la respuesta aún no
      // llegue) y la tarea queda completada.
      net.setFallback('hold');
      await clickComplete(item);
      await expect(completeButton(item)).toHaveText('Completando…');
      // Ausencia, después del ancla positiva («Completando…»).
      await expect(completeFailure(item)).toHaveCount(0);
      const response = waitForComplete(page, task.id);
      net.release();
      const done = (await (await response).json()) as Task;

      await expectCompletedItem(page, text, done.completedAt!, null);
      await expect(page.getByRole('alert')).toHaveCount(0);
      expect(net.attempts()).toBe(4);
      expect((await listedTask(page, task.id)).completedAt).toBe(done.completedAt);
    },
  );
}

for (const [label, step] of [
  ['una respuesta 404', '404'],
  ['un 200 cuyo cuerpo no es una tarea', 'noTask'],
] as const) {
  test(
    `AC-06 ${label} muestra el aviso sin reintentar (D-06), con la tarea pendiente y «Completar» disponible`,
    { tag: ['@US-009', '@US-009-AC-06'] },
    async ({ page }) => {
      const text = uniqueText('AC-06 sin reintento');
      const [task] = await seedWithClock(page, [text]);
      const item = itemOf(page, text);
      const net = await routeComplete(page, [step]);

      await clearTimers(page);
      await clickComplete(item);

      await expect(completeFailure(item)).toHaveText(COMPLETE_FAILURE);
      await expect(completeButton(item)).toHaveText('Completar');
      await expect(completedTime(item)).toHaveCount(0);
      await expect(completedHeading(page)).toHaveCount(0);
      // Sin reintentos: ni espera programada ni otra petición, aunque pase el tiempo.
      await page.clock.runFor(10_000);
      await net.settle();
      expect(net.attempts()).toBe(1);
      expect(await retryDelays(page)).toEqual([]);
      expect((await listedTask(page, task.id)).completedAt).toBeNull();
    },
  );
}

// ---------------------------------------------------------------------------------------------
// AC-07
// ---------------------------------------------------------------------------------------------

/** Un instante anterior a cualquier hora real de la prueba: lo que «ya estaba guardado». */
const EARLIER = '2026-12-08T10:15:30.000Z';

test(
  'AC-07 si el servidor guardó el fin pero la respuesta no llegó, la tarea muestra la hora del primer intento, la misma que se ve al recargar',
  { tag: ['@US-009', '@US-009-AC-07'] },
  async ({ page, app }) => {
    const text = uniqueText('AC-07 respuesta perdida');
    const [task] = await seedWithClock(page, [text]);
    const item = itemOf(page, text);
    const net = await routeComplete(page, ['lost', 'pass']);

    await clearTimers(page);
    await clickComplete(item);
    await expect(completeButton(item)).toHaveText('Completando…');
    await expectRetryDelays(page, [1000]);
    // El primer intento llegó al servidor y guardó la hora; la pantalla no la recibió.
    await expect(completedHeading(page)).toHaveCount(0);
    const first = taskCompletedAt(app.dbPath, task.id);
    expect(String(first)).toMatch(ISO_UTC_MS);
    expect(Math.abs(Date.parse(first!) - Date.now())).toBeLessThan(10 * 60_000);

    const response = waitForComplete(page, task.id);
    await page.clock.runFor(1000);
    const retried = (await (await response).json()) as Task;
    expect(net.attempts()).toBe(2);

    // La hora que se ve es la del primer intento, y no cambió en la base.
    expect(retried.completedAt).toBe(first);
    await expectCompletedItem(page, text, first!, null);
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(taskCompletedAt(app.dbPath, task.id)).toBe(first);

    // Al recargar, la misma.
    await page.clock.resume();
    await page.reload();
    await expect(completedItems(page)).toHaveCount(1);
    await expectCompletedItem(page, text, first!, null);
  },
);

test(
  'AC-07 con el fin ya guardado desde antes del reintento, la tarea muestra esa hora guardada (y la duración hasta ella) y no la del momento del reintento',
  { tag: ['@US-009', '@US-009-AC-07'] },
  async ({ page, app }) => {
    const text = uniqueText('AC-07 hora guardada');
    const [task] = await seedWithClock(page, [text]);
    const item = itemOf(page, text);
    const net = await routeComplete(page, ['lost', 'pass']);

    await clearTimers(page);
    await clickComplete(item);
    await expectRetryDelays(page, [1000]);
    expect(taskCompletedAt(app.dbPath, task.id)).toMatch(ISO_UTC_MS);
    // Se pone la hora guardada en un instante anterior, como si el primer intento hubiera llegado
    // mucho antes (con un inicio una hora y cuarto antes): el reintento no puede cambiarla ni mostrar
    // la hora del momento.
    setTaskStartedAt(app.dbPath, task.id, '2026-12-08T09:00:00.000Z');
    setTaskCompletedAt(app.dbPath, task.id, EARLIER);

    const response = waitForComplete(page, task.id);
    await page.clock.runFor(1000);
    expect(((await (await response).json()) as Task).completedAt).toBe(EARLIER);
    expect(net.attempts()).toBe(2);

    await expectCompletedItem(page, text, EARLIER, 'Duró 1 h 15 min 30 s');
    expect(taskCompletedAt(app.dbPath, task.id)).toBe(EARLIER);
    await page.clock.resume();
    await page.reload();
    await expect(completedItems(page)).toHaveCount(1);
    await expectCompletedItem(page, text, EARLIER, 'Duró 1 h 15 min 30 s');
  },
);

test(
  'AC-07 completar una tarea ya completada responde 200 con su hora de siempre y no la cambia',
  { tag: ['@US-009', '@US-009-AC-07'] },
  async ({ app }) => {
    await createAccount();
    const api = await apiLogin();
    try {
      const task = await apiCreateTask(api, uniqueText('AC-07 api'));
      const first = await api.post(completePath(task.id));
      expect(first.status()).toBe(200);
      const completedAt = ((await first.json()) as Task).completedAt;
      expect(String(completedAt)).toMatch(ISO_UTC_MS);

      // Otra vez, con otro cuerpo: la misma hora.
      const again = await api.post(completePath(task.id), {
        data: { completedAt: '2000-01-01T00:00:00.000Z' },
      });
      expect(again.status()).toBe(200);
      expect(await again.json()).toEqual({ ...task, completedAt });

      // Con una hora guardada de antes: la devuelve y la conserva.
      setTaskCompletedAt(app.dbPath, task.id, EARLIER);
      const third = await api.post(completePath(task.id));
      expect(third.status()).toBe(200);
      expect(((await third.json()) as Task).completedAt).toBe(EARLIER);
      expect(taskCompletedAt(app.dbPath, task.id)).toBe(EARLIER);
      expect((await apiTaskList(api)).map(({ completedAt: value }) => value)).toEqual([EARLIER]);
    } finally {
      await api.dispose();
    }
  },
);

// ---------------------------------------------------------------------------------------------
// AC-08
// ---------------------------------------------------------------------------------------------

test(
  'AC-08 si la sesión venció, al pulsar «Completar» se vuelve a la pantalla de entrar, sin reintentos, y al entrar de nuevo la tarea sigue pendiente',
  { tag: ['@US-009', '@US-009-AC-08'] },
  async ({ page, app }) => {
    const text = uniqueText('AC-08 sesión vencida');
    const [task] = await seedWithClock(page, [text]);
    const item = itemOf(page, text);
    const net = await routeComplete(page, []);

    // La sesión vence en la base de la prueba; la pantalla todavía no lo sabe.
    expireSessions(app.dbPath);
    await clearTimers(page);
    await clickComplete(item);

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

    // Al entrar de nuevo, la tarea sigue pendiente.
    await page.clock.resume();
    await signIn(page, USERNAME, PASSWORD);
    await expect(taskItems(page)).toHaveCount(1);
    await expectPendingItem(itemOf(page, text), text);
    await expect(completedHeading(page)).toHaveCount(0);
    expect((await listedTask(page, task.id)).completedAt).toBeNull();
    expect(taskCompletedAt(app.dbPath, task.id)).toBeNull();
  },
);

test(
  'AC-08 completar una tarea sin sesión, con una cookie desconocida o con una sesión cerrada responde 401 unauthorized y no la completa',
  { tag: ['@US-009', '@US-009-AC-08'] },
  async ({ app }) => {
    await createAccount();
    const owner = await apiLogin();
    const anonymous = await newApiContext();
    const unknown = await newApiContext({ Cookie: 'aes_session=cookie-que-no-existe' });
    const closed = await apiLogin();
    try {
      const task = await apiCreateTask(owner, uniqueText('AC-08 api'));
      expect((await closed.delete(SESSION_PATH)).status()).toBe(204);

      for (const [label, api] of [
        ['sin cookie', anonymous],
        ['con una cookie desconocida', unknown],
        ['con una sesión cerrada', closed],
      ] as const) {
        const response = await api.post(completePath(task.id));
        expect(response.status(), `POST /complete ${label}`).toBe(401);
        expect((await response.json()).error.code, `POST /complete ${label}`).toBe('unauthorized');
      }

      // La tarea sigue sin completar.
      expect(taskCompletedAt(app.dbPath, task.id)).toBeNull();
      expect((await owner.get(TASKS_PATH)).status()).toBe(200);
      expect((await apiTaskList(owner)).map(({ completedAt }) => completedAt)).toEqual([null]);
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
    `AC-09 en ${name} la lista con tareas pendientes y completadas, también con una palabra de 500 letras y con el aviso de fallo, se ve completa sin desplazamiento horizontal y sin incumplimientos WCAG 2.2 AA`,
    { tag: ['@US-009', '@US-009-AC-09'] },
    async ({ page, app }) => {
      await page.setViewportSize(size);
      await installClock(page);
      const doneLong = 'W'.repeat(500);
      const doneStarted = uniqueText('AC-09 completada iniciada');
      const doneNotStarted = uniqueText('AC-09 completada sin iniciar');
      const pendingStarted = uniqueText('AC-09 pendiente iniciada');
      const pendingPlain = uniqueText('AC-09 pendiente');
      const pendingLong = 'M'.repeat(500);
      const saved = await seed(page, [
        doneLong,
        doneNotStarted,
        `${doneStarted}\nsegunda línea`,
        pendingStarted,
        pendingPlain,
        pendingLong,
      ]);
      // Las tres primeras, completadas, con su inicio y fin fijados en la base de la prueba.
      setTaskStartedAt(app.dbPath, saved[0].id, '2026-12-09T14:00:00.000Z');
      setTaskCompletedAt(app.dbPath, saved[0].id, '2026-12-09T14:00:30.000Z');
      setTaskCompletedAt(app.dbPath, saved[1].id, '2026-12-09T15:00:00.000Z');
      setTaskStartedAt(app.dbPath, saved[2].id, '2026-12-09T13:57:10.456Z');
      setTaskCompletedAt(app.dbPath, saved[2].id, '2026-12-09T15:14:15.456Z');
      setTaskStartedAt(app.dbPath, saved[3].id, '2026-12-09T14:57:10.456Z');
      await page.reload();
      await expect(completedItems(page)).toHaveCount(3);
      await expect(taskItems(page)).toHaveCount(3);

      await expect(durationLine(completedItemOf(page, doneStarted))).toHaveText('Duró 1 h 17 min 5 s');
      await expect(completeButton(itemOf(page, pendingPlain))).toBeVisible();
      await expect(completeButton(itemOf(page, pendingLong))).toBeVisible();
      await expectInsideViewport(page, [
        page.locator('li time'),
        durationLine(completedItems(page)),
        page.locator('li').getByRole('button'),
      ]);
      await expectNoHorizontalScroll(page);
      await expectNoWcagViolations(page);

      // Con el aviso de fallo dentro de la tarea pendiente de la palabra larga.
      await pauseClock(page);
      await routeComplete(page, ['abort', 'abort', 'abort']);
      const failing = itemOf(page, pendingLong);
      await clickComplete(failing);
      await expect
        .poll(async () => {
          await page.clock.runFor(1000);
          return completeFailure(failing).count();
        })
        .toBe(1);
      await expect(completeFailure(failing)).toHaveText(COMPLETE_FAILURE);
      // El análisis de axe usa temporizadores: el reloj vuelve a correr (no hay más esperas).
      await page.clock.resume();
      await expectInsideViewport(page, [
        page.locator('li time'),
        page.locator('li').getByRole('button'),
        completeFailure(failing),
      ]);
      await expectNoHorizontalScroll(page);
      await expectNoWcagViolations(page);
    },
  );

  test(
    `AC-09 en ${name} se completa una tarea solo con el teclado (Enter y Espacio) y el foco queda en la tarea completada`,
    { tag: ['@US-009', '@US-009-AC-09'] },
    async ({ page }) => {
      await page.setViewportSize(size);
      const older = uniqueText('AC-09 teclado antigua');
      const newer = uniqueText('AC-09 teclado reciente');
      const [olderTask, newerTask] = await seed(page, [older, newer]);

      // Tab hasta el botón de la de arriba y Enter.
      await expect(completeButton(itemOf(page, newer))).toBeVisible();
      await tabTo(page, completeButton(itemOf(page, newer)));
      await expect(completeButton(itemOf(page, newer))).toBeFocused();
      const first = waitForComplete(page, newerTask.id);
      await page.keyboard.press('Enter');
      const firstTask = (await (await first).json()) as Task;
      await expectCompletedItem(page, newer, firstTask.completedAt!, null);
      // El botón desapareció y el foco no se perdió: queda en la tarea ya completada.
      await expect(completedTime(completedItemOf(page, newer))).toBeFocused();

      // Con la pantalla recargada, Tab hasta el botón de la otra y Espacio.
      await page.reload();
      await expect(taskItems(page)).toHaveCount(1);
      await expect(completeButton(itemOf(page, older))).toBeVisible();
      await tabTo(page, completeButton(itemOf(page, older)));
      await expect(completeButton(itemOf(page, older))).toBeFocused();
      const second = waitForComplete(page, olderTask.id);
      await page.keyboard.press('Space');
      const secondTask = (await (await second).json()) as Task;
      await expectCompletedItem(page, older, secondTask.completedAt!, null);
      await expect(completedTime(completedItemOf(page, older))).toBeFocused();
      await expect(taskTextOfItem(completedItems(page))).toHaveText([older, newer]);
    },
  );
}
