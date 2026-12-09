import {
  type APIRequestContext,
  type Locator,
  type Page,
  type Response,
} from '@playwright/test';
import { test, expect, BASE_URL, type AppHandle } from '../fixtures/app';
import { setTaskCreatedAt } from '../support/database';
import { ISO_UTC_MS, createdLabel } from '../support/dates';
import { expectNoHorizontalScroll, expectNoWcagViolations } from '../support/screen';
import {
  PASSWORD,
  USERNAME,
  apiLogin,
  connectionLine,
  createAccount,
  loginHeading,
  logoutButton,
  sessionText,
  signIn,
} from '../support/session';
import {
  ADD_FAILURE,
  EMPTY_LIST,
  LOAD_FAILURE,
  TASKS_PATH,
  addTaskOnScreen,
  apiCreateTask,
  createdTime,
  emptyMessage,
  enterApp,
  expectTaskTexts,
  holdTasksLoad,
  interceptTasks,
  itemOf,
  pressAdd,
  retryLoadButton,
  taskField,
  taskItems,
  taskList,
  tasksHeading,
  uniqueText,
  visibleLines,
  type Task,
} from '../support/tasks';

// Pruebas de aceptación de US-005 («Ver las tareas con su fecha de creación»). Hablan con la app
// solo a través del contrato de interfaz de specs/US-005/plan.md: `createdAt` en GET y POST
// /api/tasks, el elemento `<time>` dentro de cada `listitem` y el texto de la lista vacía. La cuenta y
// el inicio de sesión (US-001 y US-002) y crear tareas (US-004) son solo el punto de partida.
//
// Cada prueba arranca su propio servidor con una base vacía (fixtures/app.ts), crea su cuenta y
// encuentra sus tareas por un texto único: nunca compara totales. Las fechas fijas se ponen en la
// base de la prueba (`task.created_at`, support/database.ts), no en la respuesta del servidor; la zona
// horaria es la del contexto del navegador (`timezoneId`).

// Costa Rica (UTC−6, sin horario de verano): la zona de las pruebas que no hablan de zonas.
const COSTA_RICA = 'America/Costa_Rica';
test.use({ timezoneId: COSTA_RICA });

type Dated = { text: string; iso: string };

/** La fecha de una tarea en la lista: su texto y su atributo `datetime`. */
async function expectDate(item: Locator, label: string, iso: string): Promise<void> {
  await expect(createdTime(item)).toHaveCount(1);
  await expect(createdTime(item)).toHaveText(label);
  await expect(createdTime(item)).toHaveAttribute('datetime', iso);
}

/**
 * Crea las tareas por la API, en ese orden, les fija la fecha en la base de la prueba y recarga la
 * pantalla ya con la sesión iniciada (`enterApp` antes). Devuelve lo guardado, con la fecha fijada.
 */
async function seedDated(page: Page, app: AppHandle, entries: Dated[]): Promise<Task[]> {
  const saved: Task[] = [];
  for (const entry of entries) {
    const task = await apiCreateTask(page.request, entry.text);
    setTaskCreatedAt(app.dbPath, task.id, entry.iso);
    saved.push({ ...task, createdAt: entry.iso });
  }
  await page.reload();
  await expect(sessionText(page)).toBeVisible();
  await expect(taskItems(page)).toHaveCount(entries.length);
  return saved;
}

/** El 201 de «Agregar tarea» trae la fecha que fijó el servidor: se lee de la respuesta. */
async function createdFrom(response: Response): Promise<Task> {
  expect(response.status()).toBe(201);
  const task = (await response.json()) as Task;
  expect(String(task.createdAt), 'createdAt de la respuesta 201').toMatch(ISO_UTC_MS);
  return task;
}

/** Lo mismo, por la API y sin pantalla (para quien mira la lista desde otro contexto). */
async function seedDatedByApi(
  api: APIRequestContext,
  app: AppHandle,
  entries: Dated[],
): Promise<Task[]> {
  const saved: Task[] = [];
  for (const entry of entries) {
    const task = await apiCreateTask(api, entry.text);
    setTaskCreatedAt(app.dbPath, task.id, entry.iso);
    saved.push({ ...task, createdAt: entry.iso });
  }
  return saved;
}

// ---------------------------------------------------------------------------------------------
// AC-01
// ---------------------------------------------------------------------------------------------

test(
  'AC-01 bajo el texto de cada tarea se lee «Creada el 8 dic 2026, 19:44», también de otro año, de madrugada y con los segundos cortados, y la más reciente arriba',
  { tag: ['@US-005', '@US-005-AC-01'] },
  async ({ page, app }) => {
    const oldest = uniqueText('AC-01 antigua');
    const early = uniqueText('AC-01 madrugada');
    const newest = uniqueText('AC-01 reciente');
    await enterApp(page);
    // Hora de Costa Rica (UTC−6): 09:05, 00:04 (los 59,999 s se cortan, no se redondean) y 19:44.
    await seedDated(page, app, [
      { text: oldest, iso: '2025-01-03T15:05:07.000Z' },
      { text: early, iso: '2026-05-31T06:04:59.999Z' },
      { text: newest, iso: '2026-12-09T01:44:05.123Z' },
    ]);

    await expectTaskTexts(page, [newest, early, oldest]);
    await expectDate(itemOf(page, newest), 'Creada el 8 dic 2026, 19:44', '2026-12-09T01:44:05.123Z');
    await expectDate(itemOf(page, early), 'Creada el 31 may 2026, 00:04', '2026-05-31T06:04:59.999Z');
    await expectDate(itemOf(page, oldest), 'Creada el 3 ene 2025, 09:05', '2025-01-03T15:05:07.000Z');

    // En su propia línea, después del texto de la tarea.
    expect(await visibleLines(itemOf(page, newest), true)).toEqual([
      newest,
      'Creada el 8 dic 2026, 19:44',
    ]);
    expect(await visibleLines(itemOf(page, oldest), true)).toEqual([
      oldest,
      'Creada el 3 ene 2025, 09:05',
    ]);

    // Con tareas no se lee el mensaje de la lista vacía (ausencia, tras el ancla positiva de arriba).
    await expect(emptyMessage(page)).toHaveCount(0);
  },
);

// Mes, día sin cero y hora de 24 h: cada mes en su forma abreviada (con «sept»), la medianoche, el
// mediodía y el último minuto del día. Costa Rica es UTC−6: la hora UTC es la local + 6 h.
const MONTHS_TABLE: { month: string; iso: string; label: string }[] = [
  { month: 'ene', iso: '2026-01-05T06:00:00.000Z', label: 'Creada el 5 ene 2026, 00:00' },
  { month: 'feb', iso: '2026-02-10T18:00:00.000Z', label: 'Creada el 10 feb 2026, 12:00' },
  { month: 'mar', iso: '2026-03-16T05:59:00.000Z', label: 'Creada el 15 mar 2026, 23:59' },
  { month: 'abr', iso: '2026-04-20T13:08:00.000Z', label: 'Creada el 20 abr 2026, 07:08' },
  { month: 'may', iso: '2026-05-25T19:09:00.000Z', label: 'Creada el 25 may 2026, 13:09' },
  { month: 'jun', iso: '2026-06-30T06:00:00.000Z', label: 'Creada el 30 jun 2026, 00:00' },
  { month: 'jul', iso: '2026-07-04T16:07:00.000Z', label: 'Creada el 4 jul 2026, 10:07' },
  { month: 'ago', iso: '2026-08-10T00:30:00.000Z', label: 'Creada el 9 ago 2026, 18:30' },
  { month: 'sept', iso: '2026-09-15T18:30:00.000Z', label: 'Creada el 15 sept 2026, 12:30' },
  { month: 'oct', iso: '2026-11-01T02:20:00.000Z', label: 'Creada el 31 oct 2026, 20:20' },
  { month: 'nov', iso: '2026-11-11T17:11:00.000Z', label: 'Creada el 11 nov 2026, 11:11' },
  { month: 'dic', iso: '2027-01-01T05:59:00.000Z', label: 'Creada el 31 dic 2026, 23:59' },
];

test(
  'AC-01 los doce meses se leen abreviados en español (con «sept»), el día sin cero y la hora de 24 h con dos cifras, también la medianoche y el mediodía',
  { tag: ['@US-005', '@US-005-AC-01'] },
  async ({ page, app }) => {
    const entries = MONTHS_TABLE.map((row) => ({
      text: uniqueText(`AC-01 mes ${row.month}`),
      iso: row.iso,
    }));
    await enterApp(page);
    await seedDated(page, app, entries);

    await expectTaskTexts(page, entries.map((entry) => entry.text).reverse());
    for (const [index, row] of MONTHS_TABLE.entries()) {
      await expectDate(itemOf(page, entries[index].text), row.label, row.iso);
    }
  },
);

test(
  'AC-01 la API entrega cada tarea con id, texto y createdAt (la fecha guardada, en UTC con milisegundos y Z), la más reciente primero',
  { tag: ['@US-005', '@US-005-AC-01'] },
  async ({ app }) => {
    await createAccount();
    const api = await apiLogin();
    try {
      const saved = await seedDatedByApi(api, app, [
        { text: uniqueText('AC-01 api antigua'), iso: '2025-01-03T15:05:07.000Z' },
        { text: uniqueText('AC-01 api media'), iso: '2026-05-31T06:04:59.999Z' },
        { text: uniqueText('AC-01 api reciente'), iso: '2026-12-09T01:44:05.123Z' },
      ]);

      const response = await api.get(TASKS_PATH);
      expect(response.status()).toBe(200);
      const body = await response.json();
      // Neutral ante US-008 (que agrega `startedAt`): se comparan solo id, texto y createdAt.
      expect(
        (body.tasks as Task[]).map(({ id, text, createdAt }) => ({ id, text, createdAt })),
      ).toEqual([...saved].reverse().map(({ id, text, createdAt }) => ({ id, text, createdAt })));
      for (const task of body.tasks as Task[]) {
        expect(task.createdAt).toMatch(ISO_UTC_MS);
      }
    } finally {
      await api.dispose();
    }
  },
);

// ---------------------------------------------------------------------------------------------
// AC-02
// ---------------------------------------------------------------------------------------------

test(
  'AC-02 al agregar una tarea aparece de inmediato con la fecha y la hora en que se guardó, y se ve la misma al recargar y desde otro navegador',
  { tag: ['@US-005', '@US-005-AC-02'] },
  async ({ page, app, browser }) => {
    const previous = uniqueText('AC-02 anterior');
    const text = uniqueText('AC-02 nueva');
    await enterApp(page);
    const [before] = await seedDated(page, app, [{ text: previous, iso: '2025-01-03T15:05:07.000Z' }]);

    await taskField(page).fill(text);
    const created = await createdFrom(await pressAdd(page));
    expect(created.text).toBe(text);

    // De inmediato, con lo que guardó el servidor (no con el reloj de la prueba).
    const label = createdLabel(created.createdAt, COSTA_RICA);
    await expectTaskTexts(page, [text, previous]);
    await expectDate(itemOf(page, text), label, created.createdAt);
    expect(await visibleLines(itemOf(page, text), true)).toEqual([text, label]);
    // La fecha de la anterior no cambió.
    await expectDate(itemOf(page, previous), 'Creada el 3 ene 2025, 09:05', before.createdAt);

    // Al recargar, la misma fecha.
    await page.reload();
    await expectTaskTexts(page, [text, previous]);
    await expectDate(itemOf(page, text), label, created.createdAt);

    // Desde otro navegador (otro contexto, misma zona horaria): la misma fecha.
    const other = await browser.newContext({ baseURL: BASE_URL, timezoneId: COSTA_RICA });
    try {
      const otherPage = await other.newPage();
      await otherPage.goto('/');
      await expect(loginHeading(otherPage)).toBeVisible();
      await signIn(otherPage, USERNAME, PASSWORD);
      await expectTaskTexts(otherPage, [text, previous]);
      await expectDate(itemOf(otherPage, text), label, created.createdAt);
    } finally {
      await other.close();
    }
  },
);

test(
  'AC-02 al agregar una segunda tarea la fecha de la primera no cambia',
  { tag: ['@US-005', '@US-005-AC-02'] },
  async ({ page }) => {
    const first = uniqueText('AC-02 primera');
    const second = uniqueText('AC-02 segunda');
    await enterApp(page);

    await taskField(page).fill(first);
    const firstCreated = await createdFrom(await pressAdd(page));
    await expectDate(
      itemOf(page, first),
      createdLabel(firstCreated.createdAt, COSTA_RICA),
      firstCreated.createdAt,
    );

    await addTaskOnScreen(page, second);
    await expectTaskTexts(page, [second, first]);
    await expectDate(
      itemOf(page, first),
      createdLabel(firstCreated.createdAt, COSTA_RICA),
      firstCreated.createdAt,
    );
    await page.reload();
    await expectTaskTexts(page, [second, first]);
    await expectDate(
      itemOf(page, first),
      createdLabel(firstCreated.createdAt, COSTA_RICA),
      firstCreated.createdAt,
    );
  },
);

test(
  'AC-02 el servidor responde 201 con id, texto y createdAt que fija él (ignora el que traiga el cuerpo) y la lista entrega la misma fecha',
  { tag: ['@US-005', '@US-005-AC-02'] },
  async () => {
    await createAccount();
    const api = await apiLogin();
    try {
      const text = uniqueText('AC-02 api');
      const response = await api.post(TASKS_PATH, {
        data: { text, createdAt: '2000-01-01T00:00:00.000Z' },
      });
      expect(response.status()).toBe(201);
      const created = (await response.json()) as Task;
      // Neutral ante US-008 (que agrega `startedAt`): trae al menos estos tres campos.
      expect(Object.keys(created)).toEqual(expect.arrayContaining(['createdAt', 'id', 'text']));
      expect(Number.isInteger(created.id)).toBe(true);
      expect(created.text).toBe(text);
      expect(created.createdAt).toMatch(ISO_UTC_MS);
      // Lo fija el servidor, en el momento de guardar: no el 2000 que llegó en el cuerpo.
      expect(created.createdAt).not.toBe('2000-01-01T00:00:00.000Z');
      expect(Math.abs(Date.parse(created.createdAt) - Date.now())).toBeLessThan(10 * 60_000);

      const second = await apiCreateTask(api, uniqueText('AC-02 api segunda'));
      expect(second.createdAt >= created.createdAt).toBe(true);

      // La lista entrega la misma fecha, ahora y después.
      for (let reads = 0; reads < 2; reads += 1) {
        const list = await api.get(TASKS_PATH);
        expect(list.status()).toBe(200);
        expect(
          ((await list.json()).tasks as Task[]).map(({ id, text, createdAt }) => ({
            id,
            text,
            createdAt,
          })),
        ).toEqual([
          { id: second.id, text: second.text, createdAt: second.createdAt },
          { id: created.id, text: created.text, createdAt: created.createdAt },
        ]);
      }
    } finally {
      await api.dispose();
    }
  },
);

// ---------------------------------------------------------------------------------------------
// AC-03
// ---------------------------------------------------------------------------------------------

// Cuatro tareas guardadas cerca de la medianoche UTC, del fin de año y del cambio de horario de
// verano de Nueva York (8 de marzo de 2026). Las horas esperadas están calculadas a mano.
const NEAR_MIDNIGHT: { key: 'fin de año' | 'marzo' | 'verano' | 'invierno'; iso: string }[] = [
  { key: 'fin de año', iso: '2026-12-31T23:30:00.000Z' },
  { key: 'marzo', iso: '2026-03-01T00:30:00.000Z' },
  { key: 'verano', iso: '2026-07-01T03:30:00.000Z' },
  { key: 'invierno', iso: '2026-01-01T04:30:00.000Z' },
];

const ZONES: { zone: string; offset: string; expected: Record<string, string> }[] = [
  {
    zone: 'UTC',
    offset: 'UTC+0',
    expected: {
      'fin de año': 'Creada el 31 dic 2026, 23:30',
      marzo: 'Creada el 1 mar 2026, 00:30',
      verano: 'Creada el 1 jul 2026, 03:30',
      invierno: 'Creada el 1 ene 2026, 04:30',
    },
  },
  {
    zone: 'America/Costa_Rica',
    offset: 'UTC−6, el día anterior',
    expected: {
      'fin de año': 'Creada el 31 dic 2026, 17:30',
      marzo: 'Creada el 28 feb 2026, 18:30',
      verano: 'Creada el 30 jun 2026, 21:30',
      invierno: 'Creada el 31 dic 2025, 22:30',
    },
  },
  {
    zone: 'Asia/Tokyo',
    offset: 'UTC+9, el día y el año siguientes',
    expected: {
      'fin de año': 'Creada el 1 ene 2027, 08:30',
      marzo: 'Creada el 1 mar 2026, 09:30',
      verano: 'Creada el 1 jul 2026, 12:30',
      invierno: 'Creada el 1 ene 2026, 13:30',
    },
  },
  {
    zone: 'Pacific/Kiritimati',
    offset: 'UTC+14',
    expected: {
      'fin de año': 'Creada el 1 ene 2027, 13:30',
      marzo: 'Creada el 1 mar 2026, 14:30',
      verano: 'Creada el 1 jul 2026, 17:30',
      invierno: 'Creada el 1 ene 2026, 18:30',
    },
  },
  {
    zone: 'Asia/Kolkata',
    offset: 'UTC+5:30, media hora',
    expected: {
      'fin de año': 'Creada el 1 ene 2027, 05:00',
      marzo: 'Creada el 1 mar 2026, 06:00',
      verano: 'Creada el 1 jul 2026, 09:00',
      invierno: 'Creada el 1 ene 2026, 10:00',
    },
  },
  {
    zone: 'America/New_York',
    offset: 'con horario de verano (UTC−5 y UTC−4)',
    expected: {
      'fin de año': 'Creada el 31 dic 2026, 18:30',
      marzo: 'Creada el 28 feb 2026, 19:30',
      verano: 'Creada el 30 jun 2026, 23:30',
      invierno: 'Creada el 31 dic 2025, 23:30',
    },
  },
];

for (const { zone, offset, expected } of ZONES) {
  test(
    `AC-03 una tarea guardada cerca de la medianoche se ve con la fecha y la hora locales de un equipo en ${zone} (${offset})`,
    { tag: ['@US-005', '@US-005-AC-03'] },
    async ({ browser, app }) => {
      await createAccount();
      const api = await apiLogin();
      let entries: (Dated & { key: string })[];
      try {
        entries = NEAR_MIDNIGHT.map((row) => ({
          key: row.key,
          text: uniqueText(`AC-03 ${row.key}`),
          iso: row.iso,
        }));
        await seedDatedByApi(api, app, entries);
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

        for (const entry of entries) {
          await expectDate(itemOf(page, entry.text), expected[entry.key], entry.iso);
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

test(
  'AC-04 sin tareas se lee «No hay tareas pendientes.» después del encabezado «Tareas», y al agregar la primera el mensaje desaparece y se ve la tarea con su fecha',
  { tag: ['@US-005', '@US-005-AC-04'] },
  async ({ page }) => {
    const first = uniqueText('AC-04 primera');
    const second = uniqueText('AC-04 segunda');
    await enterApp(page);

    await expect(emptyMessage(page)).toBeVisible();
    await expect(tasksHeading(page)).toBeVisible();
    // Después del encabezado «Tareas» y sin ser una región viva.
    const placement = await emptyMessage(page).evaluate((el) => {
      const heading = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6,[role="heading"]')].find(
        (node) => node.textContent?.trim() === 'Tareas',
      );
      return {
        afterHeading:
          !!heading && !!(heading.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING),
        live: el.closest('[aria-live],[role="status"],[role="alert"],[role="log"]') !== null,
      };
    });
    expect(placement).toEqual({ afterHeading: true, live: false });
    // Sin tareas sigue sin haber lista; el único estado de la pantalla es el de la conexión.
    await expect(taskList(page)).toHaveCount(0);
    await expect(connectionLine(page)).toHaveText('Conectado con el servidor');
    await expect(page.getByRole('alert')).toHaveCount(0);

    // Al recargar sigue igual.
    await page.reload();
    await expect(emptyMessage(page)).toBeVisible();

    // Al agregar la primera, el mensaje desaparece y se ve la tarea con su fecha.
    await taskField(page).fill(first);
    const created = await createdFrom(await pressAdd(page));
    await expectTaskTexts(page, [first]);
    await expectDate(
      itemOf(page, first),
      createdLabel(created.createdAt, COSTA_RICA),
      created.createdAt,
    );
    // Ausencia, después del ancla positiva (la tarea ya está en la lista).
    await expect(emptyMessage(page)).toHaveCount(0);

    // Con una segunda sigue sin mensaje.
    await addTaskOnScreen(page, second);
    await expectTaskTexts(page, [second, first]);
    await expect(emptyMessage(page)).toHaveCount(0);
  },
);

test(
  'AC-04 al cerrar sesión y volver a entrar sin tareas se lee de nuevo «No hay tareas pendientes.»',
  { tag: ['@US-005', '@US-005-AC-04'] },
  async ({ page }) => {
    await enterApp(page);
    await expect(emptyMessage(page)).toBeVisible();

    await logoutButton(page).click();
    await expect(loginHeading(page)).toBeVisible();
    // Ausencia, tras el ancla positiva (la pantalla de inicio de sesión).
    await expect(emptyMessage(page)).toHaveCount(0);

    await signIn(page, USERNAME, PASSWORD);
    await expect(emptyMessage(page)).toBeVisible();
    await expect(taskList(page)).toHaveCount(0);
  },
);

// ---------------------------------------------------------------------------------------------
// AC-05
// ---------------------------------------------------------------------------------------------

test(
  'AC-05 mientras las tareas cargan no se lee «No hay tareas pendientes.»; al cargar, sin tareas, se lee',
  { tag: ['@US-005', '@US-005-AC-05'] },
  async ({ page }) => {
    await enterApp(page);
    const held = await holdTasksLoad(page);

    await page.reload();
    // Ancla positiva: la petición ya salió y la pantalla de la sesión está a la vista.
    await held.arrived;
    await expect(sessionText(page)).toBeVisible();
    await expect(emptyMessage(page)).toHaveCount(0);
    await expect(taskItems(page)).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);

    held.release();
    await expect(emptyMessage(page)).toBeVisible();
    await expect(taskList(page)).toHaveCount(0);
  },
);

test(
  'AC-05 mientras las tareas cargan no se lee «No hay tareas pendientes.»; al cargar, con tareas, se ven con su fecha y el mensaje no aparece',
  { tag: ['@US-005', '@US-005-AC-05'] },
  async ({ page, app }) => {
    const older = uniqueText('AC-05 antigua');
    const newer = uniqueText('AC-05 reciente');
    await enterApp(page);
    await seedDated(page, app, [
      { text: older, iso: '2025-01-03T15:05:07.000Z' },
      { text: newer, iso: '2026-12-09T01:44:05.123Z' },
    ]);
    const held = await holdTasksLoad(page);

    await page.reload();
    await held.arrived;
    await expect(sessionText(page)).toBeVisible();
    await expect(emptyMessage(page)).toHaveCount(0);

    held.release();
    await expectTaskTexts(page, [newer, older]);
    await expectDate(itemOf(page, newer), 'Creada el 8 dic 2026, 19:44', '2026-12-09T01:44:05.123Z');
    await expectDate(itemOf(page, older), 'Creada el 3 ene 2025, 09:05', '2025-01-03T15:05:07.000Z');
    await expect(emptyMessage(page)).toHaveCount(0);
  },
);

for (const [failure, mode] of [
  ['el servidor responde con un error', 'fail500'],
  ['no hay conexión', 'abort'],
] as const) {
  test(
    `AC-05 si ${failure} al cargar, con el aviso de fallo no se lee «No hay tareas pendientes.»; con «Reintentar», sin tareas, se lee y el aviso desaparece`,
    { tag: ['@US-005', '@US-005-AC-05'] },
    async ({ page }) => {
      await enterApp(page);
      const setGet = await interceptTasks(page, 'GET', mode);

      await page.reload();
      await expect(page.getByRole('alert')).toHaveText(LOAD_FAILURE);
      await expect(retryLoadButton(page)).toBeVisible();
      // Ausencia, después del ancla positiva (el aviso de fallo).
      await expect(emptyMessage(page)).toHaveCount(0);

      setGet('pass');
      await retryLoadButton(page).click();
      await expect(emptyMessage(page)).toBeVisible();
      await expect(page.getByRole('alert')).toHaveCount(0);
      await expect(retryLoadButton(page)).toHaveCount(0);
    },
  );
}

test(
  'AC-05 con el aviso de fallo al cargar y tareas guardadas no se lee «No hay tareas pendientes.»; con «Reintentar» se ven las tareas con su fecha',
  { tag: ['@US-005', '@US-005-AC-05'] },
  async ({ page, app }) => {
    const older = uniqueText('AC-05 antigua');
    const newer = uniqueText('AC-05 reciente');
    await enterApp(page);
    await seedDated(page, app, [
      { text: older, iso: '2025-01-03T15:05:07.000Z' },
      { text: newer, iso: '2026-05-31T06:04:00.000Z' },
    ]);
    const setGet = await interceptTasks(page, 'GET', 'fail500');

    await page.reload();
    await expect(page.getByRole('alert')).toHaveText(LOAD_FAILURE);
    await expect(retryLoadButton(page)).toBeVisible();
    await expect(emptyMessage(page)).toHaveCount(0);

    setGet('pass');
    await retryLoadButton(page).click();
    await expectTaskTexts(page, [newer, older]);
    await expectDate(itemOf(page, newer), 'Creada el 31 may 2026, 00:04', '2026-05-31T06:04:00.000Z');
    await expectDate(itemOf(page, older), 'Creada el 3 ene 2025, 09:05', '2025-01-03T15:05:07.000Z');
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(emptyMessage(page)).toHaveCount(0);
  },
);

test(
  'AC-05 si no se pudieron cargar y se agrega una tarea, sigue sin leerse «No hay tareas pendientes.»; al reintentar se ve la tarea con su fecha',
  { tag: ['@US-005', '@US-005-AC-05'] },
  async ({ page }) => {
    const added = uniqueText('AC-05 agregada con el aviso');
    await enterApp(page);
    const setGet = await interceptTasks(page, 'GET', 'fail500');

    await page.reload();
    await expect(page.getByRole('alert')).toHaveText(LOAD_FAILURE);
    await expect(emptyMessage(page)).toHaveCount(0);

    // Agregar sigue funcionando como en US-004; el aviso de carga sigue y no se afirma la lista vacía.
    await taskField(page).fill(added);
    const created = await createdFrom(await pressAdd(page));
    await expect(taskField(page)).toHaveValue('');
    await expect(page.getByRole('alert')).toHaveText(LOAD_FAILURE);
    await expect(page.getByText(ADD_FAILURE, { exact: true })).toHaveCount(0);
    await expect(emptyMessage(page)).toHaveCount(0);

    setGet('pass');
    await retryLoadButton(page).click();
    await expectTaskTexts(page, [added]);
    await expectDate(
      itemOf(page, added),
      createdLabel(created.createdAt, COSTA_RICA),
      created.createdAt,
    );
    await expect(emptyMessage(page)).toHaveCount(0);
  },
);

// ---------------------------------------------------------------------------------------------
// AC-06
// ---------------------------------------------------------------------------------------------

/** Cada fecha de la lista está entera dentro del ancho de la pantalla. */
async function expectDatesInsideViewport(page: Page): Promise<void> {
  const width = await page.evaluate(() => document.documentElement.clientWidth);
  const times = createdTime(taskItems(page));
  const count = await times.count();
  expect(count).toBeGreaterThan(0);
  for (let index = 0; index < count; index += 1) {
    await expect(times.nth(index)).toBeVisible();
    const box = await times.nth(index).boundingBox();
    expect(box, `la fecha ${index} tiene caja`).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width);
  }
}

test(
  'AC-06 en escritorio la pantalla con tareas y fechas no tiene incumplimientos WCAG 2.2 AA ni desplazamiento horizontal',
  { tag: ['@US-005', '@US-005-AC-06'] },
  async ({ page, app }) => {
    const older = uniqueText('AC-06 antigua');
    const newer = `${uniqueText('AC-06 reciente')}\nsegunda línea`;
    await enterApp(page);
    await seedDated(page, app, [
      { text: older, iso: '2025-01-03T15:05:07.000Z' },
      { text: newer, iso: '2026-12-09T01:44:05.123Z' },
    ]);

    await expectDate(itemOf(page, older), 'Creada el 3 ene 2025, 09:05', '2025-01-03T15:05:07.000Z');
    await expectDate(
      itemOf(page, newer.split('\n')[0]),
      'Creada el 8 dic 2026, 19:44',
      '2026-12-09T01:44:05.123Z',
    );
    await expectDatesInsideViewport(page);
    await expectNoHorizontalScroll(page);
    await expectNoWcagViolations(page);
  },
);

test(
  'AC-06 en un celular de 360 px la pantalla con tareas y fechas, también con una palabra de 500 letras, se ve completa sin desplazamiento horizontal y sin incumplimientos WCAG 2.2 AA',
  { tag: ['@US-005', '@US-005-AC-06'] },
  async ({ page, app }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    const longWord = 'M'.repeat(500);
    const other = `${uniqueText('AC-06 dos')}\nsegunda línea`;
    await enterApp(page);
    await seedDated(page, app, [
      { text: longWord, iso: '2026-05-31T06:04:59.999Z' },
      { text: other, iso: '2026-12-09T01:44:05.123Z' },
    ]);

    await expectDate(itemOf(page, longWord), 'Creada el 31 may 2026, 00:04', '2026-05-31T06:04:59.999Z');
    await expectDate(
      itemOf(page, other.split('\n')[0]),
      'Creada el 8 dic 2026, 19:44',
      '2026-12-09T01:44:05.123Z',
    );
    await expectDatesInsideViewport(page);
    await expectNoHorizontalScroll(page);
    await expectNoWcagViolations(page);
  },
);

test(
  'AC-06 en escritorio la pantalla sin tareas, con «No hay tareas pendientes.», no tiene incumplimientos WCAG 2.2 AA ni desplazamiento horizontal',
  { tag: ['@US-005', '@US-005-AC-06'] },
  async ({ page }) => {
    await enterApp(page);

    await expect(emptyMessage(page)).toBeVisible();
    await expect(page.getByText(EMPTY_LIST, { exact: true })).toBeInViewport();
    await expectNoHorizontalScroll(page);
    await expectNoWcagViolations(page);
  },
);

test(
  'AC-06 en un celular de 360 px la pantalla sin tareas, con «No hay tareas pendientes.», se ve completa sin desplazamiento horizontal y sin incumplimientos WCAG 2.2 AA',
  { tag: ['@US-005', '@US-005-AC-06'] },
  async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await enterApp(page);

    await expect(emptyMessage(page)).toBeVisible();
    await expect(emptyMessage(page)).toBeInViewport();
    await expectNoHorizontalScroll(page);
    await expectNoWcagViolations(page);
  },
);
