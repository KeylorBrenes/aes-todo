import { test, expect } from '../fixtures/app';
import { ISO_UTC_MS } from '../support/dates';
import { apiLogin, createAccount } from '../support/session';
import { startPath } from '../support/start';
import { TASKS_PATH, apiCreateTask, apiTaskList, uniqueText } from '../support/tasks';

// BUG-009: la dirección de una tarea solo vale con su número escrito en la forma decimal de siempre
// (`[1-9][0-9]*`: sin signo y sin ceros a la izquierda). Con `+2`, `002` o `02` la tarea no existe:
// 404 `not_found` («La tarea no existe») al iniciarla (`POST /api/tasks/{id}/start`) y al cambiar su
// texto (`PATCH /api/tasks/{id}`), y la tarea con ese número no cambia.
//
// Solo se usa el contrato de las rutas de US-008 y US-006 (códigos y forma del error), por la API.
// Cada prueba arranca su propio servidor con una base vacía (fixtures/app.ts), crea su cuenta y sus
// tareas con un texto único, y nunca compara totales.

const NOT_FOUND_MESSAGE = 'La tarea no existe';

/** Las formas mal escritas del número `id`: con signo `+`, con ceros a la izquierda, o ambos. */
function misspelled(id: number): string[] {
  return [`+${id}`, `0${id}`, `00${id}`, `+0${id}`];
}

test(
  'BUG-009 iniciar una tarea con su número escrito con signo «+» o con ceros a la izquierda responde 404 not_found («La tarea no existe») y la tarea no se inicia; con el número bien escrito se inicia',
  { tag: ['@BUG-009'] },
  async () => {
    await createAccount();
    const api = await apiLogin();
    try {
      const first = await apiCreateTask(api, uniqueText('BUG-009 inicio primera'));
      const target = await apiCreateTask(api, uniqueText('BUG-009 inicio segunda'));
      const before = await apiTaskList(api);

      for (const raw of misspelled(target.id)) {
        const response = await api.post(startPath(raw));
        expect(response.status(), `POST /api/tasks/${raw}/start`).toBe(404);
        const body = await response.json();
        expect(body.error.code, `POST /api/tasks/${raw}/start`).toBe('not_found');
        expect(body.error.message, `POST /api/tasks/${raw}/start`).toBe(NOT_FOUND_MESSAGE);
      }

      // Después de las respuestas: ninguna tarea cambió y la segunda sigue sin iniciar.
      const unchanged = await apiTaskList(api);
      expect(unchanged).toEqual(before);
      expect(unchanged.find((task) => task.id === target.id)?.startedAt).toBeNull();
      expect(unchanged.find((task) => task.id === first.id)?.startedAt).toBeNull();

      // Con el número bien escrito sigue funcionando como hoy.
      const ok = await api.post(startPath(target.id));
      expect(ok.status()).toBe(200);
      const started = await ok.json();
      expect(started.id).toBe(target.id);
      expect(String(started.startedAt)).toMatch(ISO_UTC_MS);
    } finally {
      await api.dispose();
    }
  },
);

test(
  'BUG-009 cambiar el texto de una tarea con su número escrito con signo «+» o con ceros a la izquierda responde 404 not_found («La tarea no existe») y el texto no cambia; con el número bien escrito se cambia',
  { tag: ['@BUG-009'] },
  async () => {
    await createAccount();
    const api = await apiLogin();
    try {
      const first = await apiCreateTask(api, uniqueText('BUG-009 texto primera'));
      const target = await apiCreateTask(api, uniqueText('BUG-009 texto segunda'));
      const before = await apiTaskList(api);

      for (const raw of misspelled(target.id)) {
        const response = await api.patch(`${TASKS_PATH}/${raw}`, {
          data: { text: uniqueText('BUG-009 otro') },
        });
        expect(response.status(), `PATCH /api/tasks/${raw}`).toBe(404);
        const body = await response.json();
        expect(body.error.code, `PATCH /api/tasks/${raw}`).toBe('not_found');
        expect(body.error.message, `PATCH /api/tasks/${raw}`).toBe(NOT_FOUND_MESSAGE);
      }

      // Después de las respuestas: ningún texto cambió.
      const unchanged = await apiTaskList(api);
      expect(unchanged).toEqual(before);
      expect(unchanged.find((task) => task.id === target.id)?.text).toBe(target.text);
      expect(unchanged.find((task) => task.id === first.id)?.text).toBe(first.text);

      // Con el número bien escrito sigue funcionando como hoy.
      const newText = uniqueText('BUG-009 texto nuevo');
      const ok = await api.patch(`${TASKS_PATH}/${target.id}`, { data: { text: newText } });
      expect(ok.status()).toBe(200);
      const after = await apiTaskList(api);
      expect(after.find((task) => task.id === target.id)?.text).toBe(newText);
      expect(after.find((task) => task.id === first.id)?.text).toBe(first.text);
    } finally {
      await api.dispose();
    }
  },
);
