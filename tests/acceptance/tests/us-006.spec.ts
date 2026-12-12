import { type Locator, type Page } from '@playwright/test';
import { test, expect, BASE_URL } from '../fixtures/app';
import { expectNoHorizontalScroll, expectNoWcagViolations, tabTo } from '../support/screen';
import {
  PASSWORD,
  SESSION_PATH,
  USERNAME,
  apiLogin,
  closeSessionInOtherTab,
  createAccount,
  loginHeading,
  logoutButton,
  newApiContext,
  signIn,
  sessionText,
} from '../support/session';
import {
  EMPTY_ERROR,
  LENGTH_ERROR,
  apiCreateTask,
  apiTaskList,
  createdTime,
  expectItemText,
  expectTaskTexts,
  taskItems,
  uniqueText,
  visibleLines,
  type Task,
} from '../support/tasks';
import {
  SAVE_FAILURE,
  apiUpdateTask,
  cancelButton,
  dateOf,
  editButton,
  editField,
  enterWithTasks,
  interceptPatch,
  itemAt,
  openEdit,
  pressSave,
  saveButton,
  savedAnnouncementRoles,
  taskPath,
  trackPatches,
  waitForPatch,
  watchSavedAnnouncement,
} from '../support/edit';

// Pruebas de aceptación de US-006 («Editar el texto de una tarea»). Hablan con la app solo a través
// del contrato de interfaz de specs/US-006/plan.md: `PATCH /api/tasks/{id}` y, dentro de cada
// `listitem` de la lista «Tareas», el botón «Editar», el campo «Texto de la tarea» y los botones
// «Guardar» y «Cancelar». La cuenta, el inicio de sesión y las tareas (US-001, US-002, US-004 y
// US-005) son solo el punto de partida de cada prueba.
//
// Cada prueba arranca su propio servidor con una base vacía (fixtures/app.ts), crea su cuenta y
// sus tareas con un texto único: nunca compara totales. Una tarea en edición tiene su texto en el
// campo y no como contenido, así que se la encuentra por su posición en la lista (`itemAt`): la más
// reciente arriba, es decir, al revés del orden en que se crearon.

/** Comprueba que la tarea se ve (sin campo ni botones de la edición) con ese texto y el botón «Editar». */
async function expectViewing(item: Locator, text: string): Promise<void> {
  await expectItemText(item, text);
  await expect(editButton(item)).toBeVisible();
  // Ausencias, después del ancla positiva (el texto y «Editar» ya están).
  await expect(editField(item)).toHaveCount(0);
  await expect(saveButton(item)).toHaveCount(0);
  await expect(cancelButton(item)).toHaveCount(0);
}

/** La lista tal como la entrega el servidor: id, texto y fecha. */
async function serverList(page: Page): Promise<Task[]> {
  return apiTaskList(page.request);
}

// ---------------------------------------------------------------------------------------------
// AC-01
// ---------------------------------------------------------------------------------------------

test(
  'AC-01 cada tarea tiene un botón «Editar»; al pulsarlo el texto pasa a un campo con el texto actual y aparecen «Guardar» y «Cancelar»',
  { tag: ['@US-006', '@US-006-AC-01'] },
  async ({ page }) => {
    const multi = `${uniqueText('AC-01 con dos líneas')}\nsegunda línea`;
    const single = uniqueText('AC-01 de una línea');
    // En la lista: single arriba, multi debajo.
    await enterWithTasks(page, [multi, single]);

    await expectViewing(itemAt(page, 0), single);
    await expectViewing(itemAt(page, 1), multi);
    await expect(editButton(taskItems(page))).toHaveCount(2);

    const item = itemAt(page, 1);
    await openEdit(item);
    await expect(editField(item)).toHaveValue(multi);
    await expect(saveButton(item)).toBeVisible();
    await expect(cancelButton(item)).toBeVisible();
    // La fecha de creación sigue visible y la otra tarea sigue en su vista.
    await expect(createdTime(item)).toHaveCount(1);
    await expectViewing(itemAt(page, 0), single);
    await expect(editField(taskItems(page))).toHaveCount(1);
  },
);

test(
  'AC-01 al cambiar el texto y pulsar «Guardar» se ve esa tarea con el texto nuevo, en el mismo lugar y con la misma fecha, las demás sin cambios, y el texto nuevo sigue al recargar y desde otro navegador',
  { tag: ['@US-006', '@US-006-AC-01'] },
  async ({ page, browser }) => {
    const first = uniqueText('AC-01 primera');
    const second = uniqueText('AC-01 segunda');
    const third = uniqueText('AC-01 tercera');
    const corrected = uniqueText('AC-01 segunda corregida');
    // En la lista: tercera, segunda, primera.
    const created = await enterWithTasks(page, [first, second, third]);
    const target = created[1];
    await expectTaskTexts(page, [third, second, first]);

    const item = itemAt(page, 1);
    const dateBefore = await dateOf(item);
    const othersBefore = [await dateOf(itemAt(page, 0)), await dateOf(itemAt(page, 2))];
    await openEdit(item);
    await editField(item).fill(corrected);
    const response = await pressSave(page, item);
    expect(response.status()).toBe(200);
    // Lo guardado: el mismo id, la misma fecha de creación y el mismo inicio (sin iniciar: null)
    // de la tarea; solo cambia el texto.
    expect(target.startedAt).toBeNull();
    // Neutral ante US-009 (que agrega `completedAt`): se comparan solo los campos de US-006 y US-008.
    const { id, text, createdAt, startedAt } = (await response.json()) as Task;
    expect({ id, text, createdAt, startedAt }).toEqual({
      id: target.id,
      text: corrected,
      createdAt: target.createdAt,
      startedAt: target.startedAt,
    });

    await expectViewing(item, corrected);
    await expectTaskTexts(page, [third, corrected, first]);
    expect(await dateOf(item)).toEqual(dateBefore);
    expect(await dateOf(itemAt(page, 0))).toEqual(othersBefore[0]);
    expect(await dateOf(itemAt(page, 2))).toEqual(othersBefore[1]);
    await expect(createdTime(item)).toHaveAttribute('datetime', target.createdAt);

    // En el servidor: el mismo orden, la misma fecha, el texto nuevo.
    expect(await serverList(page)).toEqual([
      { ...created[2], text: third },
      { ...target, text: corrected },
      { ...created[0], text: first },
    ]);

    // Al recargar.
    await page.reload();
    await expectTaskTexts(page, [third, corrected, first]);
    expect(await dateOf(itemAt(page, 1))).toEqual(dateBefore);

    // Desde otro navegador: otro contexto, sin las cookies del primero.
    const other = await browser.newContext({ baseURL: BASE_URL });
    try {
      const otherPage = await other.newPage();
      await otherPage.goto('/');
      await expect(loginHeading(otherPage)).toBeVisible();
      await signIn(otherPage, USERNAME, PASSWORD);
      await expectTaskTexts(otherPage, [third, corrected, first]);
    } finally {
      await other.close();
    }
  },
);

test(
  'AC-01 se puede editar la tarea de más arriba y la de más abajo; solo cambia la editada',
  { tag: ['@US-006', '@US-006-AC-01'] },
  async ({ page }) => {
    const oldest = uniqueText('AC-01 más antigua');
    const middle = uniqueText('AC-01 del medio');
    const newest = uniqueText('AC-01 más reciente');
    const newestEdited = uniqueText('AC-01 reciente editada');
    const oldestEdited = uniqueText('AC-01 antigua editada');
    await enterWithTasks(page, [oldest, middle, newest]);

    const top = itemAt(page, 0);
    await openEdit(top);
    await editField(top).fill(newestEdited);
    expect((await pressSave(page, top)).status()).toBe(200);
    await expectTaskTexts(page, [newestEdited, middle, oldest]);

    const bottom = itemAt(page, 2);
    await openEdit(bottom);
    await editField(bottom).fill(oldestEdited);
    expect((await pressSave(page, bottom)).status()).toBe(200);
    await expectTaskTexts(page, [newestEdited, middle, oldestEdited]);

    await page.reload();
    await expectTaskTexts(page, [newestEdited, middle, oldestEdited]);
  },
);

test(
  'AC-01 el servidor responde 200 con id, texto y fecha de creación de la tarea (ignora lo demás del cuerpo) y la lista entrega el texto nuevo en el mismo orden',
  { tag: ['@US-006', '@US-006-AC-01'] },
  async () => {
    await createAccount();
    const api = await apiLogin();
    try {
      const first = await apiCreateTask(api, uniqueText('AC-01 api primera'));
      const second = await apiCreateTask(api, uniqueText('AC-01 api segunda'));
      const third = await apiCreateTask(api, uniqueText('AC-01 api tercera'));
      const corrected = uniqueText('AC-01 api corregida');

      const response = await apiUpdateTask(api, second.id, {
        text: corrected,
        id: 99999,
        createdAt: '2000-01-01T00:00:00.000Z',
        done: true,
      });
      expect(response.status()).toBe(200);
      const body = (await response.json()) as Task;
      // La forma completa de una tarea (desde US-008 lleva `startedAt`, sin iniciar: null); lo
      // que viene en el cuerpo de la petición no cambia ni el id, ni las fechas.
      expect(second.startedAt).toBeNull();
      // Neutral ante US-009 (que agrega `completedAt`): trae al menos los campos de US-006 y US-008.
      expect(Object.keys(body)).toEqual(
        expect.arrayContaining(['createdAt', 'id', 'startedAt', 'text']),
      );
      expect({
        id: body.id,
        text: body.text,
        createdAt: body.createdAt,
        startedAt: body.startedAt,
      }).toEqual({
        id: second.id,
        text: corrected,
        createdAt: second.createdAt,
        startedAt: second.startedAt,
      });

      // La lista, ahora y después: el texto nuevo, las mismas fechas y el mismo orden.
      for (let reads = 0; reads < 2; reads += 1) {
        expect(await apiTaskList(api)).toEqual([third, { ...second, text: corrected }, first]);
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
  'AC-02 un texto de varias líneas, con emojis y con blancos al principio y al final, se guarda con sus líneas y sin los blancos de los extremos',
  { tag: ['@US-006', '@US-006-AC-02'] },
  async ({ page }) => {
    const original = uniqueText('AC-02 original');
    const lineOne = uniqueText('AC-02 línea uno');
    const lineTwo = `${uniqueText('AC-02 línea dos')} 😀🎉`;
    const lineThree = 'línea tres con ñ y acentos áéíóú';
    await enterWithTasks(page, [original]);

    const item = itemAt(page, 0);
    await openEdit(item);
    // Blancos y líneas en blanco al principio, tres líneas y blancos al final.
    await editField(item).fill(`  \n\n  ${lineOne}\n${lineTwo}\n\n${lineThree}  \n \n  `);
    const response = await pressSave(page, item);
    expect(response.status()).toBe(200);
    const saved = `${lineOne}\n${lineTwo}\n\n${lineThree}`;
    expect(((await response.json()) as Task).text).toBe(saved);

    await expectViewing(item, saved);
    expect(await visibleLines(item)).toEqual([lineOne, lineTwo, lineThree]);

    // Al recargar y al pedirlo al servidor: las mismas líneas, sin los blancos de los extremos.
    await page.reload();
    await expectItemText(itemAt(page, 0), saved);
    expect(await visibleLines(itemAt(page, 0))).toEqual([lineOne, lineTwo, lineThree]);
    expect((await serverList(page)).map((task) => task.text)).toEqual([saved]);

    // Al volver a editar, el campo trae el texto guardado, sin los blancos de los extremos.
    await openEdit(itemAt(page, 0));
    await expect(editField(itemAt(page, 0))).toHaveValue(saved);
  },
);

test(
  'AC-02 un texto de 500 caracteres exactos se guarda completo, sin cortar nada',
  { tag: ['@US-006', '@US-006-AC-02'] },
  async ({ page }) => {
    const original = uniqueText('AC-02 original');
    const marker = uniqueText('AC-02 límite');
    const text = marker + 'x'.repeat(500 - marker.length);
    expect(text).toHaveLength(500);
    await enterWithTasks(page, [original]);

    const item = itemAt(page, 0);
    await openEdit(item);
    await editField(item).fill(text);
    const response = await pressSave(page, item);
    expect(response.status()).toBe(200);
    expect(((await response.json()) as Task).text).toBe(text);

    await expectViewing(item, text);
    await page.reload();
    await expectItemText(itemAt(page, 0), text);
    expect((await serverList(page)).map((task) => task.text)).toEqual([text]);
  },
);

test(
  'AC-02 el servidor guarda el texto con los saltos de línea normalizados y sin los blancos Unicode de los extremos, y acepta 500 caracteres contados como caracteres y no como bytes',
  { tag: ['@US-006', '@US-006-AC-02'] },
  async () => {
    await createAccount();
    const api = await apiLogin();
    try {
      const task = await apiCreateTask(api, uniqueText('AC-02 api original'));

      const normalized = await apiUpdateTask(api, task.id, {
        text: '  \r\n\r\n  línea uno\r\nlínea dos\rlínea tres   \n\n',
      });
      expect(normalized.status()).toBe(200);
      expect(((await normalized.json()) as Task).text).toBe('línea uno\nlínea dos\nlínea tres');
      expect((await apiTaskList(api)).map((saved) => saved.text)).toEqual([
        'línea uno\nlínea dos\nlínea tres',
      ]);

      for (const exact of ['ñ'.repeat(500), '😀'.repeat(500)]) {
        const response = await apiUpdateTask(api, task.id, { text: exact });
        expect(response.status()).toBe(200);
        expect(((await response.json()) as Task).text).toBe(exact);
        expect((await apiTaskList(api)).map((saved) => saved.text)).toEqual([exact]);
      }
    } finally {
      await api.dispose();
    }
  },
);

// ---------------------------------------------------------------------------------------------
// AC-03
// ---------------------------------------------------------------------------------------------

const INVALID_CASES = [
  { label: 'vacío', typed: '', message: EMPTY_ERROR },
  { label: 'solo con blancos', typed: '   \n \t  \n', message: EMPTY_ERROR },
  { label: 'con más de 500 caracteres', typed: 'AC-03 excedido '.padEnd(501, 'y'), message: LENGTH_ERROR },
] as const;

for (const { label, typed, message } of INVALID_CASES) {
  test(
    `AC-03 el texto ${label} no se guarda: se lee «${message}», el campo sigue abierto con lo escrito y al recargar se ve el texto anterior`,
    { tag: ['@US-006', '@US-006-AC-03'] },
    async ({ page }) => {
      const kept = uniqueText('AC-03 conservada');
      const original = uniqueText('AC-03 original');
      const fixed = uniqueText('AC-03 corregida');
      // En la lista: original arriba, conservada debajo.
      await enterWithTasks(page, [kept, original]);
      const text = typed;

      const patches = trackPatches(page);
      const item = itemAt(page, 0);
      await openEdit(item);
      await editField(item).fill(text);
      await saveButton(item).click();

      await expect(item.getByText(message, { exact: true })).toBeVisible();
      await expect(editField(item)).toHaveAttribute('aria-invalid', 'true');
      await expect(editField(item)).toHaveAccessibleDescription(message);
      await expect(editField(item)).toBeFocused();
      // El campo sigue abierto con lo escrito, sin recortar.
      await expect(editField(item)).toHaveValue(text);
      await expect(saveButton(item)).toBeVisible();
      // No se llamó al servidor y la otra tarea sigue como estaba.
      expect(patches()).toBe(0);
      await expectViewing(itemAt(page, 1), kept);
      expect(await serverList(page).then((list) => list.map((task) => task.text))).toEqual([
        original,
        kept,
      ]);

      // Al recargar se ve el texto anterior y la tarea no se eliminó.
      await page.reload();
      await expectTaskTexts(page, [original, kept]);

      // Con un texto válido se guarda y el aviso desaparece.
      await openEdit(itemAt(page, 0));
      await editField(itemAt(page, 0)).fill(text);
      await saveButton(itemAt(page, 0)).click();
      await expect(itemAt(page, 0).getByText(message, { exact: true })).toBeVisible();
      await editField(itemAt(page, 0)).fill(fixed);
      expect((await pressSave(page, itemAt(page, 0))).status()).toBe(200);
      await expectViewing(itemAt(page, 0), fixed);
      // Ausencia, después del ancla positiva (la tarea ya se ve con el texto nuevo).
      await expect(page.getByText(message, { exact: true })).toHaveCount(0);
    },
  );
}

test(
  'AC-03 el servidor rechaza con 400 validation_failed un texto vacío, de solo blancos o de más de 500 caracteres y no cambia nada',
  { tag: ['@US-006', '@US-006-AC-03'] },
  async () => {
    await createAccount();
    const api = await apiLogin();
    try {
      const task = await apiCreateTask(api, uniqueText('AC-03 api original'));

      for (const text of ['', '   ', ' \r\n \n\t ', '  　  ']) {
        const response = await apiUpdateTask(api, task.id, { text });
        expect(response.status(), JSON.stringify(text)).toBe(400);
        const body = await response.json();
        expect(body.error.code, JSON.stringify(text)).toBe('validation_failed');
        expect(body.error.fields, JSON.stringify(text)).toEqual({ text: 'required' });
      }
      for (const text of ['ñ'.repeat(501), '😀'.repeat(501)]) {
        const response = await apiUpdateTask(api, task.id, { text });
        expect(response.status()).toBe(400);
        const body = await response.json();
        expect(body.error.code).toBe('validation_failed');
        expect(body.error.fields).toEqual({ text: 'length' });
      }

      expect(await apiTaskList(api)).toEqual([task]);
    } finally {
      await api.dispose();
    }
  },
);

// ---------------------------------------------------------------------------------------------
// AC-04
// ---------------------------------------------------------------------------------------------

test(
  'AC-04 «Cancelar» con el texto cambiado vuelve al texto guardado, sin el campo, y al recargar se ve el mismo texto',
  { tag: ['@US-006', '@US-006-AC-04'] },
  async ({ page }) => {
    const kept = uniqueText('AC-04 conservada');
    const original = uniqueText('AC-04 original');
    await enterWithTasks(page, [kept, original]);

    const patches = trackPatches(page);
    const item = itemAt(page, 0);
    const dateBefore = await dateOf(item);
    await openEdit(item);
    await editField(item).fill(uniqueText('AC-04 cambio descartado'));
    await cancelButton(item).click();

    await expectViewing(item, original);
    expect(await dateOf(item)).toEqual(dateBefore);
    await expectTaskTexts(page, [original, kept]);
    expect(patches()).toBe(0);
    expect((await serverList(page)).map((task) => task.text)).toEqual([original, kept]);

    await page.reload();
    await expectTaskTexts(page, [original, kept]);

    // Al volver a editar, el campo trae el texto guardado y no el descartado.
    await openEdit(itemAt(page, 0));
    await expect(editField(itemAt(page, 0))).toHaveValue(original);
  },
);

test(
  'AC-04 la tecla Escape en el campo vuelve al texto guardado, sin el campo, y al recargar se ve el mismo texto',
  { tag: ['@US-006', '@US-006-AC-04'] },
  async ({ page }) => {
    const kept = uniqueText('AC-04 conservada');
    const original = uniqueText('AC-04 original');
    await enterWithTasks(page, [kept, original]);

    const patches = trackPatches(page);
    const item = itemAt(page, 0);
    await openEdit(item);
    await editField(item).fill(uniqueText('AC-04 cambio con Escape'));
    await editField(item).press('Escape');

    await expectViewing(item, original);
    await expectTaskTexts(page, [original, kept]);
    expect(patches()).toBe(0);
    expect((await serverList(page)).map((task) => task.text)).toEqual([original, kept]);

    await page.reload();
    await expectTaskTexts(page, [original, kept]);
  },
);

test(
  'AC-04 guardar sin haber cambiado el texto cierra la edición y no cambia nada, tampoco al agregar solo blancos en los extremos',
  { tag: ['@US-006', '@US-006-AC-04'] },
  async ({ page }) => {
    const kept = uniqueText('AC-04 conservada');
    const original = `${uniqueText('AC-04 original')}\nsegunda línea`;
    const created = await enterWithTasks(page, [kept, original]);

    const patches = trackPatches(page);
    const item = itemAt(page, 0);
    const dateBefore = await dateOf(item);

    // Sin tocar el campo.
    await openEdit(item);
    await saveButton(item).click();
    await expectViewing(item, original);
    await expectTaskTexts(page, [original, kept]);

    // Con blancos al principio y al final, que no son parte del texto.
    await openEdit(item);
    await editField(item).fill(`  \n${original}\n  `);
    await saveButton(item).click();
    await expectViewing(item, original);
    expect(await dateOf(item)).toEqual(dateBefore);

    // Sin cambios no hay petición, y el servidor lo tiene igual.
    expect(patches()).toBe(0);
    expect(await serverList(page)).toEqual([created[1], created[0]]);
    await page.reload();
    await expectTaskTexts(page, [original, kept]);
  },
);

test(
  'AC-04 el servidor acepta guardar el mismo texto (200) y la tarea queda igual',
  { tag: ['@US-006', '@US-006-AC-04'] },
  async () => {
    await createAccount();
    const api = await apiLogin();
    try {
      const task = await apiCreateTask(api, uniqueText('AC-04 api original'));

      const response = await apiUpdateTask(api, task.id, { text: task.text });
      expect(response.status()).toBe(200);
      expect(await response.json()).toEqual(task);
      expect(await apiTaskList(api)).toEqual([task]);
    } finally {
      await api.dispose();
    }
  },
);

// ---------------------------------------------------------------------------------------------
// AC-05
// ---------------------------------------------------------------------------------------------

for (const [failure, mode] of [
  ['el servidor responde con un error', 'fail500'],
  ['no hay conexión', 'abort'],
] as const) {
  test(
    `AC-05 si ${failure} al guardar, se lee «${SAVE_FAILURE}» con el campo abierto y lo escrito intacto; al volver a guardar con el servidor disponible el aviso desaparece y se ve el texto nuevo`,
    { tag: ['@US-006', '@US-006-AC-05'] },
    async ({ page }) => {
      const kept = uniqueText('AC-05 conservada');
      const original = uniqueText('AC-05 original');
      const typed = `${uniqueText('AC-05 pendiente')}\nsegunda línea`;
      await enterWithTasks(page, [kept, original]);
      const setPatch = await interceptPatch(page, mode);

      const item = itemAt(page, 0);
      await openEdit(item);
      await editField(item).fill(typed);
      await saveButton(item).click();

      // El aviso está dentro de la tarea, con el campo abierto y lo escrito intacto.
      await expect(item.getByRole('alert')).toHaveText(SAVE_FAILURE);
      await expect(page.getByRole('alert')).toHaveCount(1);
      await expect(editField(item)).toHaveValue(typed);
      await expect(saveButton(item)).toBeVisible();
      await expect(cancelButton(item)).toBeVisible();
      await expectViewing(itemAt(page, 1), kept);
      await expect(itemAt(page, 1).getByRole('alert')).toHaveCount(0);

      // En el servidor tampoco se guardó (otra página de la misma sesión, como al recargar).
      const other = await page.context().newPage();
      try {
        await other.goto('/');
        await expectTaskTexts(other, [original, kept]);
      } finally {
        await other.close();
      }

      // Con el servidor disponible: el aviso desaparece y se ve el texto nuevo, guardado.
      setPatch('pass');
      const response = await pressSave(page, item);
      expect(response.status()).toBe(200);
      await expectViewing(item, typed);
      // Ausencia, después del ancla positiva (la tarea ya se ve con el texto nuevo).
      await expect(page.getByRole('alert')).toHaveCount(0);
      await expect(page.getByText(SAVE_FAILURE, { exact: true })).toHaveCount(0);

      await page.reload();
      await expectTaskTexts(page, [typed, kept]);
    },
  );
}

// ---------------------------------------------------------------------------------------------
// AC-06
// ---------------------------------------------------------------------------------------------

test(
  'AC-06 si la sesión venció, al guardar se ve «Iniciar sesión» y no las tareas; al volver a entrar la tarea sigue en edición con lo escrito y se guarda',
  { tag: ['@US-006', '@US-006-AC-06'] },
  async ({ page }) => {
    const kept = uniqueText('AC-06 conservada');
    const original = uniqueText('AC-06 original');
    const typed = `${uniqueText('AC-06 escrito')}\nsegunda línea`;
    await enterWithTasks(page, [kept, original]);

    const item = itemAt(page, 0);
    await openEdit(item);
    await editField(item).fill(typed);
    await closeSessionInOtherTab(page);

    await saveButton(item).click();

    await expect(loginHeading(page)).toBeVisible();
    // Ausencias, después del ancla positiva (la pantalla de inicio de sesión).
    await expect(taskItems(page)).toHaveCount(0);
    await expect(editField(page.locator('body'))).toHaveCount(0);
    await expect(page.getByText(original)).toHaveCount(0);
    await expect(page.getByText(SAVE_FAILURE, { exact: true })).toHaveCount(0);
    // Lo escrito no se guarda en el navegador.
    const stored = await page.evaluate(
      () => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie]),
    );
    expect(stored).not.toContain(typed.split('\n')[0]);

    // Al volver a entrar: la tarea sigue en edición con lo escrito y la otra se ve como estaba.
    await signIn(page, USERNAME, PASSWORD);
    await expect(editField(itemAt(page, 0))).toBeVisible();
    await expect(editField(itemAt(page, 0))).toHaveValue(typed);
    await expect(saveButton(itemAt(page, 0))).toBeVisible();
    await expectViewing(itemAt(page, 1), kept);

    // Todavía no se guardó nada en el servidor.
    const api = await apiLogin();
    try {
      expect((await apiTaskList(api)).map((task) => task.text)).toEqual([original, kept]);
    } finally {
      await api.dispose();
    }

    // Y se guarda cuando el dueño pulsa «Guardar».
    const response = await pressSave(page, itemAt(page, 0));
    expect(response.status()).toBe(200);
    await expectViewing(itemAt(page, 0), typed);
    await expectTaskTexts(page, [typed, kept]);
    await page.reload();
    await expectTaskTexts(page, [typed, kept]);
  },
);

test(
  'AC-06 con dos tareas en edición y la sesión vencida, al volver a entrar las dos siguen en edición con lo escrito en cada una',
  { tag: ['@US-006', '@US-006-AC-06'] },
  async ({ page }) => {
    const bottom = uniqueText('AC-06 abajo');
    const top = uniqueText('AC-06 arriba');
    const typedTop = uniqueText('AC-06 escrito arriba');
    const typedBottom = uniqueText('AC-06 escrito abajo');
    await enterWithTasks(page, [bottom, top]);

    await openEdit(itemAt(page, 0));
    await openEdit(itemAt(page, 1));
    await editField(itemAt(page, 0)).fill(typedTop);
    await editField(itemAt(page, 1)).fill(typedBottom);
    await closeSessionInOtherTab(page);

    await saveButton(itemAt(page, 0)).click();
    await expect(loginHeading(page)).toBeVisible();
    await signIn(page, USERNAME, PASSWORD);

    await expect(editField(itemAt(page, 0))).toHaveValue(typedTop);
    await expect(editField(itemAt(page, 1))).toHaveValue(typedBottom);
    expect((await pressSave(page, itemAt(page, 1))).status()).toBe(200);
    await expectViewing(itemAt(page, 1), typedBottom);
    // La otra sigue en edición con lo suyo.
    await expect(editField(itemAt(page, 0))).toHaveValue(typedTop);
    expect((await pressSave(page, itemAt(page, 0))).status()).toBe(200);
    await expectTaskTexts(page, [typedTop, typedBottom]);
  },
);

test(
  'AC-06 «Cerrar sesión» con una tarea en edición descarta lo escrito: al volver a entrar la tarea se ve con su texto guardado, sin el campo',
  { tag: ['@US-006', '@US-006-AC-06'] },
  async ({ page }) => {
    const kept = uniqueText('AC-06 conservada');
    const original = uniqueText('AC-06 original');
    await enterWithTasks(page, [kept, original]);

    const patches = trackPatches(page);
    await openEdit(itemAt(page, 0));
    await editField(itemAt(page, 0)).fill(uniqueText('AC-06 escrito sin guardar'));
    await logoutButton(page).click();
    await expect(loginHeading(page)).toBeVisible();

    await signIn(page, USERNAME, PASSWORD);
    await expectTaskTexts(page, [original, kept]);
    await expectViewing(itemAt(page, 0), original);
    await expectViewing(itemAt(page, 1), kept);
    expect(patches()).toBe(0);
    expect((await serverList(page)).map((task) => task.text)).toEqual([original, kept]);
  },
);

test(
  'AC-06 editar directamente en el servidor sin sesión, con una cookie desconocida o con una sesión cerrada da 401 unauthorized y no cambia nada',
  { tag: ['@US-006', '@US-006-AC-06'] },
  async () => {
    await createAccount();
    const owner = await apiLogin();
    const anonymous = await newApiContext();
    const unknown = await newApiContext({ Cookie: 'aes_session=cookie-que-no-existe' });
    const closed = await apiLogin();
    try {
      const saved = await apiCreateTask(owner, uniqueText('AC-06 api guardada'));
      expect((await closed.delete(SESSION_PATH)).status()).toBe(204);

      for (const [label, api] of [
        ['sin cookie', anonymous],
        ['con una cookie desconocida', unknown],
        ['con una sesión cerrada', closed],
      ] as const) {
        // Sea cual sea el cuerpo, sin sesión es 401.
        for (const data of [{ text: 'no debe guardarse' }, { text: '' }, { otra: 1 }]) {
          const response = await apiUpdateTask(api, saved.id, data);
          expect(response.status(), `PATCH ${label} ${JSON.stringify(data)}`).toBe(401);
          expect((await response.json()).error.code, `PATCH ${label}`).toBe('unauthorized');
        }
        // También para una tarea que no existe: sin sesión no se sabe nada.
        const missing = await api.patch(taskPath(saved.id + 1000), { data: { text: 'x' } });
        expect(missing.status(), `PATCH ${label} sin tarea`).toBe(401);
      }

      expect(await apiTaskList(owner)).toEqual([saved]);
    } finally {
      await owner.dispose();
      await anonymous.dispose();
      await unknown.dispose();
      await closed.dispose();
    }
  },
);

// ---------------------------------------------------------------------------------------------
// AC-07
// ---------------------------------------------------------------------------------------------

test(
  'AC-07 con dos tareas en edición, guardar una y cancelar la otra deja cada una como se pidió, y lo escrito en la segunda se mantiene hasta que la cancela',
  { tag: ['@US-006', '@US-006-AC-07'] },
  async ({ page }) => {
    const third = uniqueText('AC-07 sin editar');
    const second = uniqueText('AC-07 segunda');
    const first = uniqueText('AC-07 primera');
    const savedText = uniqueText('AC-07 primera guardada');
    const discarded = uniqueText('AC-07 segunda descartada');
    // En la lista: primera, segunda, tercera.
    await enterWithTasks(page, [third, second, first]);

    const top = itemAt(page, 0);
    const middle = itemAt(page, 1);
    await openEdit(top);
    await openEdit(middle);
    // Cada una con su campo y su «Guardar»; la tercera no se tocó.
    await expect(editField(taskItems(page))).toHaveCount(2);
    await expect(saveButton(taskItems(page))).toHaveCount(2);
    await expect(editField(top)).toHaveValue(first);
    await expect(editField(middle)).toHaveValue(second);
    await expectViewing(itemAt(page, 2), third);

    await editField(top).fill(savedText);
    await editField(middle).fill(discarded);

    // Guarda la de arriba: la de en medio sigue abierta con lo escrito.
    expect((await pressSave(page, top)).status()).toBe(200);
    await expectViewing(top, savedText);
    await expect(editField(middle)).toHaveValue(discarded);
    await expect(saveButton(middle)).toBeVisible();
    await expect(cancelButton(middle)).toBeVisible();
    await expectViewing(itemAt(page, 2), third);

    // Cancela la de en medio: vuelve a su texto guardado y la de arriba no cambia.
    await cancelButton(middle).click();
    await expectViewing(middle, second);
    await expectTaskTexts(page, [savedText, second, third]);
    expect((await serverList(page)).map((task) => task.text)).toEqual([savedText, second, third]);

    await page.reload();
    await expectTaskTexts(page, [savedText, second, third]);
  },
);

test(
  'AC-07 con dos tareas en edición, cancelar una y guardar la otra: lo escrito en la que sigue abierta se mantiene hasta que se guarda',
  { tag: ['@US-006', '@US-006-AC-07'] },
  async ({ page }) => {
    const bottom = uniqueText('AC-07 abajo');
    const top = uniqueText('AC-07 arriba');
    const discarded = uniqueText('AC-07 arriba descartada');
    const savedText = uniqueText('AC-07 abajo guardada');
    await enterWithTasks(page, [bottom, top]);

    await openEdit(itemAt(page, 0));
    await openEdit(itemAt(page, 1));
    await editField(itemAt(page, 0)).fill(discarded);
    await editField(itemAt(page, 1)).fill(savedText);

    // Cancela la de arriba: la de abajo sigue abierta con lo escrito.
    await cancelButton(itemAt(page, 0)).click();
    await expectViewing(itemAt(page, 0), top);
    await expect(editField(itemAt(page, 1))).toHaveValue(savedText);

    expect((await pressSave(page, itemAt(page, 1))).status()).toBe(200);
    await expectTaskTexts(page, [top, savedText]);
    await page.reload();
    await expectTaskTexts(page, [top, savedText]);
  },
);

// ---------------------------------------------------------------------------------------------
// AC-08
// ---------------------------------------------------------------------------------------------

test(
  'AC-08 solo con el teclado: «Editar» lleva el foco al campo, «Guardar» lo devuelve a «Editar» y anuncia «Tarea guardada»; «Cancelar» lo devuelve a su «Editar»',
  { tag: ['@US-006', '@US-006-AC-08'] },
  async ({ page }) => {
    const second = uniqueText('AC-08 segunda');
    const first = uniqueText('AC-08 primera');
    const edited = uniqueText('AC-08 primera con teclado');
    const discarded = uniqueText('AC-08 segunda descartada');
    // En la lista: primera, segunda.
    await enterWithTasks(page, [second, first]);
    await watchSavedAnnouncement(page);

    // Edita la primera y la guarda.
    const top = itemAt(page, 0);
    // Ancla con el plazo corto: `tabTo` espera sin límite a un elemento que aún no existe.
    await expect(editButton(top)).toBeVisible();
    await tabTo(page, editButton(top), 30);
    await expect(editButton(top)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(editField(top)).toBeFocused();
    await expect(editField(top)).toHaveValue(first);
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type(edited);
    await tabTo(page, saveButton(top), 30);
    await expect(saveButton(top)).toBeFocused();
    const response = waitForPatch(page);
    await page.keyboard.press('Enter');
    expect((await response).status()).toBe(200);

    await expectViewing(top, edited);
    await expect(editButton(top)).toBeFocused();
    // Se anuncia «Tarea guardada» en una región `aria-live="polite"` sin `role` (un solo `status`).
    await expect
      .poll(async () => (await savedAnnouncementRoles(page)).length)
      .toBeGreaterThan(0);
    expect((await savedAnnouncementRoles(page)).every((role) => role === '')).toBe(true);
    await expect(page.getByRole('status')).toHaveCount(1);
    await expect(page.getByRole('status')).toHaveText('Conectado con el servidor');

    // Edita la segunda y la cancela.
    const bottom = itemAt(page, 1);
    await tabTo(page, editButton(bottom), 30);
    await expect(editButton(bottom)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(editField(bottom)).toBeFocused();
    await page.keyboard.type(discarded);
    await tabTo(page, cancelButton(bottom), 30);
    await expect(cancelButton(bottom)).toBeFocused();
    await page.keyboard.press('Enter');

    await expectViewing(bottom, second);
    await expect(editButton(bottom)).toBeFocused();
    await expectTaskTexts(page, [edited, second]);
    await page.reload();
    await expectTaskTexts(page, [edited, second]);
  },
);

test(
  'AC-08 la tecla Escape en el campo devuelve el foco al «Editar» de esa tarea',
  { tag: ['@US-006', '@US-006-AC-08'] },
  async ({ page }) => {
    const second = uniqueText('AC-08 segunda');
    const first = uniqueText('AC-08 primera');
    await enterWithTasks(page, [second, first]);

    const bottom = itemAt(page, 1);
    await openEdit(bottom);
    await expect(editField(bottom)).toBeFocused();
    await page.keyboard.type(' cambio');
    await page.keyboard.press('Escape');

    await expectViewing(bottom, second);
    await expect(editButton(bottom)).toBeFocused();
  },
);

// ---------------------------------------------------------------------------------------------
// AC-09
// ---------------------------------------------------------------------------------------------

/** El campo y los dos botones de la edición están enteros dentro del ancho de la pantalla. */
async function expectEditControlsInsideViewport(page: Page, item: Locator): Promise<void> {
  const width = await page.evaluate(() => document.documentElement.clientWidth);
  for (const control of [editField(item), saveButton(item), cancelButton(item)]) {
    await expect(control).toBeVisible();
    const box = await control.boundingBox();
    expect(box, 'el control tiene caja').not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width);
  }
}

/** Sin incumplimientos WCAG 2.2 AA y sin desplazamiento horizontal, con la edición a la vista. */
async function expectAccessibleEdit(page: Page, item: Locator): Promise<void> {
  await expectEditControlsInsideViewport(page, item);
  await expectNoHorizontalScroll(page);
  await expectNoWcagViolations(page);
}

/** Recorre los estados de la edición: sin aviso, con aviso de regla y con aviso de que no se pudo guardar. */
async function checkEveryEditState(page: Page, longText: string): Promise<void> {
  const item = itemAt(page, 1);
  const other = itemAt(page, 0);
  const setPatch = await interceptPatch(page, 'pass');

  // Una tarea en edición, sin aviso; la otra en su vista.
  await openEdit(item);
  await expect(editField(item)).toHaveValue(longText);
  await expectAccessibleEdit(page, item);

  // Dos tareas en edición a la vez.
  await openEdit(other);
  await expectAccessibleEdit(page, other);
  await cancelButton(other).click();
  await expect(editField(other)).toHaveCount(0);

  // Aviso de la regla: texto vacío.
  await editField(item).fill('');
  await saveButton(item).click();
  await expect(editField(item)).toHaveAccessibleDescription(EMPTY_ERROR);
  await expectAccessibleEdit(page, item);

  // Aviso de la regla: más de 500 caracteres.
  await editField(item).fill('M'.repeat(501));
  await saveButton(item).click();
  await expect(editField(item)).toHaveAccessibleDescription(LENGTH_ERROR);
  await expectAccessibleEdit(page, item);

  // Aviso de que no se pudo guardar.
  // El texto debe diferir del guardado: guardar el mismo texto cierra la edición sin petición
  // (AC-04 / D-07) y no habría fallo que avisar.
  const changed = `${longText.slice(0, -1)}X`;
  expect(changed).not.toBe(longText);
  setPatch('fail500');
  await editField(item).fill(changed);
  await saveButton(item).click();
  await expect(item.getByRole('alert')).toHaveText(SAVE_FAILURE);
  await expect(editField(item)).toHaveValue(changed);
  await expectAccessibleEdit(page, item);
}

test(
  'AC-09 en escritorio la lista con una tarea en edición, con cada aviso y sin él, no tiene incumplimientos WCAG 2.2 AA ni desplazamiento horizontal',
  { tag: ['@US-006', '@US-006-AC-09'] },
  async ({ page }) => {
    const longText = `${uniqueText('AC-09 texto largo')}\nsegunda línea\n${'palabra '.repeat(40)}`.trim();
    // En la lista: una de una línea arriba y la larga debajo (la que se edita).
    await enterWithTasks(page, [longText, uniqueText('AC-09 de una línea')]);

    await expectNoHorizontalScroll(page);
    await expectNoWcagViolations(page);
    await checkEveryEditState(page, longText);
  },
);

test(
  'AC-09 en un celular de 360 px la lista con una tarea en edición, también con una palabra de 500 letras, con cada aviso y sin él, se ve completa sin desplazamiento horizontal y sin incumplimientos WCAG 2.2 AA',
  { tag: ['@US-006', '@US-006-AC-09'] },
  async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    const longWord = 'M'.repeat(500);
    await enterWithTasks(page, [longWord, `${uniqueText('AC-09 dos')}\nsegunda línea`]);

    await expect(sessionText(page)).toBeVisible();
    await expectNoHorizontalScroll(page);
    await expectNoWcagViolations(page);
    await checkEveryEditState(page, longWord);
  },
);
