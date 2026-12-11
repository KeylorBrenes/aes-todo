import { type Page } from '@playwright/test';
import { test, expect, BASE_URL } from '../fixtures/app';
import { clearTimers, expectRetryDelays, expectTimer, retryDelays } from '../support/clock';
import { completedHeading, completedItemOf, completedItems, completedList } from '../support/complete';
import { expireSessions, taskDeletedAt, taskRow } from '../support/database';
import { COSTA_RICA, ISO_UTC_MS } from '../support/dates';
import {
  DELETED_TEXT,
  DELETE_FAILURE,
  DELETE_TEXT,
  DELETE_TITLE,
  NOTICE_MS,
  UNDO_DELETE_FAILURE,
  buttonColors,
  buttonNames,
  completedTexts,
  confirmDelete,
  deleteBusy,
  deleteButton,
  deleteCancel,
  deleteDialog,
  deleteFailure,
  deletePath,
  deletedNotice,
  deletedText,
  deleteWithKeyboard,
  expectCompletedTexts,
  expectNoOverlap,
  expectPendingTexts,
  expectNoticeStillB,
  expireNotice,
  openDeleteDialog,
  pendingTexts,
  pressDelete,
  pressUndoDelete,
  restorePath,
  routeDelete,
  routeRestore,
  seedStates,
  undoDelete,
  undoInProgressThenDeleteOther,
  undoDeleteFailure,
  waitForDelete,
  waitForRestore,
  withoutDeletedAt,
} from '../support/delete';
import { openEdit, editButton, editField, itemAt, trackPatches } from '../support/edit';
import {
  announcementRoles,
  expectNoHorizontalScroll,
  expectNoWcagViolations,
  watchAnnouncement,
} from '../support/screen';
import { VIEWPORTS, expectInsideViewport } from '../support/seed';
import {
  PASSWORD,
  SESSION_PATH,
  USERNAME,
  apiLogin,
  createAccount,
  loginHeading,
  newApiContext,
  signIn,
} from '../support/session';
import { startPath } from '../support/start';
import {
  apiCreateTask,
  apiTaskList,
  emptyMessage,
  itemOf,
  taskField,
  taskItems,
  uniqueText,
  visibleLines,
  type Task,
} from '../support/tasks';

// Pruebas de aceptación de US-007 («Eliminar una tarea»). Hablan con la app solo a través del contrato de
// interfaz de specs/US-007/plan.md: las rutas POST /api/tasks/{id}/delete y /restore, y en la pantalla el
// botón «Eliminar» del `listitem`, el diálogo de confirmación (`dialog`), el aviso «Tarea eliminada.» con
// «Deshacer» y los avisos de fallo. La cuenta, el inicio de sesión y crear, iniciar, completar y editar
// tareas (US-001, US-002, US-004, US-005, US-006, US-008 y US-009) son solo el punto de partida.
//
// Cada prueba arranca su propio servidor con una base vacía (fixtures/app.ts), crea su cuenta y
// encuentra sus tareas por un texto único: nunca compara totales. Lo que espera la pantalla (los
// reintentos a 1 s y 2 s y los 8 s del aviso) se comprueba con el reloj simulado (support/clock.ts), sin
// esperar tiempo real. Que la fila siga en la base, con `deleted_at` y sin tocar lo demás, se lee de la
// base de la prueba (support/database.ts).

test.use({ timezoneId: COSTA_RICA });

// ---------------------------------------------------------------------------------------------
// AC-01
// ---------------------------------------------------------------------------------------------

test(
  'AC-01 cada tarea, pendiente o completada, tiene «Eliminar» al final de sus acciones y neutro como «Editar»',
  { tag: ['@US-007', '@US-007-AC-01'] },
  async ({ page, app }) => {
    const pending = uniqueText('AC-01 botón pendiente');
    const done = uniqueText('AC-01 botón completada');
    await seedStates(page, app.dbPath, [
      { text: done, state: 'completed' },
      { text: pending, state: 'new' },
    ]);

    const pendingItem = itemOf(page, pending);
    const doneItem = completedItemOf(page, done);
    for (const [item, text] of [
      [pendingItem, pending],
      [doneItem, done],
    ] as const) {
      await expect(deleteButton(item)).toHaveCount(1);
      await expect(deleteButton(item)).toHaveText('Eliminar');
      await expect(deleteButton(item)).toHaveAccessibleName(`Eliminar: ${text}`);
      // Al final de las acciones de la tarjeta.
      expect((await buttonNames(item)).at(-1)).toBe(`Eliminar: ${text}`);
    }
    // Neutro, como «Editar»: el rojo queda para la papelera (D-03).
    await expect(editButton(pendingItem)).toBeVisible();
    expect(await buttonColors(deleteButton(pendingItem))).toEqual(
      await buttonColors(editButton(pendingItem)),
    );
  },
);

test(
  'AC-01 al eliminar una tarea iniciada y después una completada, cada una deja su sección, las demás siguen en el mismo orden, la fila queda en la base con su eliminación y todo sigue igual al recargar y desde otro navegador',
  { tag: ['@US-007', '@US-007-AC-01'] },
  async ({ page, browser, app }) => {
    const texts = {
      doneOne: uniqueText('AC-01 completada uno'),
      newOne: uniqueText('AC-01 sin iniciar uno'),
      started: uniqueText('AC-01 iniciada'),
      doneTwo: uniqueText('AC-01 completada dos'),
      newTwo: uniqueText('AC-01 sin iniciar dos'),
      doneThree: uniqueText('AC-01 completada tres'),
    };
    const tasks = await seedStates(page, app.dbPath, [
      { text: texts.doneOne, state: 'completed' },
      { text: texts.newOne, state: 'new' },
      { text: texts.started, state: 'started' },
      { text: texts.doneTwo, state: 'completed' },
      { text: texts.newTwo, state: 'new' },
      { text: texts.doneThree, state: 'completed' },
    ]);
    const idOf = (text: string) => tasks.find((task) => task.text === text)!.id;
    const pendingBefore = await pendingTexts(page);
    const completedBefore = await completedTexts(page);
    expect([...pendingBefore].sort()).toEqual([texts.newOne, texts.started, texts.newTwo].sort());
    expect([...completedBefore].sort()).toEqual(
      [texts.doneOne, texts.doneTwo, texts.doneThree].sort(),
    );

    // Una pendiente iniciada: pide el diálogo y confirma; el servidor responde 200 con la tarea eliminada.
    const startedTask = tasks.find((task) => task.text === texts.started)!;
    const startedRow = taskRow(app.dbPath, startedTask.id);
    const deletedStarted = await pressDelete(page, itemOf(page, texts.started), startedTask.id);
    expect({
      id: deletedStarted.id,
      text: deletedStarted.text,
      createdAt: deletedStarted.createdAt,
      startedAt: deletedStarted.startedAt,
      completedAt: deletedStarted.completedAt,
    }).toEqual({
      id: startedTask.id,
      text: texts.started,
      createdAt: startedTask.createdAt,
      startedAt: startedTask.startedAt,
      completedAt: null,
    });
    await expectPendingTexts(
      page,
      pendingBefore.filter((text) => text !== texts.started),
    );
    await expectCompletedTexts(page, completedBefore);
    await expect(deleteDialog(page)).toHaveCount(0);
    // La fila sigue en la base: solo cambió `deleted_at`.
    expect(taskDeletedAt(app.dbPath, startedTask.id)).toBe(deletedStarted.deletedAt);
    expect(withoutDeletedAt(taskRow(app.dbPath, startedTask.id))).toEqual(
      withoutDeletedAt(startedRow),
    );

    // Una completada (la del medio).
    const doneTask = tasks.find((task) => task.text === texts.doneTwo)!;
    const doneRow = taskRow(app.dbPath, doneTask.id);
    const deletedDone = await pressDelete(page, completedItemOf(page, texts.doneTwo), doneTask.id);
    expect(deletedDone.completedAt).toBe(doneTask.completedAt);
    const pendingAfter = pendingBefore.filter((text) => text !== texts.started);
    const completedAfter = completedBefore.filter((text) => text !== texts.doneTwo);
    await expectCompletedTexts(page, completedAfter);
    await expectPendingTexts(page, pendingAfter);
    expect(taskDeletedAt(app.dbPath, doneTask.id)).toBe(deletedDone.deletedAt);
    expect(withoutDeletedAt(taskRow(app.dbPath, doneTask.id))).toEqual(withoutDeletedAt(doneRow));
    // Las demás siguen sin eliminar.
    for (const text of [texts.newOne, texts.newTwo, texts.doneOne, texts.doneThree]) {
      expect(taskDeletedAt(app.dbPath, idOf(text)), text).toBeNull();
    }

    // Al recargar, las mismas.
    await page.reload();
    await expectPendingTexts(page, pendingAfter);
    await expectCompletedTexts(page, completedAfter);
    expect((await apiTaskList(page.request)).map((task) => task.id).sort()).toEqual(
      [texts.newOne, texts.newTwo, texts.doneOne, texts.doneThree].map(idOf).sort(),
    );

    // Desde otro navegador (otro contexto, misma zona horaria): las mismas.
    const other = await browser.newContext({ baseURL: BASE_URL, timezoneId: COSTA_RICA });
    try {
      const otherPage = await other.newPage();
      await otherPage.goto('/');
      await expect(loginHeading(otherPage)).toBeVisible();
      await signIn(otherPage, USERNAME, PASSWORD);
      await expectPendingTexts(otherPage, pendingAfter);
      await expectCompletedTexts(otherPage, completedAfter);
    } finally {
      await other.close();
    }
  },
);

test(
  'AC-01 al eliminar una tarea sin iniciar, las otras siguen en el mismo orden y no vuelve al recargar',
  { tag: ['@US-007', '@US-007-AC-01'] },
  async ({ page, app }) => {
    const texts = [
      uniqueText('AC-01 sin iniciar uno'),
      uniqueText('AC-01 sin iniciar dos'),
      uniqueText('AC-01 sin iniciar tres'),
    ];
    const tasks = await seedStates(
      page,
      app.dbPath,
      texts.map((text) => ({ text, state: 'new' as const })),
    );
    const before = await pendingTexts(page);
    const target = before[1];
    const task = tasks.find((candidate) => candidate.text === target)!;

    await pressDelete(page, itemOf(page, target), task.id);
    await expectPendingTexts(
      page,
      before.filter((text) => text !== target),
    );
    expect(taskDeletedAt(app.dbPath, task.id)).not.toBeNull();

    await page.reload();
    await expectPendingTexts(
      page,
      before.filter((text) => text !== target),
    );
  },
);

test(
  'AC-01 POST /api/tasks/{id}/delete responde 200 con la tarea y su deletedAt (ignora el cuerpo), no borra la fila ni toca otro campo, y la lista deja de entregarla',
  { tag: ['@US-007', '@US-007-AC-01'] },
  async ({ app }) => {
    await createAccount();
    const api = await apiLogin();
    try {
      const kept = await apiCreateTask(api, uniqueText('AC-01 api conservada'));
      const target = await apiCreateTask(api, uniqueText('AC-01 api eliminada'));
      expect((await api.post(startPath(target.id))).status()).toBe(200);
      const before = taskRow(app.dbPath, target.id);
      expect(taskDeletedAt(app.dbPath, target.id)).toBeNull();

      const response = await api.post(deletePath(target.id), {
        data: { text: 'otro texto', deletedAt: null },
      });
      expect(response.status()).toBe(200);
      const deleted = (await response.json()) as Task;
      expect(deleted.id).toBe(target.id);
      expect(deleted.text).toBe(target.text);
      expect(deleted.createdAt).toBe(target.createdAt);
      expect(String(deleted.startedAt)).toMatch(ISO_UTC_MS);
      expect(deleted.completedAt).toBeNull();
      expect(String(deleted.deletedAt)).toMatch(ISO_UTC_MS);

      // La fila sigue en la base, con su hora de eliminación y todo lo demás igual.
      expect(taskDeletedAt(app.dbPath, target.id)).toBe(deleted.deletedAt);
      expect(withoutDeletedAt(taskRow(app.dbPath, target.id))).toEqual(withoutDeletedAt(before));

      // La lista ya no la entrega y la otra sigue ahí, sin eliminar.
      const list = await apiTaskList(api);
      expect(list.map(({ id, deletedAt }) => ({ id, deletedAt }))).toEqual([
        { id: kept.id, deletedAt: null },
      ]);
    } finally {
      await api.dispose();
    }
  },
);

for (const [name, pathOf] of [
  ['delete', deletePath],
  ['restore', restorePath],
] as const) {
  test(
    `AC-01 POST /api/tasks/{id}/${name} con una tarea que no existe o con un id que no es un entero positivo responde 404 not_found, sin sesión 401 y con otro método 405, sin cambiar nada`,
    { tag: ['@US-007', '@US-007-AC-01'] },
    async ({ app }) => {
      await createAccount();
      const api = await apiLogin();
      const anonymous = await newApiContext();
      const unknown = await newApiContext({ Cookie: 'aes_session=cookie-que-no-existe' });
      const closed = await apiLogin();
      try {
        const task = await apiCreateTask(api, uniqueText(`AC-01 api ${name} errores`));
        const row = taskRow(app.dbPath, task.id);
        expect((await closed.delete(SESSION_PATH)).status()).toBe(204);

        for (const id of ['999999', '0', '-1', 'abc', '1.5', '99999999999999999999']) {
          const response = await api.post(pathOf(id));
          expect(response.status(), `POST /${name} con id «${id}»`).toBe(404);
          expect((await response.json()).error.code, `POST /${name} con id «${id}»`).toBe(
            'not_found',
          );
        }
        for (const [label, client] of [
          ['sin cookie', anonymous],
          ['con una cookie desconocida', unknown],
          ['con una sesión cerrada', closed],
        ] as const) {
          const response = await client.post(pathOf(task.id));
          expect(response.status(), `POST /${name} ${label}`).toBe(401);
          expect((await response.json()).error.code, `POST /${name} ${label}`).toBe('unauthorized');
        }
        for (const method of ['get', 'put', 'patch', 'delete'] as const) {
          const response = await api[method](pathOf(task.id));
          expect(response.status(), `${method.toUpperCase()} /${name}`).toBe(405);
        }

        // Nada cambió: la tarea sigue como estaba, sin eliminar.
        expect(taskRow(app.dbPath, task.id)).toEqual(row);
        expect((await apiTaskList(api)).map(({ id, deletedAt }) => ({ id, deletedAt }))).toEqual([
          { id: task.id, deletedAt: null },
        ]);
      } finally {
        await api.dispose();
        await anonymous.dispose();
        await unknown.dispose();
        await closed.dispose();
      }
    },
  );
}

// ---------------------------------------------------------------------------------------------
// AC-02
// ---------------------------------------------------------------------------------------------

for (const [name, close] of [
  ['pulsa «Cancelar»', (page: Page) => deleteCancel(page).click()],
  ['pulsa Escape', (page: Page) => page.keyboard.press('Escape')],
  [
    'pulsa Intro con el foco donde empieza («Cancelar»)',
    (page: Page) => page.keyboard.press('Enter'),
  ],
] as const) {
  test(
    `AC-02 con el diálogo abierto, si el dueño ${name}, se cierra sin pedir nada, la tarea sigue en la lista (también al recargar) y el foco vuelve a su «Eliminar»`,
    { tag: ['@US-007', '@US-007-AC-02'] },
    async ({ page, app }) => {
      const text = uniqueText('AC-02 cancelar');
      const other = uniqueText('AC-02 otra');
      const [task] = await seedStates(page, app.dbPath, [
        { text, state: 'started' },
        { text: other, state: 'new' },
      ]);
      const before = await pendingTexts(page);
      const item = itemOf(page, text);
      const net = await routeDelete(page, ['pass']);

      // El diálogo: título, texto, los dos botones en orden y el foco en «Cancelar» (D-02, D-08).
      await openDeleteDialog(page, item);
      const dialog = deleteDialog(page);
      await expect(dialog.getByRole('heading', { name: DELETE_TITLE, level: 2 })).toBeVisible();
      await expect(dialog.getByText(DELETE_TEXT, { exact: true })).toBeVisible();
      await expect(dialog.getByRole('button')).toHaveText(['Cancelar', 'Eliminar']);
      await expect(deleteCancel(page)).toBeFocused();
      await close(page);

      // El diálogo se cierra, la tarea sigue ahí y el foco vuelve al botón de la tarjeta.
      await expect(deleteButton(item)).toBeFocused();
      await expect(deleteDialog(page)).toHaveCount(0);
      await expectPendingTexts(page, before);
      await expect(page.getByRole('alert')).toHaveCount(0);
      await expect(deletedText(page)).toHaveCount(0);

      // No salió ninguna petición para eliminar, y la tarea sigue sin eliminar.
      await net.settle();
      expect(net.attempts()).toBe(0);
      expect(taskDeletedAt(app.dbPath, task.id)).toBeNull();

      // Al recargar, la misma.
      await page.reload();
      await expectPendingTexts(page, before);
      expect(taskDeletedAt(app.dbPath, task.id)).toBeNull();
    },
  );
}

test(
  'AC-02 con una tarea completada, Escape cierra el diálogo sin pedir nada y el foco vuelve al «Eliminar» de esa tarea',
  { tag: ['@US-007', '@US-007-AC-02'] },
  async ({ page, app }) => {
    const text = uniqueText('AC-02 completada');
    const pending = uniqueText('AC-02 pendiente');
    const [task] = await seedStates(page, app.dbPath, [
      { text, state: 'completed' },
      { text: pending, state: 'new' },
    ]);
    const net = await routeDelete(page, ['pass']);
    const item = completedItemOf(page, text);

    await openDeleteDialog(page, item);
    await expect(deleteCancel(page)).toBeFocused();
    await page.keyboard.press('Escape');

    await expect(deleteButton(item)).toBeFocused();
    await expect(deleteDialog(page)).toHaveCount(0);
    await expectCompletedTexts(page, [text]);
    await net.settle();
    expect(net.attempts()).toBe(0);
    expect(taskDeletedAt(app.dbPath, task.id)).toBeNull();
  },
);

// ---------------------------------------------------------------------------------------------
// AC-03
// ---------------------------------------------------------------------------------------------

test(
  'AC-03 al pulsar «Deshacer» antes de 8 s, la tarea iniciada y la completada vuelven a su lugar con su texto, sus fechas y la duración, y siguen ahí al recargar',
  { tag: ['@US-007', '@US-007-AC-03'] },
  async ({ page, app }) => {
    const texts = {
      doneOne: uniqueText('AC-03 completada uno'),
      newOne: uniqueText('AC-03 sin iniciar uno'),
      started: uniqueText('AC-03 iniciada'),
      doneTwo: uniqueText('AC-03 completada dos'),
      newTwo: uniqueText('AC-03 sin iniciar dos'),
    };
    const tasks = await seedStates(
      page,
      app.dbPath,
      [
        { text: texts.doneOne, state: 'completed' },
        { text: texts.newOne, state: 'new' },
        { text: texts.started, state: 'started' },
        { text: texts.doneTwo, state: 'completed' },
        { text: texts.newTwo, state: 'new' },
      ],
      true,
    );
    const startedTask = tasks.find((task) => task.text === texts.started)!;
    const doneTask = tasks.find((task) => task.text === texts.doneOne)!;
    const pendingBefore = await pendingTexts(page);
    const completedBefore = await completedTexts(page);
    const startedLines = await visibleLines(itemOf(page, texts.started), true);
    const doneLines = await visibleLines(completedItemOf(page, texts.doneOne), true);
    expect(startedLines.some((line) => line.startsWith('Iniciada el '))).toBe(true);
    expect(doneLines.some((line) => line.startsWith('Duró '))).toBe(true);
    const startedRow = taskRow(app.dbPath, startedTask.id);
    const doneRow = taskRow(app.dbPath, doneTask.id);

    // La iniciada: se elimina y «Deshacer» la devuelve a su lugar, tal como estaba.
    await pressDelete(page, itemOf(page, texts.started), startedTask.id);
    await expectPendingTexts(
      page,
      pendingBefore.filter((text) => text !== texts.started),
    );
    await expect(undoDelete(page)).toHaveText('Deshacer');
    await expect(undoDelete(page)).toHaveAccessibleName(`Deshacer eliminación: ${texts.started}`);
    const restoredStarted = await pressUndoDelete(page, startedTask.id);
    expect({
      id: restoredStarted.id,
      text: restoredStarted.text,
      createdAt: restoredStarted.createdAt,
      startedAt: restoredStarted.startedAt,
      completedAt: restoredStarted.completedAt,
    }).toEqual({
      id: startedTask.id,
      text: texts.started,
      createdAt: startedTask.createdAt,
      startedAt: startedTask.startedAt,
      completedAt: null,
    });
    await expectPendingTexts(page, pendingBefore);
    expect(await visibleLines(itemOf(page, texts.started), true)).toEqual(startedLines);
    await expect(deletedText(page)).toHaveCount(0);
    expect(taskRow(app.dbPath, startedTask.id)).toEqual(startedRow);

    // La completada: lo mismo, con su duración.
    await pressDelete(page, completedItemOf(page, texts.doneOne), doneTask.id);
    await expectCompletedTexts(
      page,
      completedBefore.filter((text) => text !== texts.doneOne),
    );
    const restoredDone = await pressUndoDelete(page, doneTask.id);
    expect(restoredDone.completedAt).toBe(doneTask.completedAt);
    expect(restoredDone.startedAt).toBe(doneTask.startedAt);
    await expectCompletedTexts(page, completedBefore);
    await expectPendingTexts(page, pendingBefore);
    expect(await visibleLines(completedItemOf(page, texts.doneOne), true)).toEqual(doneLines);
    await expect(deletedText(page)).toHaveCount(0);
    expect(taskRow(app.dbPath, doneTask.id)).toEqual(doneRow);

    // Al recargar, siguen ahí.
    await page.clock.resume();
    await page.reload();
    await expectPendingTexts(page, pendingBefore);
    await expectCompletedTexts(page, completedBefore);
    expect(await visibleLines(itemOf(page, texts.started), true)).toEqual(startedLines);
    expect(await visibleLines(completedItemOf(page, texts.doneOne), true)).toEqual(doneLines);
  },
);

test(
  'AC-03 POST /api/tasks/{id}/restore responde 200 con la tarea y deletedAt null (ignora el cuerpo), la devuelve a la lista en su lugar con todos sus campos, y con una tarea que no está eliminada responde 200 sin cambios',
  { tag: ['@US-007', '@US-007-AC-03'] },
  async ({ app }) => {
    await createAccount();
    const api = await apiLogin();
    try {
      const first = await apiCreateTask(api, uniqueText('AC-03 api primera'));
      const middle = await apiCreateTask(api, uniqueText('AC-03 api del medio'));
      const last = await apiCreateTask(api, uniqueText('AC-03 api última'));
      expect((await api.post(startPath(middle.id))).status()).toBe(200);
      const listBefore = await apiTaskList(api);
      const middleBefore = listBefore.find((task) => task.id === middle.id)!;
      const rowBefore = taskRow(app.dbPath, middle.id);

      // Sin estar eliminada: 200 y nada cambia.
      const untouched = await api.post(restorePath(middle.id));
      expect(untouched.status()).toBe(200);
      expect(await untouched.json()).toEqual(middleBefore);
      expect(taskRow(app.dbPath, middle.id)).toEqual(rowBefore);

      // Eliminada, desaparece de la lista; recuperada (con un cuerpo que se ignora), vuelve igual.
      expect((await api.post(deletePath(middle.id))).status()).toBe(200);
      expect((await apiTaskList(api)).map((task) => task.id)).toEqual(
        listBefore.map((task) => task.id).filter((id) => id !== middle.id),
      );
      const response = await api.post(restorePath(middle.id), { data: { deletedAt: 'x' } });
      expect(response.status()).toBe(200);
      expect(await response.json()).toEqual(middleBefore);
      expect(taskDeletedAt(app.dbPath, middle.id)).toBeNull();
      expect(taskRow(app.dbPath, middle.id)).toEqual(rowBefore);
      expect(await apiTaskList(api)).toEqual(listBefore);
      expect(listBefore.map((task) => task.id).sort()).toEqual(
        [first.id, middle.id, last.id].sort(),
      );
      expect(listBefore.every((task) => task.deletedAt === null)).toBe(true);
    } finally {
      await api.dispose();
    }
  },
);

// ---------------------------------------------------------------------------------------------
// AC-04
// ---------------------------------------------------------------------------------------------

test(
  'AC-04 si pasan 8 s sin pulsar «Deshacer», el aviso desaparece justo a los 8 s y la tarea sigue eliminada, también al recargar',
  { tag: ['@US-007', '@US-007-AC-04'] },
  async ({ page, app }) => {
    const text = uniqueText('AC-04 vence');
    const other = uniqueText('AC-04 otra');
    const [task] = await seedStates(
      page,
      app.dbPath,
      [
        { text, state: 'new' },
        { text: other, state: 'new' },
      ],
      true,
    );
    await clearTimers(page);
    await pressDelete(page, itemOf(page, text), task.id);

    // El aviso con «Deshacer», y su espera de 8 s programada (ancla positiva).
    await expect(deletedText(page)).toBeVisible();
    await expect(undoDelete(page)).toBeVisible();
    await expectTimer(page, NOTICE_MS);
    await page.clock.runFor(NOTICE_MS - 1);
    await expect(deletedText(page)).toBeVisible();
    await expect(undoDelete(page)).toBeVisible();

    await page.clock.runFor(1);
    await expect(deletedText(page)).toHaveCount(0);
    await expect(undoDelete(page)).toHaveCount(0);
    // La tarea sigue eliminada (ancla positiva: la otra sigue en la lista).
    await expectPendingTexts(page, [other]);
    expect(taskDeletedAt(app.dbPath, task.id)).not.toBeNull();

    await page.clock.resume();
    await page.reload();
    await expectPendingTexts(page, [other]);
    expect(taskDeletedAt(app.dbPath, task.id)).not.toBeNull();
  },
);

test(
  'AC-04 si elimina otra tarea antes, el aviso pasa a la segunda tarea y cuenta 8 s desde ahí; la primera sigue eliminada, también al recargar',
  { tag: ['@US-007', '@US-007-AC-04'] },
  async ({ page, app }) => {
    const first = uniqueText('AC-04 primera eliminada');
    const second = uniqueText('AC-04 segunda eliminada');
    const kept = uniqueText('AC-04 conservada');
    const tasks = await seedStates(
      page,
      app.dbPath,
      [
        { text: first, state: 'new' },
        { text: second, state: 'new' },
        { text: kept, state: 'new' },
      ],
      true,
    );
    const idOf = (text: string) => tasks.find((task) => task.text === text)!.id;
    await clearTimers(page);
    await pressDelete(page, itemOf(page, first), idOf(first));
    await expect(undoDelete(page)).toHaveAccessibleName(`Deshacer eliminación: ${first}`);
    await expectTimer(page, NOTICE_MS);
    await page.clock.runFor(5000);
    await expect(deletedText(page)).toBeVisible();

    // Elimina otra: el aviso es de la segunda y vuelve a contar 8 s.
    await clearTimers(page);
    await pressDelete(page, itemOf(page, second), idOf(second));
    await expect(undoDelete(page)).toHaveAccessibleName(`Deshacer eliminación: ${second}`);
    await expect(deletedText(page)).toHaveCount(1);
    await expect(undoDelete(page)).toHaveCount(1);
    await expectTimer(page, NOTICE_MS);
    // La espera de la primera (que vencía 3 s después) ya no cuenta.
    await page.clock.runFor(NOTICE_MS - 1);
    await expect(deletedText(page)).toBeVisible();
    await expect(undoDelete(page)).toHaveAccessibleName(`Deshacer eliminación: ${second}`);

    await page.clock.runFor(1);
    await expect(deletedText(page)).toHaveCount(0);
    // Las dos siguen eliminadas (ancla positiva: la conservada sigue en la lista).
    await expectPendingTexts(page, [kept]);
    expect(taskDeletedAt(app.dbPath, idOf(first))).not.toBeNull();
    expect(taskDeletedAt(app.dbPath, idOf(second))).not.toBeNull();

    await page.clock.resume();
    await page.reload();
    await expectPendingTexts(page, [kept]);
  },
);

test(
  'AC-04 solo se puede deshacer la última eliminación: eliminar otra tarea reemplaza el aviso y la primera queda eliminada, también al recargar',
  { tag: ['@US-007', '@US-007-AC-04'] },
  async ({ page, app }) => {
    const first = uniqueText('AC-04 solo la última, primera');
    const second = uniqueText('AC-04 solo la última, segunda');
    const kept = uniqueText('AC-04 solo la última, conservada');
    const tasks = await seedStates(
      page,
      app.dbPath,
      [
        { text: first, state: 'new' },
        { text: second, state: 'new' },
        { text: kept, state: 'new' },
      ],
      true,
    );
    const idOf = (text: string) => tasks.find((task) => task.text === text)!.id;
    const before = await pendingTexts(page);
    const net = await routeRestore(page, ['pass']);

    await pressDelete(page, itemOf(page, first), idOf(first));
    await pressDelete(page, itemOf(page, second), idOf(second));
    await expect(undoDelete(page)).toHaveCount(1);
    await expect(undoDelete(page)).toHaveAccessibleName(`Deshacer eliminación: ${second}`);

    // «Deshacer» devuelve solo la segunda, a su lugar.
    const restored = await pressUndoDelete(page, idOf(second));
    expect(restored.text).toBe(second);
    await expectPendingTexts(
      page,
      before.filter((text) => text !== first),
    );
    await expect(deletedText(page)).toHaveCount(0);
    expect(net.attempts()).toBe(1);
    expect(taskDeletedAt(app.dbPath, idOf(first))).not.toBeNull();
    expect(taskDeletedAt(app.dbPath, idOf(second))).toBeNull();

    await page.clock.resume();
    await page.reload();
    await expectPendingTexts(
      page,
      before.filter((text) => text !== first),
    );
  },
);

// ---------------------------------------------------------------------------------------------
// AC-05
// ---------------------------------------------------------------------------------------------

for (const [name, withCompleted] of [
  ['y quedan completadas', true],
  ['y no hay completadas', false],
] as const) {
  test(
    `AC-05 al eliminar la única tarea pendiente ${name}, se lee «No hay tareas pendientes.»${withCompleted ? ' y «Completadas» sigue ahí' : ''}, también al recargar`,
    { tag: ['@US-007', '@US-007-AC-05'] },
    async ({ page, app }) => {
      const pending = uniqueText('AC-05 única pendiente');
      const done = uniqueText('AC-05 completada que queda');
      const specs = withCompleted
        ? [
            { text: done, state: 'completed' as const },
            { text: pending, state: 'new' as const },
          ]
        : [{ text: pending, state: 'new' as const }];
      const [first, second] = await seedStates(page, app.dbPath, specs);
      const task = withCompleted ? second : first;
      await expect(emptyMessage(page)).toHaveCount(0);

      await pressDelete(page, itemOf(page, pending), task.id);

      await expect(emptyMessage(page)).toBeVisible();
      // Ausencias, después del ancla positiva («No hay tareas pendientes.»).
      await expect(itemOf(page, pending)).toHaveCount(0);
      if (withCompleted) {
        await expect(completedHeading(page)).toBeVisible();
        await expectCompletedTexts(page, [done]);
      } else {
        await expect(completedHeading(page)).toHaveCount(0);
      }

      await page.reload();
      await expect(emptyMessage(page)).toBeVisible();
      await expect(itemOf(page, pending)).toHaveCount(0);
      if (withCompleted) await expectCompletedTexts(page, [done]);
    },
  );
}

test(
  'AC-05 al eliminar la única tarea completada, la sección «Completadas» desaparece y las pendientes siguen, también al recargar',
  { tag: ['@US-007', '@US-007-AC-05'] },
  async ({ page, app }) => {
    const pending = uniqueText('AC-05 pendiente que queda');
    const done = uniqueText('AC-05 única completada');
    const [doneTask] = await seedStates(page, app.dbPath, [
      { text: done, state: 'completed' },
      { text: pending, state: 'new' },
    ]);
    await expect(completedHeading(page)).toBeVisible();

    await pressDelete(page, completedItemOf(page, done), doneTask.id);

    // La pendiente sigue (ancla positiva); después, la sección ya no está.
    await expectPendingTexts(page, [pending]);
    await expect(completedHeading(page)).toHaveCount(0);
    await expect(completedList(page)).toHaveCount(0);
    await expect(completedItems(page)).toHaveCount(0);
    await expect(emptyMessage(page)).toHaveCount(0);

    await page.reload();
    await expectPendingTexts(page, [pending]);
    await expect(completedHeading(page)).toHaveCount(0);
    await expect(completedList(page)).toHaveCount(0);
  },
);

// ---------------------------------------------------------------------------------------------
// AC-06
// ---------------------------------------------------------------------------------------------

for (const [failure, step] of [
  ['no hay conexión', 'abort'],
  ['el servidor responde 503', '503'],
] as const) {
  test(
    `AC-06 si el primer intento de eliminar falla (${failure}) y el siguiente funciona, se ve «Eliminando…» sin aceptar un segundo clic, y después la tarea desaparece, sin ningún aviso de error`,
    { tag: ['@US-007', '@US-007-AC-06'] },
    async ({ page, app }) => {
      const text = uniqueText('AC-06 reintento');
      const other = uniqueText('AC-06 otra');
      const [task] = await seedStates(
        page,
        app.dbPath,
        [
          { text, state: 'new' },
          { text: other, state: 'new' },
        ],
        true,
      );
      const item = itemOf(page, text);
      const net = await routeDelete(page, [step, 'pass']);

      await clearTimers(page);
      await confirmDelete(page, item);

      // Mientras tanto: el diálogo abierto con «Eliminando…», sin poder pulsarlo, y el reintento a 1 s.
      await expect(deleteBusy(page)).toBeVisible();
      await expect(deleteBusy(page)).toHaveAttribute('aria-disabled', 'true');
      await expectRetryDelays(page, [1000]);
      expect(net.attempts()).toBe(1);

      // Un segundo clic no hace nada: no sale otra petición.
      await deleteBusy(page)
        .click({ force: true, timeout: 2_000 })
        .catch(() => undefined);
      await net.settle();
      expect(net.attempts()).toBe(1);
      await expect(deleteBusy(page)).toBeVisible();
      // Ausencia, después del ancla positiva («Eliminando…»).
      await expect(deleteFailure(item)).toHaveCount(0);

      // El reintento llega a 1 s, no antes.
      await page.clock.runFor(999);
      await net.settle();
      expect(net.attempts()).toBe(1);
      await expect(deleteBusy(page)).toBeVisible();

      const response = waitForDelete(page, task.id);
      await page.clock.runFor(1);
      const deleted = (await (await response).json()) as Task;
      expect(String(deleted.deletedAt)).toMatch(ISO_UTC_MS);
      expect(net.attempts()).toBe(2);

      await expectPendingTexts(page, [other]);
      await expect(deleteDialog(page)).toHaveCount(0);
      await expect(page.getByRole('alert')).toHaveCount(0);
      await expect(deletedText(page)).toBeVisible();
      expect(taskDeletedAt(app.dbPath, task.id)).toBe(deleted.deletedAt);
    },
  );
}

test(
  'AC-06 si el servidor eliminó la tarea pero la respuesta no llegó, el reintento la deja eliminada y sin aviso de error, con la misma hora de eliminación',
  { tag: ['@US-007', '@US-007-AC-06'] },
  async ({ page, app }) => {
    const text = uniqueText('AC-06 respuesta perdida');
    const other = uniqueText('AC-06 otra tras la pérdida');
    const [task] = await seedStates(
      page,
      app.dbPath,
      [
        { text, state: 'new' },
        { text: other, state: 'new' },
      ],
      true,
    );
    const item = itemOf(page, text);
    const net = await routeDelete(page, ['lost', 'pass']);

    await clearTimers(page);
    await confirmDelete(page, item);
    await expect(deleteBusy(page)).toBeVisible();
    await expectRetryDelays(page, [1000]);
    // El primer intento llegó al servidor y la eliminó; la pantalla no recibió la respuesta.
    const savedAt = taskDeletedAt(app.dbPath, task.id);
    expect(savedAt).not.toBeNull();
    await expect(item).toHaveCount(1);

    const response = waitForDelete(page, task.id);
    await page.clock.runFor(1000);
    const deleted = (await (await response).json()) as Task;
    expect(deleted.deletedAt).toBe(savedAt);
    expect(net.attempts()).toBe(2);

    await expectPendingTexts(page, [other]);
    await expect(deleteDialog(page)).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(taskDeletedAt(app.dbPath, task.id)).toBe(savedAt);
  },
);

// ---------------------------------------------------------------------------------------------
// AC-07
// ---------------------------------------------------------------------------------------------

for (const [failure, steps] of [
  ['sin conexión en los tres', ['abort', 'abort', 'abort']],
  ['503 en los tres', ['503', '503', '503']],
  ['503, sin conexión y 503', ['503', 'abort', '503']],
] as const) {
  test(
    `AC-07 si los tres intentos de eliminar fallan (${failure}), a 1 s y a 2 s, se lee «No se pudo eliminar la tarea. Intentar de nuevo.» junto a la tarea, que sigue en la lista; al intentarlo otra vez el aviso desaparece y la tarea también`,
    { tag: ['@US-007', '@US-007-AC-07'] },
    async ({ page, app }) => {
      const text = uniqueText('AC-07 tres fallos');
      const other = uniqueText('AC-07 otra');
      const [task] = await seedStates(
        page,
        app.dbPath,
        [
          { text, state: 'new' },
          { text: other, state: 'new' },
        ],
        true,
      );
      const before = await pendingTexts(page);
      const item = itemOf(page, text);
      const net = await routeDelete(page, [...steps]);

      await clearTimers(page);
      await confirmDelete(page, item);
      await expect(deleteBusy(page)).toBeVisible();
      await expectRetryDelays(page, [1000]);
      expect(net.attempts()).toBe(1);

      // Segundo intento a 1 s; tercero 2 s después.
      await page.clock.runFor(1000);
      await expect.poll(() => net.attempts()).toBe(2);
      await expectRetryDelays(page, [1000, 2000]);
      await expect(deleteBusy(page)).toBeVisible();
      await expect(deleteFailure(item)).toHaveCount(0);
      await page.clock.runFor(1999);
      await net.settle();
      expect(net.attempts()).toBe(2);
      await expect(deleteFailure(item)).toHaveCount(0);
      await page.clock.runFor(1);

      // El aviso, dentro del elemento de la tarea; el diálogo se cierra y la tarea sigue en su lugar.
      await expect(deleteFailure(item)).toHaveText(DELETE_FAILURE);
      expect(net.attempts()).toBe(3);
      await expect(deleteDialog(page)).toHaveCount(0);
      await expect(deleteButton(item)).toBeFocused();
      await expectPendingTexts(page, before);
      await expect(deletedText(page)).toHaveCount(0);
      expect(taskDeletedAt(app.dbPath, task.id)).toBeNull();

      // No hay un cuarto intento por su cuenta.
      await page.clock.runFor(10_000);
      await net.settle();
      expect(net.attempts()).toBe(3);
      expect(await retryDelays(page)).toEqual([1000, 2000]);
      await expect(deleteFailure(item)).toHaveText(DELETE_FAILURE);

      // Con el servidor disponible: al intentarlo otra vez el aviso desaparece (aunque la respuesta
      // aún no llegue) y la tarea también.
      net.setFallback('hold');
      await confirmDelete(page, item);
      await expect(deleteBusy(page)).toBeVisible();
      // Ausencia, después del ancla positiva («Eliminando…»).
      await expect(deleteFailure(item)).toHaveCount(0);
      const response = waitForDelete(page, task.id);
      net.release();
      const deleted = (await (await response).json()) as Task;
      expect(String(deleted.deletedAt)).toMatch(ISO_UTC_MS);

      await expectPendingTexts(page, [other]);
      await expect(page.getByRole('alert')).toHaveCount(0);
      await expect(deleteDialog(page)).toHaveCount(0);
      await expect(deletedText(page)).toBeVisible();
      expect(net.attempts()).toBe(4);
      expect(taskDeletedAt(app.dbPath, task.id)).toBe(deleted.deletedAt);
    },
  );
}

for (const [failure, step] of [
  ['una respuesta que no es de red ni 5xx (404)', '404'],
  ['un 200 cuyo cuerpo no es una tarea', 'noTask'],
] as const) {
  test(
    `AC-07 con ${failure} se lee el aviso sin reintentar, con la tarea en la lista`,
    { tag: ['@US-007', '@US-007-AC-07'] },
    async ({ page, app }) => {
      const text = uniqueText('AC-07 sin reintento');
      const other = uniqueText('AC-07 otra sin reintento');
      const [task] = await seedStates(
        page,
        app.dbPath,
        [
          { text, state: 'new' },
          { text: other, state: 'new' },
        ],
        true,
      );
      const before = await pendingTexts(page);
      const item = itemOf(page, text);
      const net = await routeDelete(page, [step]);

      await clearTimers(page);
      await confirmDelete(page, item);

      await expect(deleteFailure(item)).toHaveText(DELETE_FAILURE);
      await expect(deleteDialog(page)).toHaveCount(0);
      await expectPendingTexts(page, before);
      await expect(deletedText(page)).toHaveCount(0);
      // Sin reintentos: ni espera programada ni otra petición, aunque pase el tiempo.
      await page.clock.runFor(10_000);
      await net.settle();
      expect(net.attempts()).toBe(1);
      expect(await retryDelays(page)).toEqual([]);
      expect(taskDeletedAt(app.dbPath, task.id)).toBeNull();
    },
  );
}

// ---------------------------------------------------------------------------------------------
// AC-08
// ---------------------------------------------------------------------------------------------

for (const [failure, steps] of [
  ['sin conexión en los tres', ['abort', 'abort', 'abort']],
  ['503 en los tres', ['503', '503', '503']],
  ['503, sin conexión y 503', ['503', 'abort', '503']],
] as const) {
  test(
    `AC-08 si los tres intentos de deshacer fallan (${failure}), aunque el aviso lleve 6 s, se lee «Deshaciendo…» sin que el aviso venza y después «No se pudo deshacer. Intentar de nuevo.» con la tarea eliminada; al pulsar otra vez la tarea vuelve`,
    { tag: ['@US-007', '@US-007-AC-08'] },
    async ({ page, app }) => {
      const text = uniqueText('AC-08 tres fallos');
      const other = uniqueText('AC-08 otra');
      const [task] = await seedStates(
        page,
        app.dbPath,
        [
          { text, state: 'new' },
          { text: other, state: 'new' },
        ],
        true,
      );
      const before = await pendingTexts(page);
      const net = await routeRestore(page, [...steps]);

      await clearTimers(page);
      await pressDelete(page, itemOf(page, text), task.id);
      await expectTimer(page, NOTICE_MS);
      await page.clock.runFor(6000);
      await expect(deletedText(page)).toBeVisible();

      // Pulsa «Deshacer» con 2 s por vencer: mientras se intenta, el aviso no vence.
      await clearTimers(page);
      await undoDelete(page).click();
      await expect(undoDelete(page)).toHaveText('Deshaciendo…');
      await expect(undoDelete(page)).toHaveAttribute('aria-disabled', 'true');
      await expectRetryDelays(page, [1000]);
      expect(net.attempts()).toBe(1);

      await page.clock.runFor(1000);
      await expect.poll(() => net.attempts()).toBe(2);
      await expectRetryDelays(page, [1000, 2000]);
      await expect(undoDelete(page)).toHaveText('Deshaciendo…');
      await expect(undoDeleteFailure(page)).toHaveCount(0);
      await page.clock.runFor(1999);
      await net.settle();
      expect(net.attempts()).toBe(2);
      // Han pasado 8,999 s desde que apareció el aviso y sigue ahí, intentando.
      await expect(undoDelete(page)).toHaveText('Deshaciendo…');
      await expect(deletedText(page)).toBeVisible();
      await page.clock.runFor(1);

      // El aviso de fallo, en el aviso; la tarea sigue eliminada y «Deshacer» vuelve a estar disponible.
      await expect(undoDeleteFailure(page)).toHaveText(UNDO_DELETE_FAILURE);
      expect(net.attempts()).toBe(3);
      await expect(undoDelete(page)).toHaveText('Deshacer');
      await expect(undoDelete(page)).not.toHaveAttribute('aria-disabled', 'true');
      await expectPendingTexts(page, [other]);
      expect(taskDeletedAt(app.dbPath, task.id)).not.toBeNull();

      // No hay un cuarto intento por su cuenta.
      await page.clock.runFor(3000);
      await net.settle();
      expect(net.attempts()).toBe(3);
      await expect(undoDeleteFailure(page)).toHaveText(UNDO_DELETE_FAILURE);

      // Con el servidor disponible: al pulsar otra vez el aviso de fallo se va y la tarea vuelve.
      net.setFallback('hold');
      await undoDelete(page).click();
      await expect(undoDelete(page)).toHaveText('Deshaciendo…');
      // Ausencia, después del ancla positiva («Deshaciendo…»).
      await expect(undoDeleteFailure(page)).toHaveCount(0);
      const response = waitForRestore(page, task.id);
      net.release();
      expect(((await (await response).json()) as Task).deletedAt).toBeNull();

      await expectPendingTexts(page, before);
      await expect(page.getByRole('alert')).toHaveCount(0);
      await expect(deletedText(page)).toHaveCount(0);
      expect(net.attempts()).toBe(4);
      expect(taskDeletedAt(app.dbPath, task.id)).toBeNull();
    },
  );
}

test(
  'AC-08 tras un fallo al deshacer, el aviso con «Deshacer» dura otros 8 s (D-09) y después desaparece con la tarea eliminada, también al recargar',
  { tag: ['@US-007', '@US-007-AC-08'] },
  async ({ page, app }) => {
    const text = uniqueText('AC-08 otros 8 s');
    const other = uniqueText('AC-08 otra tras el fallo');
    const [task] = await seedStates(
      page,
      app.dbPath,
      [
        { text, state: 'new' },
        { text: other, state: 'new' },
      ],
      true,
    );
    const net = await routeRestore(page, ['abort', 'abort', 'abort']);
    await pressDelete(page, itemOf(page, text), task.id);

    await clearTimers(page);
    await undoDelete(page).click();
    await expect(undoDelete(page)).toHaveText('Deshaciendo…');
    await page.clock.runFor(1000);
    await expect.poll(() => net.attempts()).toBe(2);
    await expectRetryDelays(page, [1000, 2000]);
    await page.clock.runFor(2000);
    await expect(undoDeleteFailure(page)).toHaveText(UNDO_DELETE_FAILURE);
    expect(net.attempts()).toBe(3);

    // El aviso cuenta otros 8 s desde el fallo.
    await expectTimer(page, NOTICE_MS);
    await page.clock.runFor(NOTICE_MS - 1);
    await expect(undoDeleteFailure(page)).toHaveText(UNDO_DELETE_FAILURE);
    await expect(undoDelete(page)).toHaveText('Deshacer');
    await page.clock.runFor(1);
    await expect(undoDelete(page)).toHaveCount(0);
    await expect(undoDeleteFailure(page)).toHaveCount(0);
    await expect(deletedText(page)).toHaveCount(0);

    // La tarea sigue eliminada (ancla positiva: la otra sigue en la lista).
    await expectPendingTexts(page, [other]);
    expect(taskDeletedAt(app.dbPath, task.id)).not.toBeNull();
    await page.clock.resume();
    await page.reload();
    await expectPendingTexts(page, [other]);
  },
);

// ---------------------------------------------------------------------------------------------
// AC-09
// ---------------------------------------------------------------------------------------------

test(
  'AC-09 si la sesión venció, al confirmar la eliminación se vuelve a la pantalla de entrar, sin reintentos, y al entrar de nuevo la tarea sigue en la lista',
  { tag: ['@US-007', '@US-007-AC-09'] },
  async ({ page, app }) => {
    const text = uniqueText('AC-09 sesión vencida');
    const [task] = await seedStates(page, app.dbPath, [{ text, state: 'new' }], true);
    const item = itemOf(page, text);
    const net = await routeDelete(page, []);

    // La sesión vence en la base de la prueba; la pantalla todavía no lo sabe.
    expireSessions(app.dbPath);
    await clearTimers(page);
    await confirmDelete(page, item);

    await expect(loginHeading(page)).toBeVisible();
    // Ausencias, después del ancla positiva (la pantalla de entrar).
    await expect(taskItems(page)).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.getByText(text)).toHaveCount(0);
    await expect(deletedText(page)).toHaveCount(0);

    // Sin reintentos: un solo intento y ninguna espera programada, aunque pase el tiempo.
    await page.clock.runFor(10_000);
    await net.settle();
    expect(net.attempts()).toBe(1);
    expect(await retryDelays(page)).toEqual([]);
    await expect(loginHeading(page)).toBeVisible();

    // Al entrar de nuevo, la tarea sigue en la lista.
    await page.clock.resume();
    await signIn(page, USERNAME, PASSWORD);
    await expectPendingTexts(page, [text]);
    expect(taskDeletedAt(app.dbPath, task.id)).toBeNull();
    expect((await apiTaskList(page.request)).map((candidate) => candidate.id)).toEqual([task.id]);
  },
);

// ---------------------------------------------------------------------------------------------
// AC-13
// ---------------------------------------------------------------------------------------------

test(
  'AC-13 si la sesión venció después de eliminar, al pulsar «Deshacer» se vuelve a la pantalla de entrar, sin reintentos, y al entrar de nuevo la tarea sigue eliminada',
  { tag: ['@US-007', '@US-007-AC-13'] },
  async ({ page, app }) => {
    const text = uniqueText('AC-13 sesión vencida al deshacer');
    const other = uniqueText('AC-13 otra');
    const [task] = await seedStates(
      page,
      app.dbPath,
      [
        { text, state: 'new' },
        { text: other, state: 'new' },
      ],
      true,
    );
    const net = await routeRestore(page, []);
    await pressDelete(page, itemOf(page, text), task.id);
    await expect(deletedText(page)).toBeVisible();
    await expect(undoDelete(page)).toBeVisible();
    expect(taskDeletedAt(app.dbPath, task.id)).not.toBeNull();

    // La sesión vence en la base de la prueba; la pantalla todavía no lo sabe.
    expireSessions(app.dbPath);
    await clearTimers(page);
    await undoDelete(page).click();

    await expect(loginHeading(page)).toBeVisible();
    // Ausencias, después del ancla positiva (la pantalla de entrar).
    await expect(taskItems(page)).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.getByText(other)).toHaveCount(0);
    await expect(deletedText(page)).toHaveCount(0);
    await expect(undoDelete(page)).toHaveCount(0);

    // Sin reintentos: un solo intento y ninguna espera programada, aunque pase el tiempo.
    await page.clock.runFor(10_000);
    await net.settle();
    expect(net.attempts()).toBe(1);
    expect(await retryDelays(page)).toEqual([]);
    await expect(loginHeading(page)).toBeVisible();

    // Al entrar de nuevo, la tarea sigue eliminada (ancla positiva: la otra sigue en la lista).
    await page.clock.resume();
    await signIn(page, USERNAME, PASSWORD);
    await expectPendingTexts(page, [other]);
    await expect(itemOf(page, text)).toHaveCount(0);
    await expect(deletedText(page)).toHaveCount(0);
    expect(taskDeletedAt(app.dbPath, task.id)).not.toBeNull();
    expect((await apiTaskList(page.request)).map((candidate) => candidate.id)).not.toContain(
      task.id,
    );
  },
);

// ---------------------------------------------------------------------------------------------
// AC-10
// ---------------------------------------------------------------------------------------------

test(
  'AC-10 con una tarea en edición con el texto cambiado, «Eliminar» sigue ahí después de «Guardar» y «Cancelar»; al eliminarla se va con lo escrito y «Deshacer» la devuelve con su texto guardado, sin el campo',
  { tag: ['@US-007', '@US-007-AC-10'] },
  async ({ page, app }) => {
    const first = uniqueText('AC-10 primera');
    const second = uniqueText('AC-10 segunda');
    const typed = uniqueText('AC-10 texto sin guardar');
    const tasks = await seedStates(
      page,
      app.dbPath,
      [
        { text: first, state: 'new' },
        { text: second, state: 'new' },
      ],
      true,
    );
    const before = await pendingTexts(page);
    const target = before[0];
    const kept = before[1];
    const task = tasks.find((candidate) => candidate.text === target)!;
    const patches = trackPatches(page);

    // En edición, con el texto cambiado: «Eliminar» está, después de «Guardar» y «Cancelar».
    const editing = itemAt(page, 0);
    await openEdit(editing);
    await editField(editing).fill(typed);
    await expect(deleteButton(editing)).toBeVisible();
    const names = await buttonNames(editing);
    const eliminar = names.findIndex((name) => name.startsWith('Eliminar'));
    expect(names.indexOf('Guardar')).toBeGreaterThanOrEqual(0);
    expect(names.indexOf('Cancelar')).toBeGreaterThanOrEqual(0);
    expect(eliminar).toBeGreaterThan(names.indexOf('Guardar'));
    expect(eliminar).toBeGreaterThan(names.indexOf('Cancelar'));

    // Se elimina: la tarea y el campo se van con lo escrito.
    const response = waitForDelete(page, task.id);
    await confirmDelete(page, editing);
    expect(String(((await (await response).json()) as Task).deletedAt)).toMatch(ISO_UTC_MS);
    await expectPendingTexts(page, [kept]);
    await expect(editField(taskItems(page))).toHaveCount(0);
    await expect(deletedText(page)).toBeVisible();

    // «Deshacer»: vuelve con su texto guardado, en su lugar y sin el campo.
    const restored = await pressUndoDelete(page, task.id);
    expect(restored.text).toBe(target);
    await expectPendingTexts(page, before);
    const back = itemOf(page, target);
    await expect(editButton(back)).toBeVisible();
    // Ausencias, después del ancla positiva («Editar» de la tarea recuperada).
    await expect(editField(taskItems(page))).toHaveCount(0);
    await expect(page.getByText(typed)).toHaveCount(0);
    expect(patches()).toBe(0);

    await page.clock.resume();
    await page.reload();
    await expectPendingTexts(page, before);
    await expect(page.getByText(typed)).toHaveCount(0);
  },
);

// ---------------------------------------------------------------------------------------------
// AC-11
// ---------------------------------------------------------------------------------------------

test(
  'AC-11 si la tarea ya se eliminó desde otra pestaña, al eliminarla en la pestaña donde aún se ve desaparece sin aviso de error y conserva su primera hora de eliminación',
  { tag: ['@US-007', '@US-007-AC-11'] },
  async ({ page, app }) => {
    const text = uniqueText('AC-11 ya eliminada');
    const other = uniqueText('AC-11 otra');
    const [task] = await seedStates(page, app.dbPath, [
      { text, state: 'new' },
      { text: other, state: 'new' },
    ]);
    const item = itemOf(page, text);
    await expect(item).toBeVisible();

    // Otra pestaña la elimina; esta pantalla todavía la ve.
    const first = await page.request.post(deletePath(task.id));
    expect(first.status()).toBe(200);
    const firstDeletedAt = ((await first.json()) as Task).deletedAt;
    expect(String(firstDeletedAt)).toMatch(ISO_UTC_MS);
    await expect(item).toBeVisible();

    const second = await pressDelete(page, item, task.id);
    expect(second.deletedAt).toBe(firstDeletedAt);

    await expectPendingTexts(page, [other]);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(deleteDialog(page)).toHaveCount(0);
    expect(taskDeletedAt(app.dbPath, task.id)).toBe(firstDeletedAt);
  },
);

test(
  'AC-11 eliminar por la API una tarea que ya estaba eliminada responde 200 con la tarea como está, sin cambiar su hora de eliminación ni ningún otro campo',
  { tag: ['@US-007', '@US-007-AC-11'] },
  async ({ app }) => {
    await createAccount();
    const api = await apiLogin();
    try {
      const task = await apiCreateTask(api, uniqueText('AC-11 api doble'));
      const first = await api.post(deletePath(task.id));
      expect(first.status()).toBe(200);
      const deleted = (await first.json()) as Task;
      expect(String(deleted.deletedAt)).toMatch(ISO_UTC_MS);
      const row = taskRow(app.dbPath, task.id);

      for (const attempt of [1, 2]) {
        const again = await api.post(deletePath(task.id));
        expect(again.status(), `intento ${attempt}`).toBe(200);
        expect(await again.json(), `intento ${attempt}`).toEqual(deleted);
        expect(taskRow(app.dbPath, task.id), `intento ${attempt}`).toEqual(row);
      }
      expect(await apiTaskList(api)).toEqual([]);
    } finally {
      await api.dispose();
    }
  },
);

// ---------------------------------------------------------------------------------------------
// AC-12
// ---------------------------------------------------------------------------------------------

for (const { name, size } of VIEWPORTS) {
  test(
    `AC-12 en ${name} la lista con «Eliminar» en cada tarea, también con una palabra de 500 letras, con el diálogo cerrado y abierto, se ve completa sin desplazamiento horizontal y sin incumplimientos WCAG 2.2 AA`,
    { tag: ['@US-007', '@US-007-AC-12'] },
    async ({ page, app }) => {
      await page.setViewportSize(size);
      const longWord = 'M'.repeat(500);
      const started = uniqueText('AC-12 iniciada');
      const plain = uniqueText('AC-12 sin iniciar');
      const done = uniqueText('AC-12 completada');
      await seedStates(page, app.dbPath, [
        { text: done, state: 'completed' },
        { text: longWord, state: 'new' },
        { text: started, state: 'started' },
        { text: plain, state: 'new' },
      ]);

      // Diálogo cerrado: los botones «Eliminar» a la vista, dentro de la pantalla.
      for (const item of [
        itemOf(page, longWord),
        itemOf(page, started),
        itemOf(page, plain),
        completedItemOf(page, done),
      ]) {
        await expect(deleteButton(item)).toBeVisible();
      }
      await expectInsideViewport(page, [
        page.locator('li time'),
        page.locator('li').getByRole('button'),
      ]);
      await expectNoHorizontalScroll(page);
      await expectNoWcagViolations(page);

      // Diálogo abierto (sobre la tarea de la palabra larga): completo y accesible.
      await openDeleteDialog(page, itemOf(page, longWord));
      await expect(deleteCancel(page)).toBeFocused();
      await expectInsideViewport(page, [deleteDialog(page), deleteDialog(page).getByRole('button')]);
      await expectNoHorizontalScroll(page);
      await expectNoWcagViolations(page);

      // Cerrado otra vez: la lista sigue completa y accesible.
      await deleteCancel(page).click();
      await expect(deleteButton(itemOf(page, longWord))).toBeFocused();
      await expect(deleteDialog(page)).toHaveCount(0);
      await expectNoHorizontalScroll(page);
      await expectNoWcagViolations(page);
    },
  );

  test(
    `AC-12 en ${name} el aviso «Tarea eliminada.» con «Deshacer» se ve completo, no tapa el último elemento de la lista ni el campo para agregar, no desborda en horizontal y no tiene incumplimientos WCAG 2.2 AA`,
    { tag: ['@US-007', '@US-007-AC-12'] },
    async ({ page, app }) => {
      await page.setViewportSize(size);
      const longWord = 'M'.repeat(500);
      const plain = uniqueText('AC-12 aviso sin iniciar');
      const doneOne = uniqueText('AC-12 aviso completada uno');
      const doneTwo = uniqueText('AC-12 aviso completada dos');
      const tasks = await seedStates(
        page,
        app.dbPath,
        [
          { text: doneOne, state: 'completed' },
          { text: doneTwo, state: 'completed' },
          { text: longWord, state: 'new' },
          { text: plain, state: 'new' },
        ],
        true,
      );
      const plainTask = tasks.find((task) => task.text === plain)!;
      await pressDelete(page, itemOf(page, plain), plainTask.id);

      // El aviso entero a la vista, dentro de la pantalla, con su límite de ancho y sus márgenes.
      await expect(deletedText(page)).toBeVisible();
      await expect(undoDelete(page)).toBeVisible();
      await expectInsideViewport(page, [deletedNotice(page), undoDelete(page)]);
      const notice = await deletedNotice(page).boundingBox();
      expect(notice, 'el aviso tiene caja').not.toBeNull();
      if (size.width <= 400) {
        expect(notice!.x).toBeGreaterThanOrEqual(15.5);
        expect(notice!.x + notice!.width).toBeLessThanOrEqual(size.width - 15.5);
      } else {
        expect(notice!.width).toBeLessThanOrEqual(641);
      }

      // No tapa el último elemento de la lista (con la página desplazada hasta abajo) ni el campo.
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await expectNoOverlap(completedItems(page).last(), deletedNotice(page));
      await page.evaluate(() => window.scrollTo(0, 0));
      await expectNoOverlap(taskField(page), deletedNotice(page));
      await expectNoHorizontalScroll(page);

      // El análisis de axe usa temporizadores: el reloj vuelve a correr (el aviso dura 8 s).
      await page.clock.resume();
      await expectNoWcagViolations(page);
    },
  );

  test(
    `AC-12 en ${name} se elimina, se deja vencer el aviso, se elimina otra y se recupera solo con el teclado: se anuncia «Tarea eliminada.» y el foco sigue a «Deshacer», a la tarea siguiente, a la anterior, al campo para agregar y al «Eliminar» de la recuperada`,
    { tag: ['@US-007', '@US-007-AC-12'] },
    async ({ page, app }) => {
      await page.setViewportSize(size);
      const tasks = await seedStates(
        page,
        app.dbPath,
        [
          { text: uniqueText('AC-12 teclado c'), state: 'new' },
          { text: uniqueText('AC-12 teclado b'), state: 'new' },
          { text: uniqueText('AC-12 teclado a'), state: 'new' },
        ],
        true,
      );
      const idOf = (text: string) => tasks.find((task) => task.text === text)!.id;
      const [top, middle, bottom] = await pendingTexts(page);
      await watchAnnouncement(page, DELETED_TEXT);

      // 1. Elimina la del medio: el foco pasa a «Deshacer» y se anuncia «Tarea eliminada.» (D-04).
      await deleteWithKeyboard(page, itemOf(page, middle), idOf(middle));
      await expect(undoDelete(page)).toBeFocused();
      await expect(deletedText(page)).toBeVisible();
      await expect
        .poll(async () => (await announcementRoles(page, DELETED_TEXT)).length)
        .toBeGreaterThan(0);
      expect((await announcementRoles(page, DELETED_TEXT)).every((role) => role === '')).toBe(true);
      await expect(page.getByRole('status')).toHaveCount(1);
      await expect(page.getByRole('status')).toHaveText('Conectado con el servidor');
      // Deja vencer el aviso: el foco pasa al «Eliminar» de la tarea siguiente (D-10).
      await expireNotice(page);
      await expectPendingTexts(page, [top, bottom]);
      await expect(page.locator(`#task-${idOf(bottom)}-delete`)).toBeFocused();
      await expect(deleteButton(itemOf(page, bottom))).toBeFocused();

      // 2. Elimina la última y la recupera con el teclado: el foco queda en su «Eliminar».
      await deleteWithKeyboard(page, itemOf(page, bottom), idOf(bottom));
      await expect(undoDelete(page)).toBeFocused();
      await expectPendingTexts(page, [top]);
      const restore = waitForRestore(page, idOf(bottom));
      await page.keyboard.press('Enter');
      expect(((await (await restore).json()) as Task).deletedAt).toBeNull();
      await expectPendingTexts(page, [top, bottom]);
      await expect(deleteButton(itemOf(page, bottom))).toBeFocused();
      await expect(deletedText(page)).toHaveCount(0);

      // 3. Elimina otra vez la última de su sección y deja vencer el aviso: el foco pasa al «Eliminar» de la anterior.
      await deleteWithKeyboard(page, itemOf(page, bottom), idOf(bottom));
      await expect(undoDelete(page)).toBeFocused();
      await expireNotice(page);
      await expectPendingTexts(page, [top]);
      await expect(page.locator(`#task-${idOf(top)}-delete`)).toBeFocused();
      await expect(deleteButton(itemOf(page, top))).toBeFocused();

      // 4. Elimina la que queda y deja vencer el aviso: con la lista vacía, el foco pasa al campo.
      await deleteWithKeyboard(page, itemOf(page, top), idOf(top));
      await expect(undoDelete(page)).toBeFocused();
      await expireNotice(page);
      await expect(emptyMessage(page)).toBeVisible();
      await expect(page.locator('#new-task')).toBeFocused();
      await expect(taskField(page)).toBeFocused();
    },
  );
}

// Caracterización de BUG-012 (D-04): lo que la app ya hace cuando deshacer A falla con el aviso ya en B.
test(
  'AC-08 (BUG-012, D-04) si deshacer A falla en los tres intentos cuando el aviso ya es de B, A sigue eliminada sin ningún mensaje y el aviso sigue siendo el de B; al recargar A y B siguen eliminadas',
  { tag: ['@US-007', '@US-007-AC-08'] },
  async ({ page, app }) => {
    const scene = await undoInProgressThenDeleteOther(page, app.dbPath, ['abort', 'abort', 'abort']);
    const { a, b, kept, net } = scene;

    // Segundo intento a 1 s; tercero 2 s después.
    await page.clock.runFor(1000);
    await expect.poll(() => net.attempts()).toBe(2);
    await expectRetryDelays(page, [2000]);
    await page.clock.runFor(2000);
    await expect.poll(() => net.attempts()).toBe(3);
    await net.settle();

    // A sigue eliminada y el aviso sigue siendo el de B, sin ningún mensaje de fallo.
    await expectNoticeStillB(page, scene);
    await expectPendingTexts(page, [kept]);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(undoDeleteFailure(page)).toHaveCount(0);
    await expect(page.getByText(UNDO_DELETE_FAILURE)).toHaveCount(0);
    expect(net.attempts()).toBe(3);
    expect(taskDeletedAt(app.dbPath, a.id)).not.toBeNull();
    expect(taskDeletedAt(app.dbPath, b.id)).not.toBeNull();

    await page.clock.resume();
    await page.reload();
    await expectPendingTexts(page, [kept]);
    await expect(itemOf(page, a.text)).toHaveCount(0);
    await expect(itemOf(page, b.text)).toHaveCount(0);
  },
);
