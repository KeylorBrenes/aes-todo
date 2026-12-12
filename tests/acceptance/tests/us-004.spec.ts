import { type Page } from '@playwright/test';
import { test, expect, BASE_URL } from '../fixtures/app';
import { expectNoHorizontalScroll, expectNoWcagViolations, tabTo } from '../support/screen';
import {
  PASSWORD,
  USERNAME,
  apiLogin,
  connectionLine,
  createAccount,
  loginHeading,
  logoutButton,
  newApiContext,
  sessionText,
  signIn,
  SESSION_PATH,
  usernameField,
} from '../support/session';
import {
  ADD_FAILURE,
  EMPTY_ERROR,
  LENGTH_ERROR,
  LOAD_FAILURE,
  TASKS_PATH,
  addButton,
  addTaskOnScreen,
  apiCreateTask,
  apiTaskTexts,
  enterApp,
  expectItemText,
  expectTaskTexts,
  interceptTasks,
  pressAdd,
  retryLoadButton,
  taskField,
  taskItems,
  taskList,
  taskTextOf,
  tasksHeading,
  uniqueText,
  visibleLines,
  waitForTaskPost,
  type Task,
} from '../support/tasks';

// Pruebas de aceptación de US-004 («Crear una tarea con un texto»). Hablan con la app solo a
// través del contrato de interfaz de specs/US-004/plan.md: GET y POST /api/tasks y los roles,
// nombres accesibles y textos de la pantalla con la sesión iniciada. La cuenta y el inicio de
// sesión (US-001 y US-002) son solo el punto de partida de cada prueba.
//
// Cada prueba arranca su propio servidor con una base vacía (fixtures/app.ts), crea su cuenta y
// encuentra sus tareas por un texto único: nunca compara totales.
//
// Neutral ante US-005 (las tareas pasan a mostrar su fecha): el texto de una tarea se lee sin su
// elemento `<time>` (taskTextOf, expectTaskTexts, expectItemText, visibleLines) y la API se compara
// por id y texto. Lo de la fecha se comprueba solo en us-005.spec.ts.

function withMarker(page: Page, marker: string) {
  return taskItems(page).filter({ hasText: marker });
}

// ---------------------------------------------------------------------------------------------
// AC-01
// ---------------------------------------------------------------------------------------------

test(
  'AC-01 al iniciar sesión se ve el campo «Nueva tarea», vacío, y el botón «Agregar tarea»',
  { tag: ['@US-004', '@US-004-AC-01'] },
  async ({ page }) => {
    await enterApp(page);

    await expect(taskField(page)).toBeVisible();
    await expect(taskField(page)).toBeEditable();
    await expect(taskField(page)).toHaveValue('');
    await expect(addButton(page)).toBeVisible();
    await expect(addButton(page)).toBeEnabled();
    // Lo de US-002 y US-003 sigue ahí.
    await expect(sessionText(page)).toBeVisible();
    await expect(logoutButton(page)).toBeVisible();
    await expect(connectionLine(page)).toHaveText('Conectado con el servidor');
  },
);

test(
  'AC-01 al abrir la app con la sesión iniciada y tareas guardadas el campo «Nueva tarea» está vacío y el botón «Agregar tarea» a la vista',
  { tag: ['@US-004', '@US-004-AC-01'] },
  async ({ page }) => {
    const previous = uniqueText('AC-01 anterior');
    await enterApp(page, [previous]);

    await page.reload();
    await expect(withMarker(page, previous)).toHaveCount(1);
    await expect(taskField(page)).toBeVisible();
    await expect(taskField(page)).toHaveValue('');
    await expect(addButton(page)).toBeVisible();
  },
);

// ---------------------------------------------------------------------------------------------
// AC-02
// ---------------------------------------------------------------------------------------------

test(
  'AC-02 al escribir un texto y pulsar «Agregar tarea» la tarea aparece la primera de la lista y el campo queda vacío y con el cursor',
  { tag: ['@US-004', '@US-004-AC-02'] },
  async ({ page }) => {
    const previous = uniqueText('AC-02 anterior');
    const text = uniqueText('AC-02 comprar pan');
    await enterApp(page, [previous]);

    await taskField(page).fill(text);
    const response = await pressAdd(page);
    expect(response.status()).toBe(201);
    const created = (await response.json()) as Task;
    expect(Number.isInteger(created.id)).toBe(true);
    expect(created.text).toBe(text);

    await expectItemText(taskItems(page).first(), text);
    await expectItemText(taskItems(page).nth(1), previous);
    await expect(withMarker(page, text)).toHaveCount(1);
    await expect(taskField(page)).toHaveValue('');
    await expect(taskField(page)).toBeFocused();
  },
);

test(
  'AC-02 aunque se pulse «Agregar tarea» dos veces seguidas con la respuesta retenida, la tarea aparece y se guarda una sola vez',
  { tag: ['@US-004', '@US-004-AC-02'] },
  async ({ page }) => {
    const previous = uniqueText('AC-02 anterior');
    const text = uniqueText('AC-02 doble clic');
    await enterApp(page, [previous]);

    // La respuesta del POST se retiene hasta que la prueba la suelta. Se cuentan los POST de la
    // pantalla que llegan al interceptor; el de sondeo (cabecera propia) se contesta en el acto.
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let screenPosts = 0;
    await page.route(`**${TASKS_PATH}`, async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      if (route.request().headers()['x-aes-probe']) return route.fulfill({ status: 204 });
      screenPosts += 1;
      await gate;
      return route.continue();
    });

    await taskField(page).fill(text);
    await addButton(page).click();
    // El segundo pulso es un intento: si el botón ya no admite clics, no pasa nada.
    await addButton(page)
      .click({ force: true, timeout: 2_000 })
      .catch(() => undefined);

    // Sin esperar tiempo real: el sondeo es una petición al mismo interceptor, enviada después de
    // los dos pulsos. Cuando vuelve, cualquier POST de la pantalla anterior a él ya pasó por el
    // interceptor y está contado: solo debe haber uno.
    const probe = await page.evaluate(
      (path) =>
        fetch(path, { method: 'POST', headers: { 'x-aes-probe': '1' }, body: '{}' }).then(
          (response) => response.status,
        ),
      TASKS_PATH,
    );
    expect(probe).toBe(204);
    expect(screenPosts, 'la pantalla envió más de una petición para una sola tarea').toBe(1);
    release();

    await expectItemText(taskItems(page).first(), text);
    await expect(withMarker(page, text)).toHaveCount(1);
    await expect(taskField(page)).toHaveValue('');
    await expect(taskField(page)).toBeFocused();

    // Guardada una sola vez, también en el servidor.
    await page.reload();
    await expect(withMarker(page, previous)).toHaveCount(1);
    await expect(withMarker(page, text)).toHaveCount(1);
    expect((await apiTaskTexts(page.request)).filter((saved) => saved === text)).toHaveLength(1);
  },
);

// ---------------------------------------------------------------------------------------------
// AC-03
// ---------------------------------------------------------------------------------------------

test(
  'AC-03 las mismas tareas, la más reciente arriba, al recargar, al cerrar sesión y volver a entrar y desde otro navegador',
  { tag: ['@US-004', '@US-004-AC-03'] },
  async ({ page, browser }) => {
    const first = uniqueText('AC-03 primera');
    const second = uniqueText('AC-03 segunda');
    const third = uniqueText('AC-03 tercera');
    await enterApp(page);

    await addTaskOnScreen(page, first);
    await expect(taskItems(page)).toHaveCount(1);
    await addTaskOnScreen(page, second);
    await expect(taskItems(page)).toHaveCount(2);
    await addTaskOnScreen(page, third);
    await expectTaskTexts(page, [third, second, first]);

    // Recargar.
    await page.reload();
    await expectTaskTexts(page, [third, second, first]);

    // Cerrar sesión y volver a entrar.
    await logoutButton(page).click();
    await expect(loginHeading(page)).toBeVisible();
    await signIn(page, USERNAME, PASSWORD);
    await expectTaskTexts(page, [third, second, first]);

    // Otro navegador: otro contexto, sin las cookies del primero.
    const other = await browser.newContext({ baseURL: BASE_URL });
    try {
      const otherPage = await other.newPage();
      await otherPage.goto('/');
      await expect(loginHeading(otherPage)).toBeVisible();
      await signIn(otherPage, USERNAME, PASSWORD);
      await expectTaskTexts(otherPage, [third, second, first]);
    } finally {
      await other.close();
    }
  },
);

test(
  'AC-03 la API entrega las tareas guardadas con su id y su texto, la más reciente primero',
  { tag: ['@US-004', '@US-004-AC-03'] },
  async () => {
    await createAccount();
    const api = await apiLogin();
    try {
      const first = await apiCreateTask(api, uniqueText('AC-03 api primera'));
      const second = await apiCreateTask(api, uniqueText('AC-03 api segunda'));
      expect(second.id).not.toBe(first.id);

      const response = await api.get(TASKS_PATH);
      expect(response.status()).toBe(200);
      const body = await response.json();
      // Neutral ante US-005 (que agrega `createdAt`): se comparan solo el id y el texto.
      expect((body.tasks as Task[]).map(({ id, text }) => ({ id, text }))).toEqual([
        { id: second.id, text: second.text },
        { id: first.id, text: first.text },
      ]);
    } finally {
      await api.dispose();
    }
  },
);

// ---------------------------------------------------------------------------------------------
// AC-04
// ---------------------------------------------------------------------------------------------

test(
  'AC-04 Enter escribe una línea nueva y no agrega la tarea; con «Agregar tarea» se ve con sus dos líneas y sin los blancos de los extremos',
  { tag: ['@US-004', '@US-004-AC-04'] },
  async ({ page }) => {
    const previous = uniqueText('AC-04 anterior');
    const firstLine = uniqueText('AC-04 primera línea');
    const secondLine = uniqueText('AC-04 segunda línea');
    await enterApp(page, [previous]);

    const field = taskField(page);
    await field.click();
    // Blancos y líneas en blanco al principio, Enter entre los dos textos y blancos al final.
    await page.keyboard.type('  ');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.type(firstLine);
    await page.keyboard.press('Enter');
    await page.keyboard.type(secondLine);
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.type('  ');

    // Enter escribió líneas en el campo: nada se agregó (ancla positiva: el campo las tiene).
    await expect(field).toHaveValue(`  \n\n${firstLine}\n${secondLine}\n\n  `);
    await expect(withMarker(page, firstLine)).toHaveCount(0);
    expect(await apiTaskTexts(page.request)).toEqual([previous]);

    const response = await pressAdd(page);
    expect(response.status()).toBe(201);
    expect(((await response.json()) as Task).text).toBe(`${firstLine}\n${secondLine}`);

    const item = taskItems(page).first();
    await expect(item).toContainText(firstLine);
    expect(await visibleLines(item)).toEqual([firstLine, secondLine]);
    // Sin blancos en los extremos: lo que se ve empieza y termina en el texto.
    const shown = await taskTextOf(item);
    expect(shown).toBe(shown.trim());
    await expect(taskField(page)).toHaveValue('');
  },
);

test(
  'AC-04 el servidor guarda el texto con los saltos de línea normalizados y sin los blancos Unicode de los extremos',
  { tag: ['@US-004', '@US-004-AC-04'] },
  async () => {
    await createAccount();
    const api = await apiLogin();
    try {
      const response = await api.post(TASKS_PATH, {
        data: { text: '  \r\n\r\n\u00a0 línea uno\r\nlínea dos\rlínea tres \u2003 \n\n' },
      });
      expect(response.status()).toBe(201);
      const created = (await response.json()) as Task;
      expect(created.text).toBe('línea uno\nlínea dos\nlínea tres');

      expect(await apiTaskTexts(api)).toEqual(['línea uno\nlínea dos\nlínea tres']);
    } finally {
      await api.dispose();
    }
  },
);

// ---------------------------------------------------------------------------------------------
// AC-05
// ---------------------------------------------------------------------------------------------

test(
  'AC-05 con el campo vacío no se agrega nada, se ve «Escribir el texto de la tarea.» y el cursor queda en el campo; el mensaje desaparece al agregar una tarea válida',
  { tag: ['@US-004', '@US-004-AC-05'] },
  async ({ page }) => {
    const previous = uniqueText('AC-05 anterior');
    const text = uniqueText('AC-05 válida');
    await enterApp(page, [previous]);

    await addButton(page).click();

    await expect(page.getByText(EMPTY_ERROR, { exact: true })).toBeVisible();
    await expect(taskField(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(taskField(page)).toHaveAccessibleDescription(EMPTY_ERROR);
    await expect(taskField(page)).toBeFocused();
    await expectTaskTexts(page, [previous]);
    expect(await apiTaskTexts(page.request)).toEqual([previous]);

    await taskField(page).fill(text);
    expect((await pressAdd(page)).status()).toBe(201);
    await expectItemText(taskItems(page).first(), text);
    // Ausencia, después del ancla positiva (la tarea ya está en la lista).
    await expect(page.getByText(EMPTY_ERROR, { exact: true })).toHaveCount(0);
    await expect(taskField(page)).not.toHaveAttribute('aria-invalid', 'true');
  },
);

test(
  'AC-05 con solo espacios o líneas en blanco no se agrega nada y se ve «Escribir el texto de la tarea.» con el cursor en el campo',
  { tag: ['@US-004', '@US-004-AC-05'] },
  async ({ page }) => {
    const previous = uniqueText('AC-05 anterior');
    await enterApp(page, [previous]);

    await taskField(page).fill('   \n \n\t  \n');
    await addButton(page).click();

    await expect(page.getByText(EMPTY_ERROR, { exact: true })).toBeVisible();
    await expect(taskField(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(taskField(page)).toHaveAccessibleDescription(EMPTY_ERROR);
    await expect(taskField(page)).toBeFocused();
    await expectTaskTexts(page, [previous]);
    expect(await apiTaskTexts(page.request)).toEqual([previous]);
  },
);

test(
  'AC-05 el servidor rechaza con 400 validation_failed un texto vacío o de solo blancos y no guarda nada',
  { tag: ['@US-004', '@US-004-AC-05'] },
  async () => {
    await createAccount();
    const api = await apiLogin();
    try {
      const anchor = await apiCreateTask(api, uniqueText('AC-05 api ancla'));

      for (const text of ['', '   ', ' \r\n \n\t ', '  　  ']) {
        const response = await api.post(TASKS_PATH, { data: { text } });
        expect(response.status(), JSON.stringify(text)).toBe(400);
        const body = await response.json();
        expect(body.error.code, JSON.stringify(text)).toBe('validation_failed');
        expect(body.error.fields, JSON.stringify(text)).toEqual({ text: 'required' });
      }

      expect(await apiTaskTexts(api)).toEqual([anchor.text]);
    } finally {
      await api.dispose();
    }
  },
);

// ---------------------------------------------------------------------------------------------
// AC-06
// ---------------------------------------------------------------------------------------------

test(
  'AC-06 con 500 caracteres la tarea se agrega completa',
  { tag: ['@US-004', '@US-004-AC-06'] },
  async ({ page }) => {
    const marker = uniqueText('AC-06 límite');
    const text = marker + 'x'.repeat(500 - marker.length);
    expect(text).toHaveLength(500);
    await enterApp(page);

    await taskField(page).fill(text);
    const response = await pressAdd(page);
    expect(response.status()).toBe(201);
    expect(((await response.json()) as Task).text).toBe(text);

    await expectItemText(taskItems(page).first(), text);
    await expect(taskField(page)).toHaveValue('');
    expect(await apiTaskTexts(page.request)).toEqual([text]);
  },
);

test(
  'AC-06 con 501 caracteres no se agrega, se ve «El texto de la tarea no puede pasar de 500 caracteres.» y el texto sigue entero en el campo',
  { tag: ['@US-004', '@US-004-AC-06'] },
  async ({ page }) => {
    const previous = uniqueText('AC-06 anterior');
    const marker = uniqueText('AC-06 excedido');
    const text = marker + 'y'.repeat(501 - marker.length);
    expect(text).toHaveLength(501);
    await enterApp(page, [previous]);

    await taskField(page).fill(text);
    await addButton(page).click();

    await expect(page.getByText(LENGTH_ERROR, { exact: true })).toBeVisible();
    await expect(taskField(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(taskField(page)).toHaveAccessibleDescription(LENGTH_ERROR);
    await expect(taskField(page)).toBeFocused();
    // El campo no recorta: el texto sigue entero.
    await expect(taskField(page)).toHaveValue(text);
    await expectTaskTexts(page, [previous]);
    expect(await apiTaskTexts(page.request)).toEqual([previous]);

    // Quitando un carácter se agrega y el mensaje desaparece.
    const shorter = text.slice(0, 500);
    await taskField(page).fill(shorter);
    expect((await pressAdd(page)).status()).toBe(201);
    await expectItemText(taskItems(page).first(), shorter);
    await expect(page.getByText(LENGTH_ERROR, { exact: true })).toHaveCount(0);
  },
);

test(
  'AC-06 el servidor guarda 500 caracteres y rechaza con 400 validation_failed 501, contados como caracteres y no como bytes',
  { tag: ['@US-004', '@US-004-AC-06'] },
  async () => {
    await createAccount();
    const api = await apiLogin();
    try {
      const exact = 'ñ'.repeat(500);
      const created = await api.post(TASKS_PATH, { data: { text: exact } });
      expect(created.status()).toBe(201);
      expect(((await created.json()) as Task).text).toBe(exact);

      // 500 caracteres que no caben en un solo «char» de UTF-16 también son 500.
      const emoji = '😀'.repeat(500);
      const emojiCreated = await api.post(TASKS_PATH, { data: { text: emoji } });
      expect(emojiCreated.status()).toBe(201);
      expect(((await emojiCreated.json()) as Task).text).toBe(emoji);

      for (const text of ['ñ'.repeat(501), '😀'.repeat(501)]) {
        const response = await api.post(TASKS_PATH, { data: { text } });
        expect(response.status()).toBe(400);
        const body = await response.json();
        expect(body.error.code).toBe('validation_failed');
        expect(body.error.fields).toEqual({ text: 'length' });
      }

      expect(await apiTaskTexts(api)).toEqual([emoji, exact]);
    } finally {
      await api.dispose();
    }
  },
);

// ---------------------------------------------------------------------------------------------
// AC-07
// ---------------------------------------------------------------------------------------------

for (const [failure, mode] of [
  ['el servidor responde con un error', 'fail500'],
  ['no hay conexión', 'abort'],
] as const) {
  test(
    `AC-07 si ${failure} al agregar, la tarea no aparece, el texto sigue en el campo y se ve «No se pudo agregar la tarea. Intentar de nuevo.»; al volver a pulsar con el servidor disponible se agrega una vez`,
    { tag: ['@US-004', '@US-004-AC-07'] },
    async ({ page }) => {
      const previous = uniqueText('AC-07 anterior');
      const text = uniqueText('AC-07 pendiente');
      await enterApp(page, [previous]);
      const setPost = await interceptTasks(page, 'POST', mode);

      await taskField(page).fill(text);
      await addButton(page).click();

      await expect(page.getByRole('alert')).toHaveText(ADD_FAILURE);
      await expect(addButton(page)).toBeFocused();
      await expect(taskField(page)).toHaveValue(text);
      await expectTaskTexts(page, [previous]);

      // En el servidor tampoco quedó (otra página de la misma sesión, como al recargar).
      const other = await page.context().newPage();
      try {
        await other.goto('/');
        await expectTaskTexts(other, [previous]);
      } finally {
        await other.close();
      }

      // Con el servidor disponible: el aviso desaparece y la tarea se agrega una vez.
      setPost('pass');
      const response = await pressAdd(page);
      expect(response.status()).toBe(201);
      await expectTaskTexts(page, [text, previous]);
      await expect(page.getByRole('alert')).toHaveCount(0);
      await expect(taskField(page)).toHaveValue('');

      await page.reload();
      await expectTaskTexts(page, [text, previous]);
    },
  );
}

// ---------------------------------------------------------------------------------------------
// AC-08
// ---------------------------------------------------------------------------------------------

test(
  'AC-08 si la sesión se cerró en otra pestaña, al agregar se ve «Iniciar sesión» y no las tareas; al entrar de nuevo el texto sigue en el campo, sin agregarse',
  { tag: ['@US-004', '@US-004-AC-08'] },
  async ({ page }) => {
    const previous = uniqueText('AC-08 anterior');
    const text = uniqueText('AC-08 pendiente');
    await enterApp(page, [previous]);
    await taskField(page).fill(text);

    // En otra pestaña del mismo navegador se cierra la sesión.
    const other = await page.context().newPage();
    try {
      await other.goto('/');
      await expect(logoutButton(other)).toBeVisible();
      await logoutButton(other).click();
      await expect(loginHeading(other)).toBeVisible();
    } finally {
      await other.close();
    }

    await addButton(page).click();

    await expect(loginHeading(page)).toBeVisible();
    await expect(usernameField(page)).toBeFocused();
    // Ausencias, después del ancla positiva.
    await expect(taskItems(page)).toHaveCount(0);
    await expect(taskField(page)).toHaveCount(0);
    await expect(page.getByText(previous)).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);

    // Al entrar de nuevo el texto sigue en el campo y no se agregó.
    await signIn(page, USERNAME, PASSWORD);
    await expect(taskField(page)).toHaveValue(text);
    await expectTaskTexts(page, [previous]);
    expect(await apiTaskTexts(page.request)).toEqual([previous]);

    // Y se agrega cuando el dueño pulsa «Agregar tarea».
    expect((await pressAdd(page)).status()).toBe(201);
    await expectTaskTexts(page, [text, previous]);
    await expect(taskField(page)).toHaveValue('');
  },
);

// ---------------------------------------------------------------------------------------------
// AC-09
// ---------------------------------------------------------------------------------------------

test(
  'AC-09 quien abre la app sin sesión ve «Iniciar sesión» y ninguna tarea ni el campo para crear una',
  { tag: ['@US-004', '@US-004-AC-09'] },
  async ({ page }) => {
    await createAccount();
    const owner = await apiLogin();
    const text = uniqueText('AC-09 guardada');
    try {
      await apiCreateTask(owner, text);
    } finally {
      await owner.dispose();
    }

    await page.goto('/');
    await expect(loginHeading(page)).toBeVisible();
    // Ausencias, después del ancla positiva.
    await expect(page.getByText(text)).toHaveCount(0);
    await expect(taskList(page)).toHaveCount(0);
    await expect(taskField(page)).toHaveCount(0);
    await expect(addButton(page)).toHaveCount(0);
  },
);

test(
  'AC-09 pedir o crear tareas directamente al servidor sin sesión, con una cookie desconocida o con una sesión cerrada da 401 unauthorized y no crea nada',
  { tag: ['@US-004', '@US-004-AC-09'] },
  async () => {
    await createAccount();
    const owner = await apiLogin();
    const anonymous = await newApiContext();
    const unknown = await newApiContext({ Cookie: 'aes_session=cookie-que-no-existe' });
    const closed = await apiLogin();
    try {
      const saved = await apiCreateTask(owner, uniqueText('AC-09 guardada'));
      expect((await closed.delete(SESSION_PATH)).status()).toBe(204);

      for (const [label, api] of [
        ['sin cookie', anonymous],
        ['con una cookie desconocida', unknown],
        ['con una sesión cerrada', closed],
      ] as const) {
        const list = await api.get(TASKS_PATH);
        expect(list.status(), `GET ${label}`).toBe(401);
        expect((await list.json()).error.code, `GET ${label}`).toBe('unauthorized');
        expect(await list.text(), `GET ${label}`).not.toContain(saved.text);

        // Sea cual sea el cuerpo, sin sesión es 401.
        for (const data of [{ text: 'no debe crearse' }, { text: '' }, { otra: 1 }]) {
          const create = await api.post(TASKS_PATH, { data });
          expect(create.status(), `POST ${label} ${JSON.stringify(data)}`).toBe(401);
          expect((await create.json()).error.code, `POST ${label}`).toBe('unauthorized');
          // El 401 no cambia la cookie.
          const cookies = create
            .headersArray()
            .filter((header) => header.name.toLowerCase() === 'set-cookie');
          expect(cookies, `POST ${label}`).toHaveLength(0);
        }
      }

      // Nada se creó: el dueño solo tiene su tarea.
      expect(await apiTaskTexts(owner)).toEqual([saved.text]);
    } finally {
      await owner.dispose();
      await anonymous.dispose();
      await unknown.dispose();
      await closed.dispose();
    }
  },
);

test(
  'AC-09 al pulsar «Cerrar sesión» con un texto sin agregar, el texto se descarta: al volver a entrar el campo está vacío y no se agregó nada',
  { tag: ['@US-004', '@US-004-AC-09'] },
  async ({ page }) => {
    const previous = uniqueText('AC-09 anterior');
    const text = uniqueText('AC-09 sin agregar');
    await enterApp(page, [previous]);

    await taskField(page).fill(text);
    await logoutButton(page).click();
    await expect(loginHeading(page)).toBeVisible();

    await signIn(page, USERNAME, PASSWORD);
    await expect(taskField(page)).toBeVisible();
    await expect(taskField(page)).toHaveValue('');
    await expectTaskTexts(page, [previous]);
    expect(await apiTaskTexts(page.request)).toEqual([previous]);
  },
);

// ---------------------------------------------------------------------------------------------
// AC-10
// ---------------------------------------------------------------------------------------------

for (const [failure, mode] of [
  ['el servidor responde con un error', 'fail500'],
  ['no hay conexión', 'abort'],
] as const) {
  test(
    `AC-10 si ${failure} al cargar las tareas, se ve «No se pudieron cargar las tareas.» con «Reintentar», se puede agregar y al reintentar se ven todas`,
    { tag: ['@US-004', '@US-004-AC-10'] },
    async ({ page }) => {
      const older = uniqueText('AC-10 antigua');
      const newer = uniqueText('AC-10 reciente');
      const added = uniqueText('AC-10 agregada con el aviso');
      await enterApp(page, [older, newer]);
      const setGet = await interceptTasks(page, 'GET', mode);

      await page.reload();

      await expect(page.getByRole('alert')).toHaveText(LOAD_FAILURE);
      await expect(retryLoadButton(page)).toBeVisible();
      await expect(taskField(page)).toBeVisible();
      await expect(addButton(page)).toBeVisible();

      // Se puede seguir anotando.
      await taskField(page).fill(added);
      expect((await pressAdd(page)).status()).toBe(201);
      await expect(taskField(page)).toHaveValue('');

      // Con el servidor disponible, «Reintentar» muestra todas las tareas.
      setGet('pass');
      await retryLoadButton(page).click();
      await expectTaskTexts(page, [added, newer, older]);
      await expect(page.getByRole('alert')).toHaveCount(0);
      await expect(retryLoadButton(page)).toHaveCount(0);
      await expect(tasksHeading(page)).toBeFocused();
    },
  );
}

// ---------------------------------------------------------------------------------------------
// AC-11
// ---------------------------------------------------------------------------------------------

/**
 * Recorre los estados de la pantalla de tareas (lista, error en el campo, aviso al agregar y
 * aviso al cargar) y en cada uno exige que no haya incumplimientos WCAG 2.2 AA ni
 * desplazamiento horizontal. `longWord` es el texto que se escribe en el campo.
 */
async function checkEveryState(page: Page, longWord: string): Promise<void> {
  // La lista, con una palabra larguísima y un texto de dos líneas.
  await expect(taskItems(page).first()).toBeVisible();
  await expect(taskField(page)).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectNoWcagViolations(page);

  // Un error en el campo.
  await addButton(page).click();
  await expect(taskField(page)).toHaveAccessibleDescription(EMPTY_ERROR);
  await expectNoHorizontalScroll(page);
  await expectNoWcagViolations(page);

  // El campo con la palabra larga y el aviso de que no se pudo agregar.
  const setPost = await interceptTasks(page, 'POST', 'fail500');
  await taskField(page).fill(longWord);
  await expectNoHorizontalScroll(page);
  await addButton(page).click();
  await expect(page.getByRole('alert')).toHaveText(ADD_FAILURE);
  await expect(taskField(page)).toHaveValue(longWord);
  await expectNoHorizontalScroll(page);
  await expectNoWcagViolations(page);
  setPost('pass');

  // El aviso de que no se pudieron cargar las tareas.
  await interceptTasks(page, 'GET', 'fail500');
  await page.reload();
  await expect(page.getByRole('alert')).toHaveText(LOAD_FAILURE);
  await expect(retryLoadButton(page)).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectNoWcagViolations(page);
}

test(
  'AC-11 en escritorio la pantalla de tareas, con la lista, con un error en el campo y con cada aviso, no tiene incumplimientos WCAG 2.2 AA',
  { tag: ['@US-004', '@US-004-AC-11'] },
  async ({ page }) => {
    await enterApp(page, [uniqueText('AC-11 una línea'), `${uniqueText('AC-11 dos')}\nsegunda línea`]);
    await checkEveryState(page, uniqueText('AC-11 texto pendiente'));
  },
);

test(
  'AC-11 en un celular de 360 px la pantalla de tareas, también con una palabra de 500 letras, se ve completa sin desplazamiento horizontal y sin incumplimientos WCAG 2.2 AA',
  { tag: ['@US-004', '@US-004-AC-11'] },
  async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    const longWord = 'M'.repeat(500);
    await enterApp(page, [longWord, `${uniqueText('AC-11 dos')}\nsegunda línea`]);
    await checkEveryState(page, longWord);
  },
);

test(
  'AC-11 se puede agregar una tarea solo con el teclado: Tab al campo, escribir, Tab al botón y Enter',
  { tag: ['@US-004', '@US-004-AC-11'] },
  async ({ page }) => {
    const text = uniqueText('AC-11 con teclado');
    await enterApp(page);

    await tabTo(page, taskField(page));
    await expect(taskField(page)).toBeFocused();
    await page.keyboard.type(text);
    await page.keyboard.press('Tab');
    await expect(addButton(page)).toBeFocused();

    const response = waitForTaskPost(page);
    await page.keyboard.press('Enter');
    expect((await response).status()).toBe(201);

    await expectItemText(taskItems(page).first(), text);
    await expect(taskField(page)).toHaveValue('');
    await expect(taskField(page)).toBeFocused();
  },
);
