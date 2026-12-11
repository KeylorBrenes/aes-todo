import { test, expect } from '../fixtures/app';
import { expectTimer } from '../support/clock';
import { expireSessions, taskDeletedAt } from '../support/database';
import {
  NOTICE_MS,
  deletedText,
  expectNoticeStillB,
  expectPendingTexts,
  undoDelete,
  undoInProgressThenDeleteOther,
  waitForRestore,
} from '../support/delete';
import { PASSWORD, USERNAME, loginHeading, signIn } from '../support/session';
import { itemOf, taskItems, uniqueText } from '../support/tasks';

// BUG-012: con la tarea A eliminada y su «Deshacer» en curso («Deshaciendo…», hasta tres intentos), si el
// dueño elimina la tarea B antes de que termine, el aviso «Tarea eliminada.» pasa a B. Cuando el servidor
// recupera A, A debe volver a su lugar en la lista sin recargar, y el aviso sigue siendo el de B (con su
// «Deshacer», sus 8 s y el foco donde estaba, D-03). Si deshacer A falla tras los tres intentos, A sigue
// eliminada y no se lee ningún mensaje; si la sesión venció, la app vuelve a la pantalla de entrar (D-04).
//
// Solo se usa el contrato de interfaz de US-007 (specs/US-007/plan.md): la ruta POST /api/tasks/{id}/restore,
// el botón «Eliminar» del `listitem`, el diálogo, el aviso con «Deshacer» / «Deshaciendo…» y los avisos de
// fallo. Cada prueba arranca su propio servidor con una base vacía, crea sus tareas con texto único y
// nunca compara totales. Los reintentos y los 8 s del aviso se comprueban con el reloj simulado.

test(
  'BUG-012 si A se recupera (respuesta retenida) cuando el aviso ya es de B, A vuelve a su lugar en la lista sin recargar y el aviso sigue siendo el de B, con el foco y sus 8 s; al recargar A sigue y B sigue eliminada',
  { tag: ['@BUG-012'] },
  async ({ page, app }) => {
    const scene = await undoInProgressThenDeleteOther(page, app.dbPath, ['hold']);
    const { a, b, kept, net } = scene;
    // La espera de 8 s del aviso de B está programada (ancla positiva) y se cuenta desde ahí.
    await expectTimer(page, NOTICE_MS);

    // El servidor recupera A.
    const restored = waitForRestore(page, a.id);
    net.release();
    expect(((await (await restored).json()) as { deletedAt: unknown }).deletedAt).toBeNull();
    expect(net.attempts()).toBe(1);

    // A vuelve en silencio a su lugar (antes de la que no se tocó), sin recargar.
    await expectPendingTexts(page, [a.text, kept]);
    expect(taskDeletedAt(app.dbPath, a.id)).toBeNull();
    // El aviso sigue siendo el de B, sin ningún texto nuevo ni aviso de error.
    await expectNoticeStillB(page, scene);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.getByText('Tarea recuperada.')).toHaveCount(0);

    // Los 8 s de B no cambian: siguen contando desde su eliminación (no pasó tiempo simulado).
    await page.clock.runFor(NOTICE_MS - 1);
    await expect(undoDelete(page)).toHaveAccessibleName(`Deshacer eliminación: ${b.text}`);
    await expect(deletedText(page)).toBeVisible();
    await page.clock.runFor(1);
    await expect(deletedText(page)).toHaveCount(0);
    await expect(undoDelete(page)).toHaveCount(0);
    // Con el aviso ya vencido, A sigue en la lista (ancla positiva) y B sigue eliminada.
    await expectPendingTexts(page, [a.text, kept]);
    expect(taskDeletedAt(app.dbPath, b.id)).not.toBeNull();

    await page.clock.resume();
    await page.reload();
    await expectPendingTexts(page, [a.text, kept]);
    await expect(itemOf(page, b.text)).toHaveCount(0);
    expect(taskDeletedAt(app.dbPath, a.id)).toBeNull();
    expect(taskDeletedAt(app.dbPath, b.id)).not.toBeNull();
  },
);

test(
  'BUG-012 si el primer intento de deshacer A falla y el reintento la recupera cuando el aviso ya es de B, A vuelve a su lugar en la lista sin recargar y el aviso sigue siendo el de B; al recargar A sigue y B sigue eliminada',
  { tag: ['@BUG-012'] },
  async ({ page, app }) => {
    const scene = await undoInProgressThenDeleteOther(page, app.dbPath, ['abort', 'pass']);
    const { a, b, kept, net } = scene;
    // El reintento de A sigue pendiente (a 1 s) y A todavía no está en la lista.
    expect(net.attempts()).toBe(1);

    const restored = waitForRestore(page, a.id);
    await page.clock.runFor(1000);
    expect(((await (await restored).json()) as { deletedAt: unknown }).deletedAt).toBeNull();
    expect(net.attempts()).toBe(2);

    await expectPendingTexts(page, [a.text, kept]);
    expect(taskDeletedAt(app.dbPath, a.id)).toBeNull();
    await expectNoticeStillB(page, scene);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.getByText('Tarea recuperada.')).toHaveCount(0);

    await page.clock.resume();
    await page.reload();
    await expectPendingTexts(page, [a.text, kept]);
    await expect(itemOf(page, b.text)).toHaveCount(0);
    expect(taskDeletedAt(app.dbPath, a.id)).toBeNull();
    expect(taskDeletedAt(app.dbPath, b.id)).not.toBeNull();
  },
);

test(
  'BUG-012 si la sesión venció cuando se responde el deshacer de A con el aviso ya en B, la app vuelve a la pantalla de entrar sin mensajes y, al entrar de nuevo, A y B siguen eliminadas',
  { tag: ['@BUG-012'] },
  async ({ page, app }) => {
    const { a, b, kept, net } = await undoInProgressThenDeleteOther(page, app.dbPath, ['hold']);

    // La sesión vence en la base de la prueba; la pantalla todavía no lo sabe.
    expireSessions(app.dbPath);
    net.release();

    await expect(loginHeading(page)).toBeVisible();
    // Ausencias, después del ancla positiva (la pantalla de entrar).
    await expect(taskItems(page)).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(undoDelete(page)).toHaveCount(0);
    await expect(deletedText(page)).toHaveCount(0);
    await expect(page.getByText(kept)).toHaveCount(0);
    expect(net.attempts()).toBe(1);

    // Sin reintentos por su cuenta, aunque pase el tiempo.
    await page.clock.runFor(10_000);
    await net.settle();
    expect(net.attempts()).toBe(1);
    await expect(loginHeading(page)).toBeVisible();

    // Al entrar de nuevo, A y B siguen eliminadas (ancla positiva: la que no se tocó sigue en la lista).
    await page.clock.resume();
    await signIn(page, USERNAME, PASSWORD);
    await expectPendingTexts(page, [kept]);
    await expect(itemOf(page, a.text)).toHaveCount(0);
    await expect(itemOf(page, b.text)).toHaveCount(0);
    expect(taskDeletedAt(app.dbPath, a.id)).not.toBeNull();
    expect(taskDeletedAt(app.dbPath, b.id)).not.toBeNull();
  },
);
