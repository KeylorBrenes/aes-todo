import { test, expect } from '../fixtures/app';
import { breakSessionTable } from '../support/database';
import { SESSION_PATH, apiLogin, createAccount } from '../support/session';

// Pruebas de aceptación del lote ST-002. BUG-004 y BUG-005 se comprueban con comandos de
// verificación (specs/ST-002/*.verify); aquí solo BUG-006, que necesita un servidor en marcha.
// Hablan con el servidor solo por su contrato: DELETE /api/session con la cookie de sesión,
// el registro por su salida estándar y la tabla `session` del archivo SQLite de la prueba.

test(
  'BUG-006 si la base falla al cerrar la sesión, el registro dice «no se pudo cerrar la sesión» y no «no se pudo consultar la sesión», y la respuesta sigue siendo 503 database_unavailable',
  { tag: ['@ST-002', '@BUG-006'] },
  async ({ app }) => {
    await createAccount();
    const api = await apiLogin();
    try {
      // Con la sesión ya iniciada, la base falla desde fuera.
      breakSessionTable(app.dbPath);

      const response = await api.delete(SESSION_PATH);
      // La respuesta no cambia.
      expect(response.status()).toBe(503);
      expect((await response.json()).error.code).toBe('database_unavailable');

      // Ancla positiva: el registro dice qué operación falló. Después, la ausencia del otro mensaje.
      await expect.poll(() => app.logs()).toContain('no se pudo cerrar la sesión');
      expect(app.logs()).not.toContain('no se pudo consultar la sesión');
    } finally {
      await api.dispose();
    }
  },
);
