import { randomUUID } from 'node:crypto';
import {
  type APIRequestContext,
  expect,
  type Locator,
  type Page,
  type Response,
} from '@playwright/test';
import { USERNAME, PASSWORD, createAccount, signIn, loginHeading, sessionText } from './session';

// Helpers de la pantalla y la API de tareas, compartidos por las suites que usen tareas
// (primero US-004). Solo usan el contrato: roles, nombres accesibles y rutas.

export const TASKS_PATH = '/api/tasks';

// Textos del contrato de interfaz de US-004.
export const EMPTY_ERROR = 'Escribir el texto de la tarea.';
export const LENGTH_ERROR = 'El texto de la tarea no puede pasar de 500 caracteres.';
export const ADD_FAILURE = 'No se pudo agregar la tarea. Intentar de nuevo.';
export const LOAD_FAILURE = 'No se pudieron cargar las tareas.';

// Texto de la lista vacía de US-005 (D-03).
export const EMPTY_LIST = 'No hay tareas pendientes.';

/** Espera de las aserciones hechas con `expect.poll` (la misma de playwright.config). */
export const EXPECT_TIMEOUT = Number(process.env.AES_EXPECT_TIMEOUT ?? 15_000);

/**
 * Una tarea tal como la entrega la API: desde US-005 lleva `createdAt`, desde US-008 `startedAt` y
 * desde US-009 `completedAt` (ISO 8601 UTC, ms y Z; `null` mientras no se inicia o no se completa).
 */
export type Task = {
  id: number;
  text: string;
  createdAt: string;
  startedAt?: string | null;
  completedAt?: string | null;
  /** Desde US-007 (la papelera): `null` mientras la tarea no se elimina. */
  deletedAt?: string | null;
};

/** Un texto único para la prueba: se encuentra en la lista por él, sin comparar totales. */
export function uniqueText(label: string): string {
  return `${label} ${randomUUID().slice(0, 8)}`;
}

export function taskField(page: Page): Locator {
  return page.getByRole('textbox', { name: 'Nueva tarea', exact: true });
}
export function addButton(page: Page): Locator {
  return page.getByRole('button', { name: 'Agregar tarea', exact: true });
}
export function tasksHeading(page: Page): Locator {
  return page.getByRole('heading', { name: 'Tareas', exact: true });
}
export function taskList(page: Page): Locator {
  return page.getByRole('list', { name: 'Tareas', exact: true });
}
export function taskItems(page: Page): Locator {
  return taskList(page).getByRole('listitem');
}
export function retryLoadButton(page: Page): Locator {
  return page.getByRole('button', { name: 'Reintentar', exact: true });
}

export function isTasksRequest(url: string, method: string, expected: string): boolean {
  return new URL(url).pathname === TASKS_PATH && method === expected;
}

/** Espera la respuesta del próximo `POST /api/tasks`. Crear la promesa antes de pulsar. */
export function waitForTaskPost(page: Page): Promise<Response> {
  return page.waitForResponse((r) => isTasksRequest(r.url(), r.request().method(), 'POST'));
}

/** Pulsa «Agregar tarea» y devuelve la respuesta del POST. */
export async function pressAdd(page: Page): Promise<Response> {
  const response = waitForTaskPost(page);
  await addButton(page).click();
  return response;
}

/** Escribe el texto en el campo y pulsa «Agregar tarea»; exige el 201. */
export async function addTaskOnScreen(page: Page, text: string): Promise<void> {
  await taskField(page).fill(text);
  expect((await pressAdd(page)).status()).toBe(201);
}

/** Crea una tarea por la API con la sesión del cliente y devuelve lo guardado. */
export async function apiCreateTask(api: APIRequestContext, text: string): Promise<Task> {
  const response = await api.post(TASKS_PATH, { data: { text } });
  expect(response.status(), `la prueba necesita la tarea «${text.slice(0, 40)}» creada`).toBe(201);
  return (await response.json()) as Task;
}

/** Los textos de las tareas guardadas, la más reciente primero (GET /api/tasks con sesión). */
export async function apiTaskTexts(api: APIRequestContext): Promise<string[]> {
  const response = await api.get(TASKS_PATH);
  expect(response.status()).toBe(200);
  return ((await response.json()).tasks as Task[]).map((task) => task.text);
}

/**
 * Parte de una cuenta nueva: abre la app, inicia sesión y deja las tareas indicadas ya
 * guardadas (en ese orden, la última queda arriba), con la pantalla recargada y lista.
 */
export async function enterApp(page: Page, previous: string[] = []): Promise<void> {
  await createAccount();
  await page.goto('/');
  await expect(loginHeading(page)).toBeVisible();
  await signIn(page, USERNAME, PASSWORD);
  await expect(taskField(page)).toBeVisible();
  if (previous.length > 0) {
    for (const text of previous) await apiCreateTask(page.request, text);
    await page.reload();
    await expect(sessionText(page)).toBeVisible();
    await expect(taskItems(page)).toHaveCount(previous.length);
  }
}

// Se ejecuta dentro de la página. Lee cada elemento de la lista como se ve (innerText). Sin `withDate`
// lo lee sin sus elementos `<time>` (US-005 y US-008): el texto de la tarea, que es lo que comprueba
// US-004. Nunca incluye los botones, el diálogo de confirmación (US-027) ni el aviso de fallo: no son el texto
// de la tarea. Para conservar los saltos de línea de lo que se ve, lee una copia sin esas partes puesta
// fuera de pantalla.
function readItems(items: Element[], withDate: boolean): string[] {
  return items.map((el) => {
    const clone = el.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('button, dialog, [role="alert"]').forEach((node) => node.remove());
    if (!withDate) clone.querySelectorAll('time').forEach((time) => time.remove());
    clone.style.cssText = `position:absolute;left:-99999px;top:0;width:${el.getBoundingClientRect().width}px`;
    (el.parentElement ?? document.body).appendChild(clone);
    const text = clone.innerText;
    clone.remove();
    return text;
  });
}

/** El texto de cada elemento de `items` sin la fecha, tal como se ve (sin recortar). */
export async function taskTextsOf(items: Locator): Promise<string[]> {
  return items.evaluateAll(readItems, false);
}

/** El texto de la tarea de un elemento de la lista, sin su fecha, tal como se ve (sin recortar). */
export async function taskTextOf(item: Locator): Promise<string> {
  return (await taskTextsOf(item.first()))[0] ?? '';
}

/** El texto con los espacios y saltos de línea colapsados, para comparar lo que se ve. */
export function normalized(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** Los textos de las tareas de la lista, en orden, sin las fechas (con reintentos hasta el plazo). */
export async function expectTaskTexts(page: Page, expected: string[]): Promise<void> {
  await expect
    .poll(async () => (await taskTextsOf(taskItems(page))).map(normalized), {
      timeout: EXPECT_TIMEOUT,
    })
    .toEqual(expected.map(normalized));
}

/** El texto de un elemento de la lista, sin su fecha (con reintentos hasta el plazo). */
export async function expectItemText(item: Locator, expected: string): Promise<void> {
  await expect
    .poll(async () => normalized((await taskTextsOf(item.first()))[0] ?? '<sin elemento>'), {
      timeout: EXPECT_TIMEOUT,
    })
    .toBe(normalized(expected));
}

/**
 * El texto tal como se ve: las líneas del elemento, sin líneas vacías. Por defecto sin la fecha de
 * US-005 (el texto de la tarea); con `withDate` incluye la línea de la fecha.
 */
export async function visibleLines(item: Locator, withDate = false): Promise<string[]> {
  const [text] = await item.first().evaluateAll(readItems, withDate);
  return (text ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

/** El mensaje de lista vacía de US-005. */
export function emptyMessage(page: Page): Locator {
  return page.getByText(EMPTY_LIST, { exact: true });
}

/** La fecha de creación (elemento `<time>` «Creada el …») de un elemento de la lista. */
export function createdTime(item: Locator): Locator {
  return item.locator('time').filter({ hasText: /^Creada el / });
}

/** El elemento de la lista de la tarea con ese texto (se busca por su marca única). */
export function itemOf(page: Page, text: string): Locator {
  return taskItems(page).filter({ hasText: text });
}

/** Las tareas guardadas tal como las entrega la API, la más reciente primero. */
export async function apiTaskList(api: APIRequestContext): Promise<Task[]> {
  const response = await api.get(TASKS_PATH);
  expect(response.status()).toBe(200);
  return (await response.json()).tasks as Task[];
}

export type Held = { arrived: Promise<void>; release: () => void };

/**
 * Retiene la respuesta del próximo `GET /api/tasks` hasta `release()`. `arrived` se cumple cuando la
 * petición ya salió de la pantalla: es el ancla positiva de «están cargando».
 */
export async function holdTasksLoad(page: Page): Promise<Held> {
  return holdApiLoad(page, TASKS_PATH);
}

/** Lo mismo que `holdTasksLoad`, para cualquier ruta de la API (p. ej. `/api/labels`, US-018). */
export async function holdApiLoad(page: Page, path: string): Promise<Held> {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let arrive!: () => void;
  const arrived = new Promise<void>((resolve) => {
    arrive = resolve;
  });
  await page.route(`**${path}`, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    arrive();
    await gate;
    return route.continue();
  });
  return { arrived, release };
}

export type TasksMode = 'pass' | 'fail500' | 'abort';

/**
 * Intercepta `/api/tasks` solo para el método indicado. Mientras el modo sea `fail500` responde
 * 500 y con `abort` corta la conexión; con `pass` deja pasar la petición al servidor. Devuelve
 * la función que cambia el modo, para que la prueba lo deje pasar después.
 */
export async function interceptTasks(
  page: Page,
  method: 'GET' | 'POST',
  initial: TasksMode,
): Promise<(mode: TasksMode) => void> {
  return interceptApi(page, TASKS_PATH, method, initial);
}

/** Lo mismo que `interceptTasks`, para cualquier ruta de la API (p. ej. `/api/labels`, US-018). */
export async function interceptApi(
  page: Page,
  path: string,
  method: 'GET' | 'POST',
  initial: TasksMode,
): Promise<(mode: TasksMode) => void> {
  let mode: TasksMode = initial;
  await page.route(`**${path}`, (route) => {
    if (route.request().method() !== method || mode === 'pass') return route.fallback();
    if (mode === 'abort') return route.abort('connectionrefused');
    return route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ error: { code: 'internal', message: 'Fallo del servidor.' } }),
    });
  });
  return (next) => {
    mode = next;
  };
}
