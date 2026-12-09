import {
  type APIRequestContext,
  type APIResponse,
  expect,
  type Locator,
  type Page,
  type Response,
} from '@playwright/test';
import { PASSWORD, USERNAME, createAccount, sessionText, signIn, loginHeading } from './session';
import { TASKS_PATH, apiCreateTask, createdTime, taskItems, type Task } from './tasks';

// Helpers de la edición de una tarea (US-006): roles, nombres accesibles y rutas del contrato de
// interfaz de specs/US-006/plan.md. Una tarea en edición ya no tiene su texto como contenido (está
// en el campo), así que se la encuentra por su posición en la lista (`itemAt`), que no cambia.

// Textos del contrato de interfaz de US-006.
export const SAVE_FAILURE = 'No se pudo guardar la tarea. Intentar de nuevo.';
export const SAVED_ANNOUNCEMENT = 'Tarea guardada';

/** El elemento de la lista en la posición `index` (0 = el de arriba). */
export function itemAt(page: Page, index: number): Locator {
  return taskItems(page).nth(index);
}
export function editButton(item: Locator): Locator {
  return item.getByRole('button', { name: 'Editar', exact: true });
}
export function editField(item: Locator): Locator {
  return item.getByRole('textbox', { name: 'Texto de la tarea', exact: true });
}
export function saveButton(item: Locator): Locator {
  return item.getByRole('button', { name: 'Guardar', exact: true });
}
export function cancelButton(item: Locator): Locator {
  return item.getByRole('button', { name: 'Cancelar', exact: true });
}

export function taskPath(id: number): string {
  return `${TASKS_PATH}/${id}`;
}

function isTaskPatch(url: string, method: string): boolean {
  return /^\/api\/tasks\/\d+$/.test(new URL(url).pathname) && method === 'PATCH';
}

/**
 * Parte de una cuenta nueva con las tareas indicadas ya guardadas y la pantalla lista. Devuelve lo
 * guardado en el orden en que se crearon; en la lista se ven al revés (la última arriba).
 */
export async function enterWithTasks(page: Page, texts: string[]): Promise<Task[]> {
  await createAccount();
  await page.goto('/');
  await expect(loginHeading(page)).toBeVisible();
  await signIn(page, USERNAME, PASSWORD);
  const saved: Task[] = [];
  for (const text of texts) saved.push(await apiCreateTask(page.request, text));
  await page.reload();
  await expect(sessionText(page)).toBeVisible();
  await expect(taskItems(page)).toHaveCount(texts.length);
  return saved;
}

/** Pulsa «Editar» en el elemento y espera a ver su campo. */
export async function openEdit(item: Locator): Promise<void> {
  // La espera con `expect` usa el plazo corto de RED; un clic sin ancla esperaría el de la prueba.
  await expect(editButton(item)).toBeVisible();
  await editButton(item).click();
  await expect(editField(item)).toBeVisible();
}

/** La respuesta del próximo `PATCH /api/tasks/{id}`. Crear la promesa antes de pulsar. */
export function waitForPatch(page: Page): Promise<Response> {
  return page.waitForResponse((r) => isTaskPatch(r.url(), r.request().method()));
}

/** Pulsa «Guardar» en el elemento y devuelve la respuesta del PATCH. */
export async function pressSave(page: Page, item: Locator): Promise<Response> {
  await expect(saveButton(item)).toBeVisible();
  const response = waitForPatch(page);
  await saveButton(item).click();
  return response;
}

/** Cuenta los `PATCH /api/tasks/{id}` que sale de la pantalla desde ahora. */
export function trackPatches(page: Page): () => number {
  let count = 0;
  page.on('request', (request) => {
    if (isTaskPatch(request.url(), request.method())) count += 1;
  });
  return () => count;
}

export type PatchMode = 'pass' | 'fail500' | 'abort';

/**
 * Intercepta solo `PATCH /api/tasks/{id}`: con `fail500` responde 500, con `abort` corta la
 * conexión y con `pass` deja pasar la petición. Devuelve la función que cambia el modo.
 */
export async function interceptPatch(
  page: Page,
  initial: PatchMode,
): Promise<(mode: PatchMode) => void> {
  let mode: PatchMode = initial;
  await page.route(/\/api\/tasks\/\d+$/, (route) => {
    if (route.request().method() !== 'PATCH' || mode === 'pass') return route.fallback();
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

/** La fecha de un elemento de la lista: su texto y su atributo `datetime`. */
export async function dateOf(item: Locator): Promise<{ label: string; datetime: string | null }> {
  await expect(createdTime(item)).toHaveCount(1);
  return {
    label: (await createdTime(item).innerText()).trim(),
    datetime: await createdTime(item).getAttribute('datetime'),
  };
}

/**
 * Empieza a anotar, desde ahora, cada vez que una región `aria-live="polite"` pasa a decir
 * «Tarea guardada» (un lector de pantalla lo anuncia aunque el texto se quite enseguida), con el
 * `role` que tenía esa región. Debe llamarse con la pantalla ya cargada.
 */
export async function watchSavedAnnouncement(page: Page): Promise<void> {
  await page.evaluate((text) => {
    const store = window as unknown as { __savedRoles?: string[] };
    store.__savedRoles = [];
    const scan = () => {
      for (const region of document.querySelectorAll('[aria-live="polite"]')) {
        if ((region.textContent ?? '').includes(text)) {
          store.__savedRoles!.push(region.getAttribute('role') ?? '');
        }
      }
    };
    new MutationObserver(scan).observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    });
    scan();
  }, SAVED_ANNOUNCEMENT);
}

/** Los `role` de las regiones que anunciaron «Tarea guardada» desde `watchSavedAnnouncement`. */
export async function savedAnnouncementRoles(page: Page): Promise<string[]> {
  return page.evaluate(
    () => (window as unknown as { __savedRoles?: string[] }).__savedRoles ?? [],
  );
}

/** Edita por la API (`PATCH /api/tasks/{id}`) con la sesión del cliente. */
export async function apiUpdateTask(
  api: APIRequestContext,
  id: number,
  data: unknown,
): Promise<APIResponse> {
  return api.patch(taskPath(id), { data });
}

/** Las tareas guardadas, completas y en el orden de la lista (GET /api/tasks con sesión). */
export async function apiTaskList(api: APIRequestContext): Promise<Task[]> {
  const response = await api.get(TASKS_PATH);
  expect(response.status()).toBe(200);
  return (await response.json()).tasks as Task[];
}
