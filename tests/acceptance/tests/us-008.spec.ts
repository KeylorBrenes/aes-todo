import { type Locator, type Page } from '@playwright/test';
import { test, expect, BASE_URL } from '../fixtures/app';
import { expireSessions, setTaskStartedAt, taskStartedAt } from '../support/database';
import { ISO_UTC_MS, createdLabel, startedLabel } from '../support/dates';
import { clearTimers, expectRetryDelays, installClock, pauseClock, retryDelays } from '../support/clock';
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
import {
  START_FAILURE,
  listedTask,
  routeStart,
  startButton,
  startFailure,
  startPath,
  startedTime,
  waitForStart,
} from '../support/start';
import {
  TASKS_PATH,
  apiCreateTask,
  apiTaskList,
  createdTime,
  enterApp,
  expectTaskTexts,
  itemOf,
  taskItems,
  uniqueText,
  type Task,
} from '../support/tasks';

// Pruebas de aceptación de US-008 («Iniciar una tarea»). Hablan con la app solo a través del
// contrato de interfaz de specs/US-008/plan.md: `startedAt` en GET y POST /api/tasks, la ruta
// POST /api/tasks/{id}/start y, en la pantalla, el botón «Iniciar» del `listitem`, la línea
// «Iniciada el …» (`<time>`) y el aviso de fallo. La cuenta, el inicio de sesión y crear y ver las
// tareas (US-001, US-002, US-004 y US-005) son solo el punto de partida.
//
// Cada prueba arranca su propio servidor con una base vacía (fixtures/app.ts), crea su cuenta y
// encuentra sus tareas por un texto único: nunca compara totales. Las horas fijas se ponen en la base
// de la prueba (`task.started_at`, support/database.ts), no en la respuesta del servidor; la zona
// horaria es la del contexto del navegador (`timezoneId`). Lo que espera la pantalla (los
// reintentos a 1 s y 2 s) se comprueba con el reloj simulado (support/clock.ts), sin esperar tiempo real.

// Costa Rica (UTC−6, sin horario de verano): la zona de las pruebas que no hablan de zonas.
const COSTA_RICA = 'America/Costa_Rica';
test.use({ timezoneId: COSTA_RICA });

/**
 * Parte de una cuenta nueva con la sesión iniciada y las tareas guardadas por la API (en ese orden: la
 * última queda arriba), con la pantalla ya recargada y las tareas a la vista. Devuelve lo guardado.
 */
async function seed(page: Page, texts: string[]): Promise<Task[]> {
  await enterApp(page);
  const saved: Task[] = [];
  for (const text of texts) saved.push(await apiCreateTask(page.request, text));
  await page.reload();
  await expect(taskItems(page)).toHaveCount(texts.length);
  return saved;
}

/** Lo mismo con el reloj simulado: instalado antes de abrir la app y detenido ya con las tareas a la vista. */
async function seedWithClock(page: Page, texts: string[]): Promise<Task[]> {
  await installClock(page);
  const saved = await seed(page, texts);
  await pauseClock(page);
  return saved;
}

/** La tarea ya iniciada en la pantalla: su línea «Iniciada el …», con su `datetime`, y sin el botón. */
async function expectStarted(item: Locator, iso: string, zone = COSTA_RICA): Promise<void> {
  await expect(startedTime(item)).toHaveCount(1);
  await expect(startedTime(item)).toHaveText(startedLabel(iso, zone));
  await expect(startedTime(item)).toHaveAttribute('datetime', iso);
  // Ausencia, después del ancla positiva (la línea de inicio ya está).
  await expect(startButton(item)).toHaveCount(0);
}

/** La tarea todavía sin iniciar en la pantalla: el botón «Iniciar» y ninguna línea de inicio. */
async function expectNotStarted(item: Locator, text: string): Promise<void> {
  await expect(startButton(item)).toHaveText('Iniciar');
  await expect(startButton(item)).toHaveAccessibleName(`Iniciar: ${text}`);
  await expect(startedTime(item)).toHaveCount(0);
}

/** Pulsa «Iniciar» de un elemento (antes comprueba que está a la vista: sin él, falla de inmediato). */
async function clickStart(item: Locator): Promise<void> {
  await expect(startButton(item)).toBeVisible();
  await startButton(item).click();
}

/** Pulsa «Iniciar» de un elemento y devuelve la tarea que respondió el servidor (exige el 200). */
async function pressStart(page: Page, item: Locator, id: number): Promise<Task> {
  const response = waitForStart(page, id);
  await clickStart(item);
  const task = (await (await response).json()) as Task;
  expect(String(task.startedAt), 'startedAt de la respuesta 200').toMatch(ISO_UTC_MS);
  return task;
}

/** Cada elemento está entero dentro del ancho de la pantalla. */
async function expectInsideViewport(page: Page, targets: Locator[]): Promise<void> {
  const width = await page.evaluate(() => document.documentElement.clientWidth);
  for (const target of targets) {
    const count = await target.count();
    expect(count).toBeGreaterThan(0);
    for (let index = 0; index < count; index += 1) {
      await expect(target.nth(index)).toBeVisible();
      const box = await target.nth(index).boundingBox();
      expect(box, 'el elemento tiene caja').not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    }
  }
}

// ---------------------------------------------------------------------------------------------
// AC-01
// ---------------------------------------------------------------------------------------------

test(
  'AC-01 al pulsar «Iniciar» se lee «Iniciada el …» con la hora en que se guardó, bajo la fecha de creación, ya no se ve «Iniciar», y se ve igual al recargar y desde otro navegador',
  { tag: ['@US-008', '@US-008-AC-01'] },
  async ({ page, browser }) => {
    const text = uniqueText('AC-01 iniciar');
    const [task] = await seed(page, [text]);
    const item = itemOf(page, text);

    // Antes: el botón, con su nombre accesible, y ninguna línea de inicio.
    await expectNotStarted(item, text);

    const started = await pressStart(page, item, task.id);
    expect(started.id).toBe(task.id);
    expect(started.text).toBe(text);
    expect(started.createdAt).toBe(task.createdAt);
    // La hora la fijó el servidor, en el momento de recibir el inicio.
    expect(started.startedAt! >= task.createdAt).toBe(true);
    expect(Math.abs(Date.parse(started.startedAt!) - Date.now())).toBeLessThan(10 * 60_000);

    await expectStarted(item, started.startedAt!);
    // La fecha de creación sigue ahí, y la de inicio va debajo.
    await expect(createdTime(item)).toHaveText(createdLabel(task.createdAt, COSTA_RICA));
    const created = await createdTime(item).boundingBox();
    const startedBox = await startedTime(item).boundingBox();
    expect(created, 'la fecha de creación tiene caja').not.toBeNull();
    expect(startedBox, 'la hora de inicio tiene caja').not.toBeNull();
    expect(startedBox!.y).toBeGreaterThanOrEqual(created!.y + created!.height - 1);

    // Al recargar, la misma.
    await page.reload();
    await expect(taskItems(page)).toHaveCount(1);
    await expectStarted(item, started.startedAt!);

    // Desde otro navegador (otro contexto, misma zona horaria): la misma.
    const other = await browser.newContext({ baseURL: BASE_URL, timezoneId: COSTA_RICA });
    try {
      const otherPage = await other.newPage();
      await otherPage.goto('/');
      await expect(loginHeading(otherPage)).toBeVisible();
      await signIn(otherPage, USERNAME, PASSWORD);
      await expect(taskItems(otherPage)).toHaveCount(1);
      await expectStarted(itemOf(otherPage, text), started.startedAt!);
    } finally {
      await other.close();
    }
  },
);

test(
  'AC-01 la API entrega cada tarea con startedAt null hasta iniciarla; POST /api/tasks/{id}/start responde 200 con la tarea completa y la hora que fija el servidor (ignora el cuerpo), y la lista la entrega igual',
  { tag: ['@US-008', '@US-008-AC-01'] },
  async () => {
    await createAccount();
    const api = await apiLogin();
    try {
      // Una tarea nueva se entrega sin iniciar, en el 201 y en la lista.
      const create = await api.post(TASKS_PATH, { data: { text: uniqueText('AC-01 api') } });
      expect(create.status()).toBe(201);
      const created = (await create.json()) as Task;
      expect(created.startedAt).toBeNull();
      const other = await apiCreateTask(api, uniqueText('AC-01 api otra'));
      expect((await apiTaskList(api)).map(({ id, startedAt }) => ({ id, startedAt }))).toEqual([
        { id: other.id, startedAt: null },
        { id: created.id, startedAt: null },
      ]);

      // Iniciar: 200 con la tarea completa; la hora es del servidor, no la del cuerpo.
      const response = await api.post(startPath(created.id), {
        data: { startedAt: '2000-01-01T00:00:00.000Z' },
      });
      expect(response.status()).toBe(200);
      const started = (await response.json()) as Task;
      expect(started).toEqual({
        id: created.id,
        text: created.text,
        createdAt: created.createdAt,
        startedAt: started.startedAt,
      });
      expect(String(started.startedAt)).toMatch(ISO_UTC_MS);
      expect(started.startedAt).not.toBe('2000-01-01T00:00:00.000Z');
      expect(started.startedAt! >= created.createdAt).toBe(true);
      expect(Math.abs(Date.parse(started.startedAt!) - Date.now())).toBeLessThan(10 * 60_000);

      // La lista la entrega con su hora, y la otra tarea sigue sin iniciar.
      expect(await apiTaskList(api)).toEqual([
        { ...other, startedAt: null },
        { ...created, startedAt: started.startedAt },
      ]);
    } finally {
      await api.dispose();
    }
  },
);

test(
  'AC-01 iniciar una tarea que no existe, o con un id que no es un entero positivo, responde 404 not_found sin cambiar nada; otro método responde 405',
  { tag: ['@US-008', '@US-008-AC-01'] },
  async () => {
    await createAccount();
    const api = await apiLogin();
    try {
      const task = await apiCreateTask(api, uniqueText('AC-01 api 404'));

      for (const id of ['999999', '0', '-1', 'abc', '1.5', '99999999999999999999']) {
        const response = await api.post(startPath(id));
        expect(response.status(), `POST /start con id «${id}»`).toBe(404);
        expect((await response.json()).error.code, `POST /start con id «${id}»`).toBe('not_found');
      }
      for (const method of ['get', 'put', 'patch', 'delete'] as const) {
        const response = await api[method](startPath(task.id));
        expect(response.status(), `${method.toUpperCase()} /start`).toBe(405);
      }

      // Nada cambió: la tarea sigue sin iniciar.
      expect((await apiTaskList(api)).map(({ id, startedAt }) => ({ id, startedAt }))).toEqual([
        { id: task.id, startedAt: null },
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
  'AC-02 al iniciar dos tareas, una después de otra, cada una muestra su propia hora, la tercera sigue con «Iniciar» y el orden de la lista no cambia',
  { tag: ['@US-008', '@US-008-AC-02'] },
  async ({ page }) => {
    const oldest = uniqueText('AC-02 antigua');
    const middle = uniqueText('AC-02 media');
    const newest = uniqueText('AC-02 reciente');
    const [oldestTask, middleTask] = await seed(page, [oldest, middle, newest]);
    await expectTaskTexts(page, [newest, middle, oldest]);

    // Se inicia la del medio y después la más antigua.
    const first = await pressStart(page, itemOf(page, middle), middleTask.id);
    await expectStarted(itemOf(page, middle), first.startedAt!);
    await expectTaskTexts(page, [newest, middle, oldest]);
    await expectNotStarted(itemOf(page, oldest), oldest);
    await expectNotStarted(itemOf(page, newest), newest);

    const second = await pressStart(page, itemOf(page, oldest), oldestTask.id);
    expect(second.startedAt).not.toBe(first.startedAt);
    expect(second.startedAt! > first.startedAt!).toBe(true);

    for (const reloaded of [false, true]) {
      if (reloaded) {
        await page.reload();
        await expect(taskItems(page)).toHaveCount(3);
      }
      // Cada una con su propia hora; la reciente sigue sin iniciar; el mismo orden.
      await expectStarted(itemOf(page, middle), first.startedAt!);
      await expectStarted(itemOf(page, oldest), second.startedAt!);
      await expectNotStarted(itemOf(page, newest), newest);
      await expectTaskTexts(page, [newest, middle, oldest]);
    }
  },
);

// ---------------------------------------------------------------------------------------------
// AC-03
// ---------------------------------------------------------------------------------------------

// Dos instantes cerca de la medianoche UTC (fin de año y comienzo de marzo) y las horas locales
// esperadas en cada zona, calculadas a mano (las mismas de US-005, AC-03).
const NEAR_MIDNIGHT = {
  finDeAño: '2026-12-31T23:30:00.000Z',
  marzo: '2026-03-01T00:30:00.000Z',
} as const;

const ZONES: { zone: string; offset: string; expected: Record<keyof typeof NEAR_MIDNIGHT, string> }[] = [
  {
    zone: 'UTC',
    offset: 'UTC+0',
    expected: {
      finDeAño: 'Iniciada el 31 dic 2026, 23:30',
      marzo: 'Iniciada el 1 mar 2026, 00:30',
    },
  },
  {
    zone: 'America/Costa_Rica',
    offset: 'UTC−6, el día anterior',
    expected: {
      finDeAño: 'Iniciada el 31 dic 2026, 17:30',
      marzo: 'Iniciada el 28 feb 2026, 18:30',
    },
  },
  {
    zone: 'Asia/Tokyo',
    offset: 'UTC+9, el día y el año siguientes',
    expected: {
      finDeAño: 'Iniciada el 1 ene 2027, 08:30',
      marzo: 'Iniciada el 1 mar 2026, 09:30',
    },
  },
  {
    zone: 'Pacific/Kiritimati',
    offset: 'UTC+14',
    expected: {
      finDeAño: 'Iniciada el 1 ene 2027, 13:30',
      marzo: 'Iniciada el 1 mar 2026, 14:30',
    },
  },
  {
    zone: 'Asia/Kolkata',
    offset: 'UTC+5:30, media hora',
    expected: {
      finDeAño: 'Iniciada el 1 ene 2027, 05:00',
      marzo: 'Iniciada el 1 mar 2026, 06:00',
    },
  },
  {
    zone: 'America/New_York',
    offset: 'con horario de verano (UTC−5 y UTC−4)',
    expected: {
      finDeAño: 'Iniciada el 31 dic 2026, 18:30',
      marzo: 'Iniciada el 28 feb 2026, 19:30',
    },
  },
];

for (const { zone, offset, expected } of ZONES) {
  test(
    `AC-03 una tarea iniciada cerca de la medianoche se ve con la fecha y la hora de inicio locales de un equipo en ${zone} (${offset})`,
    { tag: ['@US-008', '@US-008-AC-03'] },
    async ({ browser, app }) => {
      await createAccount();
      const api = await apiLogin();
      const entries: { key: keyof typeof NEAR_MIDNIGHT; text: string }[] = [];
      try {
        for (const key of Object.keys(NEAR_MIDNIGHT) as (keyof typeof NEAR_MIDNIGHT)[]) {
          const text = uniqueText(`AC-03 ${key}`);
          const task = await apiCreateTask(api, text);
          // La hora de inicio se fija en la base de la prueba, sin simular la respuesta del servidor.
          setTaskStartedAt(app.dbPath, task.id, NEAR_MIDNIGHT[key]);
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
        await expect(taskItems(page)).toHaveCount(entries.length);

        for (const { key, text } of entries) {
          const item = itemOf(page, text);
          await expect(startedTime(item)).toHaveText(expected[key]);
          await expect(startedTime(item)).toHaveAttribute('datetime', NEAR_MIDNIGHT[key]);
          await expect(startButton(item)).toHaveCount(0);
        }
      } finally {
        await context.close();
      }
    },
  );
}

// ---------------------------------------------------------------------------------------------
// AC-04
// ---------------------------------------------------------------------------------------------

for (const [failure, step] of [
  ['no hay conexión', 'abort'],
  ['el servidor responde 503', '503'],
] as const) {
  test(
    `AC-04 si el primer intento falla (${failure}) y el siguiente funciona, se ve «Iniciando…» sin aceptar un segundo clic, y después la tarea iniciada, sin ningún aviso`,
    { tag: ['@US-008', '@US-008-AC-04'] },
    async ({ page }) => {
      const text = uniqueText('AC-04 reintento');
      const [task] = await seedWithClock(page, [text]);
      const item = itemOf(page, text);
      const net = await routeStart(page, [step, 'pass']);

      await clearTimers(page);
      await expectNotStarted(item, text);
      await clickStart(item);

      // Mientras tanto: «Iniciando…», sin poder pulsarlo, y el reintento a 1 s.
      await expect(startButton(item)).toHaveText('Iniciando…');
      await expect(startButton(item)).toHaveAttribute('aria-disabled', 'true');
      await expectRetryDelays(page, [1000]);
      expect(net.attempts()).toBe(1);

      // Un segundo clic no hace nada: no sale otra petición.
      await startButton(item)
        .click({ force: true, timeout: 2_000 })
        .catch(() => undefined);
      await net.settle();
      expect(net.attempts()).toBe(1);
      await expect(startButton(item)).toHaveText('Iniciando…');
      // Ausencia, después del ancla positiva («Iniciando…»).
      await expect(startFailure(item)).toHaveCount(0);

      // El reintento llega a 1 s, no antes.
      await page.clock.runFor(999);
      await net.settle();
      expect(net.attempts()).toBe(1);
      await expect(startButton(item)).toHaveText('Iniciando…');

      const response = waitForStart(page, task.id);
      await page.clock.runFor(1);
      const started = (await (await response).json()) as Task;
      expect(net.attempts()).toBe(2);

      await expectStarted(item, started.startedAt!);
      await expect(page.getByRole('alert')).toHaveCount(0);
      expect((await listedTask(page, task.id)).startedAt).toBe(started.startedAt);
    },
  );
}

// ---------------------------------------------------------------------------------------------
// AC-05
// ---------------------------------------------------------------------------------------------

for (const [failure, steps] of [
  ['sin conexión en los tres', ['abort', 'abort', 'abort']],
  ['503 en los tres', ['503', '503', '503']],
  ['503, sin conexión y 503', ['503', 'abort', '503']],
] as const) {
  test(
    `AC-05 si los tres intentos de iniciar fallan (${failure}), a 1 s y a 2 s, se lee «No se pudo iniciar la tarea. Intentar de nuevo.» con la tarea sin iniciar y «Iniciar» disponible; al pulsarlo otra vez el aviso desaparece y la tarea queda iniciada`,
    { tag: ['@US-008', '@US-008-AC-05'] },
    async ({ page }) => {
      const text = uniqueText('AC-05 tres fallos');
      const [task] = await seedWithClock(page, [text]);
      const item = itemOf(page, text);
      const net = await routeStart(page, [...steps]);

      await clearTimers(page);
      await clickStart(item);
      await expect(startButton(item)).toHaveText('Iniciando…');
      await expectRetryDelays(page, [1000]);
      expect(net.attempts()).toBe(1);

      // Segundo intento a 1 s; tercero 2 s después.
      await page.clock.runFor(1000);
      await expect.poll(() => net.attempts()).toBe(2);
      await expectRetryDelays(page, [1000, 2000]);
      await expect(startButton(item)).toHaveText('Iniciando…');
      await expect(startFailure(item)).toHaveCount(0);
      await page.clock.runFor(1999);
      await net.settle();
      expect(net.attempts()).toBe(2);
      await expect(startFailure(item)).toHaveCount(0);
      await page.clock.runFor(1);

      // El aviso, dentro del elemento de la tarea; la tarea sin iniciar y «Iniciar» disponible.
      await expect(startFailure(item)).toHaveText(START_FAILURE);
      expect(net.attempts()).toBe(3);
      await expect(startButton(item)).toHaveText('Iniciar');
      await expect(startButton(item)).not.toHaveAttribute('aria-disabled', 'true');
      await expect(startButton(item)).toBeFocused();
      await expect(startedTime(item)).toHaveCount(0);
      expect((await listedTask(page, task.id)).startedAt).toBeNull();

      // No hay un cuarto intento por su cuenta.
      await page.clock.runFor(10_000);
      await net.settle();
      expect(net.attempts()).toBe(3);
      expect(await retryDelays(page)).toEqual([1000, 2000]);
      await expect(startFailure(item)).toHaveText(START_FAILURE);

      // Con el servidor disponible: al pulsarlo el aviso desaparece (aunque la respuesta aún no
      // llegue) y la tarea queda iniciada.
      net.setFallback('hold');
      await clickStart(item);
      await expect(startButton(item)).toHaveText('Iniciando…');
      // Ausencia, después del ancla positiva («Iniciando…»).
      await expect(startFailure(item)).toHaveCount(0);
      const response = waitForStart(page, task.id);
      net.release();
      const started = (await (await response).json()) as Task;

      await expectStarted(item, started.startedAt!);
      await expect(page.getByRole('alert')).toHaveCount(0);
      expect(net.attempts()).toBe(4);
      expect((await listedTask(page, task.id)).startedAt).toBe(started.startedAt);
    },
  );
}

test(
  'AC-05 una respuesta que no es de red ni 5xx (404) muestra el aviso sin reintentar (D-09), con la tarea sin iniciar',
  { tag: ['@US-008', '@US-008-AC-05'] },
  async ({ page }) => {
    const text = uniqueText('AC-05 sin reintento');
    const [task] = await seedWithClock(page, [text]);
    const item = itemOf(page, text);
    const net = await routeStart(page, ['404']);

    await clearTimers(page);
    await clickStart(item);

    await expect(startFailure(item)).toHaveText(START_FAILURE);
    await expect(startButton(item)).toHaveText('Iniciar');
    await expect(startedTime(item)).toHaveCount(0);
    // Sin reintentos: ni espera programada ni otra petición, aunque pase el tiempo.
    await page.clock.runFor(10_000);
    await net.settle();
    expect(net.attempts()).toBe(1);
    expect(await retryDelays(page)).toEqual([]);
    expect((await listedTask(page, task.id)).startedAt).toBeNull();
  },
);

// ---------------------------------------------------------------------------------------------
// AC-06
// ---------------------------------------------------------------------------------------------

/** Un instante anterior a cualquier hora real de la prueba: lo que «ya estaba guardado». */
const EARLIER = '2026-12-08T10:15:30.000Z';

test(
  'AC-06 si el servidor guardó el inicio pero la respuesta no llegó, la tarea muestra la hora del primer intento, la misma que se ve al recargar',
  { tag: ['@US-008', '@US-008-AC-06'] },
  async ({ page, app }) => {
    const text = uniqueText('AC-06 respuesta perdida');
    const [task] = await seedWithClock(page, [text]);
    const item = itemOf(page, text);
    const net = await routeStart(page, ['lost', 'pass']);

    await clearTimers(page);
    await clickStart(item);
    await expect(startButton(item)).toHaveText('Iniciando…');
    await expectRetryDelays(page, [1000]);
    // El primer intento llegó al servidor y guardó la hora; la pantalla no la recibió.
    await expect(startedTime(item)).toHaveCount(0);
    const first = taskStartedAt(app.dbPath, task.id);
    expect(String(first)).toMatch(ISO_UTC_MS);
    expect(Math.abs(Date.parse(first!) - Date.now())).toBeLessThan(10 * 60_000);

    const response = waitForStart(page, task.id);
    await page.clock.runFor(1000);
    const retried = (await (await response).json()) as Task;
    expect(net.attempts()).toBe(2);

    // La hora que se ve es la del primer intento, y no cambió en la base.
    expect(retried.startedAt).toBe(first);
    await expectStarted(item, first!);
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(taskStartedAt(app.dbPath, task.id)).toBe(first);

    // Al recargar, la misma.
    await page.clock.resume();
    await page.reload();
    await expect(taskItems(page)).toHaveCount(1);
    await expectStarted(itemOf(page, text), first!);
  },
);

test(
  'AC-06 con el inicio ya guardado desde antes del reintento, la tarea muestra esa hora guardada y no la del momento del reintento',
  { tag: ['@US-008', '@US-008-AC-06'] },
  async ({ page, app }) => {
    const text = uniqueText('AC-06 hora guardada');
    const [task] = await seedWithClock(page, [text]);
    const item = itemOf(page, text);
    const net = await routeStart(page, ['lost', 'pass']);

    await clearTimers(page);
    await clickStart(item);
    await expectRetryDelays(page, [1000]);
    expect(taskStartedAt(app.dbPath, task.id)).toMatch(ISO_UTC_MS);
    // Se pone la hora guardada en un instante anterior, como si el primer intento hubiera llegado
    // mucho antes: el reintento no puede cambiarla ni mostrar la hora del momento.
    setTaskStartedAt(app.dbPath, task.id, EARLIER);

    const response = waitForStart(page, task.id);
    await page.clock.runFor(1000);
    expect(((await (await response).json()) as Task).startedAt).toBe(EARLIER);
    expect(net.attempts()).toBe(2);

    await expectStarted(item, EARLIER);
    expect(taskStartedAt(app.dbPath, task.id)).toBe(EARLIER);
    await page.clock.resume();
    await page.reload();
    await expect(taskItems(page)).toHaveCount(1);
    await expectStarted(itemOf(page, text), EARLIER);
  },
);

test(
  'AC-06 iniciar una tarea ya iniciada responde 200 con su hora de siempre y no la cambia',
  { tag: ['@US-008', '@US-008-AC-06'] },
  async ({ app }) => {
    await createAccount();
    const api = await apiLogin();
    try {
      const task = await apiCreateTask(api, uniqueText('AC-06 api'));
      const first = await api.post(startPath(task.id));
      expect(first.status()).toBe(200);
      const startedAt = ((await first.json()) as Task).startedAt;
      expect(String(startedAt)).toMatch(ISO_UTC_MS);

      // Otra vez, con otro cuerpo: la misma hora.
      const again = await api.post(startPath(task.id), {
        data: { startedAt: '2000-01-01T00:00:00.000Z' },
      });
      expect(again.status()).toBe(200);
      expect(await again.json()).toEqual({ ...task, startedAt });

      // Con una hora guardada de antes: la devuelve y la conserva.
      setTaskStartedAt(app.dbPath, task.id, EARLIER);
      const third = await api.post(startPath(task.id));
      expect(third.status()).toBe(200);
      expect(((await third.json()) as Task).startedAt).toBe(EARLIER);
      expect(taskStartedAt(app.dbPath, task.id)).toBe(EARLIER);
      expect((await apiTaskList(api)).map(({ startedAt: value }) => value)).toEqual([EARLIER]);
    } finally {
      await api.dispose();
    }
  },
);

// ---------------------------------------------------------------------------------------------
// AC-07
// ---------------------------------------------------------------------------------------------

test(
  'AC-07 si la sesión venció, al pulsar «Iniciar» se vuelve a la pantalla de entrar, sin reintentos, y al entrar de nuevo la tarea sigue sin iniciar',
  { tag: ['@US-008', '@US-008-AC-07'] },
  async ({ page, app }) => {
    const text = uniqueText('AC-07 sesión vencida');
    const [task] = await seedWithClock(page, [text]);
    const item = itemOf(page, text);
    const net = await routeStart(page, []);

    // La sesión vence en la base de la prueba; la pantalla todavía no lo sabe.
    expireSessions(app.dbPath);
    await clearTimers(page);
    await clickStart(item);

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

    // Al entrar de nuevo, la tarea sigue sin iniciar.
    await page.clock.resume();
    await signIn(page, USERNAME, PASSWORD);
    await expect(taskItems(page)).toHaveCount(1);
    await expectNotStarted(itemOf(page, text), text);
    expect((await listedTask(page, task.id)).startedAt).toBeNull();
    expect(taskStartedAt(app.dbPath, task.id)).toBeNull();
  },
);

test(
  'AC-07 iniciar una tarea sin sesión, con una cookie desconocida o con una sesión cerrada responde 401 unauthorized y no la inicia',
  { tag: ['@US-008', '@US-008-AC-07'] },
  async ({ app }) => {
    await createAccount();
    const owner = await apiLogin();
    const anonymous = await newApiContext();
    const unknown = await newApiContext({ Cookie: 'aes_session=cookie-que-no-existe' });
    const closed = await apiLogin();
    try {
      const task = await apiCreateTask(owner, uniqueText('AC-07 api'));
      expect((await closed.delete(SESSION_PATH)).status()).toBe(204);

      for (const [label, api] of [
        ['sin cookie', anonymous],
        ['con una cookie desconocida', unknown],
        ['con una sesión cerrada', closed],
      ] as const) {
        const response = await api.post(startPath(task.id));
        expect(response.status(), `POST /start ${label}`).toBe(401);
        expect((await response.json()).error.code, `POST /start ${label}`).toBe('unauthorized');
      }

      // La tarea sigue sin iniciar.
      expect(taskStartedAt(app.dbPath, task.id)).toBeNull();
      expect((await apiTaskList(owner)).map(({ startedAt }) => startedAt)).toEqual([null]);
    } finally {
      await owner.dispose();
      await anonymous.dispose();
      await unknown.dispose();
      await closed.dispose();
    }
  },
);

// ---------------------------------------------------------------------------------------------
// AC-08
// ---------------------------------------------------------------------------------------------

const VIEWPORTS = [
  { name: 'escritorio', size: { width: 1280, height: 800 } },
  { name: 'un celular de 360 px', size: { width: 360, height: 740 } },
] as const;

for (const { name, size } of VIEWPORTS) {
  test(
    `AC-08 en ${name} la lista con tareas iniciadas y sin iniciar, también con una palabra de 500 letras y con el aviso de fallo, se ve completa sin desplazamiento horizontal y sin incumplimientos WCAG 2.2 AA`,
    { tag: ['@US-008', '@US-008-AC-08'] },
    async ({ page, app }) => {
      await page.setViewportSize(size);
      const started = uniqueText('AC-08 iniciada');
      const plain = uniqueText('AC-08 sin iniciar');
      const longWord = 'M'.repeat(500);
      await installClock(page);
      const saved = await seed(page, [longWord, plain, `${started}\nsegunda línea`]);
      // La tercera (la de arriba) ya iniciada, con su hora fijada en la base de la prueba.
      setTaskStartedAt(app.dbPath, saved[2].id, '2026-12-09T14:57:10.456Z');
      await page.reload();
      await expect(taskItems(page)).toHaveCount(3);

      const startedItem = itemOf(page, started);
      await expect(startedTime(startedItem)).toHaveText(
        startedLabel('2026-12-09T14:57:10.456Z', COSTA_RICA),
      );
      await expect(startButton(itemOf(page, plain))).toBeVisible();
      await expect(startButton(itemOf(page, longWord))).toBeVisible();
      await expectInsideViewport(page, [
        page.locator('li time'),
        taskItems(page).getByRole('button'),
      ]);
      await expectNoHorizontalScroll(page);
      await expectNoWcagViolations(page);

      // Con el aviso de fallo dentro de la tarea de la palabra larga.
      await pauseClock(page);
      await routeStart(page, ['abort', 'abort', 'abort']);
      const failing = itemOf(page, longWord);
      await clickStart(failing);
      await expect
        .poll(async () => {
          await page.clock.runFor(1000);
          return startFailure(failing).count();
        })
        .toBe(1);
      await expect(startFailure(failing)).toHaveText(START_FAILURE);
      // El análisis de axe usa temporizadores: el reloj vuelve a correr (no hay más esperas).
      await page.clock.resume();
      await expectInsideViewport(page, [
        page.locator('li time'),
        taskItems(page).getByRole('button'),
        startFailure(failing),
      ]);
      await expectNoHorizontalScroll(page);
      await expectNoWcagViolations(page);
    },
  );

  test(
    `AC-08 en ${name} se inicia una tarea solo con el teclado (Enter y Espacio) y el foco queda en la tarea iniciada`,
    { tag: ['@US-008', '@US-008-AC-08'] },
    async ({ page }) => {
      await page.setViewportSize(size);
      const older = uniqueText('AC-08 teclado antigua');
      const newer = uniqueText('AC-08 teclado reciente');
      const [olderTask, newerTask] = await seed(page, [older, newer]);

      // Tab hasta el botón de la de arriba y Enter.
      await expect(startButton(itemOf(page, newer))).toBeVisible();
      await tabTo(page, startButton(itemOf(page, newer)));
      await expect(startButton(itemOf(page, newer))).toBeFocused();
      const first = waitForStart(page, newerTask.id);
      await page.keyboard.press('Enter');
      const firstTask = (await (await first).json()) as Task;
      await expectStarted(itemOf(page, newer), firstTask.startedAt!);
      // El botón desapareció y el foco no se perdió: queda en la tarea iniciada.
      await expect(startedTime(itemOf(page, newer))).toBeFocused();

      // Desde ahí, Tab hasta el botón de la otra y Espacio.
      await expect(startButton(itemOf(page, older))).toBeVisible();
      await tabTo(page, startButton(itemOf(page, older)));
      await expect(startButton(itemOf(page, older))).toBeFocused();
      const second = waitForStart(page, olderTask.id);
      await page.keyboard.press('Space');
      const secondTask = (await (await second).json()) as Task;
      await expectStarted(itemOf(page, older), secondTask.startedAt!);
      await expect(startedTime(itemOf(page, older))).toBeFocused();
      await expectTaskTexts(page, [newer, older]);
    },
  );
}
