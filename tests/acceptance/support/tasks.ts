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

export type Task = { id: number; text: string };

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

/** El texto tal como se ve: las líneas del elemento, sin líneas vacías. */
export async function visibleLines(item: Locator): Promise<string[]> {
  const text = await item.evaluate((el) => (el as HTMLElement).innerText);
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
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
  let mode: TasksMode = initial;
  await page.route(`**${TASKS_PATH}`, (route) => {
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
