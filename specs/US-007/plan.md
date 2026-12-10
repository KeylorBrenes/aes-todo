# Plan técnico — US-007

[Para los agentes (03 §1.2). Se elimina en el cierre.]

- **Historia:** [US-007](US-007.md)
- **Resumen estructural usado:** lectura de `src/server/src/` y `src/web/src/` en `58228d0`

## Contrato de interfaz

### API
| Ruta | Definición |
|---|---|
| `POST /api/tasks/{id}/delete` | Sin cuerpo (si trae uno, se ignora). Pone `deleted_at` con la hora de la base si estaba en `NULL` y responde **200** con la tarea (`{"id":7,"text":"…","createdAt":"…","startedAt":…,"completedAt":…,"deletedAt":"2026-12-10T15:04:05.123Z"}`). Si ya estaba eliminada, **200** con la tarea como está: su `deletedAt` no cambia (AC-11). No toca ningún otro campo. **404** `not_found` si no hay tarea con ese `id`, también si `id` no tiene la forma de `task_id`. **401** sin sesión. **503** `database_unavailable` si la base no responde. Otro método → **405** uniforme |
| `POST /api/tasks/{id}/restore` | Sin cuerpo. Pone `deleted_at` en `NULL` y responde **200** con la tarea (`"deletedAt":null`), con todos sus demás campos como estaban. Si no estaba eliminada, **200** sin cambios. Mismos 404, 401, 503 y 405. US-016 la usará tal cual |
| `GET /api/tasks` | Igual que hoy, sin las tareas con `deleted_at` no nulo. Cada tarea trae `"deletedAt":null` |
| `PATCH /api/tasks/{id}`, `POST /api/tasks/{id}/start`, `…/complete`, `…/unstart` | Con una tarea eliminada responden **404** `not_found` y no la cambian: una tarea en la papelera no se edita ni cambia de estado hasta que se restaura |

Cada acción es **una sola sentencia** (como `start`, `complete` y `unstart`), con `COALESCE` en `delete` para que dos eliminaciones a la vez no cambien la hora. Ninguna ruta borra filas (`docs/architecture.md`: solo US-017).

### Datos
- Migración nueva `AAAAMMDDHHMMSS_task_deleted_at.sql` (UTC): `ALTER TABLE task ADD COLUMN deleted_at TEXT;`. Las tareas que ya existen quedan sin eliminar.

### Pantalla
| Elemento | Definición |
|---|---|
| Botón «Eliminar» | En **toda** tarea, pendiente o completada, en `.task-actions`, al final de las acciones: `button` `type="button"` `secondary-button` (nunca `--danger`, D-03), texto «Eliminar», `aria-label` «Eliminar: <texto>». También mientras la tarea está en edición, después de «Guardar» y «Cancelar» (AC-10) |
| Diálogo de confirmación | El patrón de `UndoStartDialog` (catálogo de diseño, US-027): `<dialog>` nativo con `showModal()`, `aria-labelledby` a su `h2`. Título: «¿Eliminar la tarea?»; texto: «La tarea irá a la papelera.»; botones, en este orden: «Cancelar» (`secondary-button`) y «Eliminar» (`action-button`). Foco inicial en «Cancelar» (D-08). «Cancelar» o Escape: se cierra sin petición y el foco vuelve al «Eliminar» de la tarea. «Eliminar»: empieza el intento con el diálogo **abierto**: su botón dice «Eliminando…» con `aria-disabled="true"` y un segundo clic no hace nada; al terminar, el diálogo se cierra. Nombre accesible: `getByRole('dialog', { name: '¿Eliminar la tarea?' })` |
| Lista tras eliminar | La tarjeta sale de su lista (pendientes o «Completadas»); las demás no se mueven. Si no quedan pendientes, «No hay tareas pendientes.»; si no quedan completadas, desaparece la sección |
| Fallo al eliminar | Tras el tercer intento fallido, o con una respuesta que no se reintenta: el diálogo se cierra, la tarea sigue en su lugar y dentro de su `listitem` se lee `<p role="alert" className="task-alert">` «No se pudo eliminar la tarea. Intentar de nuevo.»; el foco vuelve a su «Eliminar». El aviso se quita al confirmar otra vez |
| Aviso «Tarea eliminada.» | Uno solo para la app, fijo abajo y centrado en la columna (máx. 640 px, margen de 16 px a los lados en el celular), por encima del contenido, sin tapar el último elemento de la lista (la página deja sitio abajo mientras se ve). Texto «Tarea eliminada.» y un botón «Deshacer» (`secondary-button`, `aria-label` «Deshacer eliminación: <texto>», que no empieza igual que «Deshacer inicio: …»). Dura 8000 ms desde que aparece, medidos con `setTimeout`. Eliminar otra tarea lo reemplaza y vuelve a contar 8000 ms. «Tarea eliminada.» se anuncia en una región `aria-live="polite"` montada desde el principio (patrón de US-025), no con un `role="status"` nuevo |
| Deshacer | «Deshacer» pide `restore`. Mientras tanto, «Deshaciendo…» con `aria-disabled="true"`, y el aviso no vence. Si va bien: el aviso desaparece, la tarea vuelve a su lugar (pendientes en el orden de `tasks`; completadas por `completedAt`, como hoy) con lo que respondió el servidor y el foco pasa a su «Eliminar». Si falla: en el aviso se lee `role="alert"` «No se pudo deshacer. Intentar de nuevo.», «Deshacer» vuelve a estar disponible y el aviso cuenta otros 8000 ms (D-09); el aviso de error se quita al volver a pulsar |
| Foco | Al eliminar bien, a «Deshacer» (D-04); si otra eliminación reemplaza el aviso, al «Deshacer» del aviso nuevo. Cuando el aviso vence con el foco dentro: al botón «Eliminar» (`#task-<id>-delete`) de la tarea que quedó en el lugar de la eliminada en su sección; si era la última, al de la anterior; si la lista quedó vacía, al campo para agregar tarea (`#new-task`) (D-10). Si el foco ya estaba en otro sitio cuando el aviso vence, no se mueve |

Reintentos: los de `runTaskAction` (`src/web/src/api/taskAction.ts`), con `'delete'` y `'restore'` como acciones nuevas: hasta 3 intentos, esperas de 1000 y 2000 ms, solo tras red o 5xx; 401 → sesión perdida, sin reintentar; otra respuesta, o un 200 cuyo cuerpo no es una tarea con `deletedAt !== null` (`delete`) o `deletedAt === null` (`restore`), → fallo sin reintentar.

Sesión perdida: como en US-008. Lo que estaba en edición en la tarea no se conserva si la tarea se eliminó; si la eliminación no llegó, se conserva como hoy (D-02 de US-006).

### Restricciones para las pruebas
- Reloj: el del navegador con `page.clock` para las esperas de 1 s y 2 s y los 8 s del aviso (perfil, «Reloj»).
- Estado inicial por la API o la base de la prueba (`tests/acceptance/support/database.ts`): tareas iniciadas y completadas, y una tarea ya eliminada (AC-11: se elimina por la API después de cargar la pantalla).
- AC-01, AC-03, AC-04: además de la pantalla y la recarga, la base: la fila sigue existiendo con `deleted_at` no nulo (eliminada) o nulo (recuperada), y con sus otros campos iguales.
- AC-06 a AC-08: se hace fallar `POST /api/tasks/*/delete` o `…/restore` con `page.route` (abortar o 503) en los intentos que toque, y se cuentan las peticiones.
- AC-09: se vence la sesión en la base (como en US-008) y se comprueba que hubo un solo intento.
- AC-02: ninguna petición a `delete` tras cancelar (se cuentan).
- **Nombres exactos:** «Deshacer» y «Deshacer inicio» empiezan igual, y «Eliminar» es a la vez el botón de la tarjeta y el del diálogo. Los localizadores usan `exact: true` o se acotan al `dialog`, al `listitem` o al aviso.
- Cada ausencia (la tarea, el aviso, el diálogo, la sección), tras un ancla positiva.
- **Pruebas de otras historias** (US-005, US-006, US-008, US-009, US-027 y las que localizan botones o leen el texto completo de un `listitem`): con «Eliminar» en todas las tarjetas, un ayudante que busca «el único botón», cuenta botones o compara el texto entero de la tarjeta fallaría (FL-US-006-1). QA lo deja neutral **en este PR**: verde hoy y después. Nada de lo nuevo se comprueba en sus suites.

## Corte vertical
- **Migración:** `task.deleted_at`.
- **Servidor:** `deleted_at` en `Task` y en las filas, las rutas `delete` y `restore`, la lista sin eliminadas, y las demás acciones con 404 para una tarea eliminada.
- **Web:** `deleteTask` y `restoreTask` sobre `runTaskAction`, «Eliminar», el diálogo, el aviso con «Deshacer», los fallos, el foco, los textos y los estilos.

## Tareas (3 como máximo, 04 §3)
| ID | Resultado | Criterios que pone en verde | Depende de (04 §5) | Presupuesto de producción | Superficie | Agente | Nivel de modelo |
|---|---|---|---|---|---|---|---|
| TASK-001 | El servidor manda una tarea a la papelera y la saca de ella, y la lista y las demás acciones ya no la ven | ninguno (pruebas del servidor de su nota) | none | 90 | `TASK-001.scope` | programmer | `claude:sonnet` (D-05) |
| TASK-002 | El dueño elimina una tarea con «Eliminar» y su confirmación; si falla, la app reintenta y avisa | AC-01, AC-02, AC-05, AC-06, AC-07, AC-09, AC-11 | TASK-001 (contract) | 170 | `TASK-002.scope` | programmer | `claude:sonnet` (D-05) |
| TASK-003 | El dueño recupera la última tarea eliminada con «Deshacer», y el foco sigue al aviso | Elemento completo (AC-03, AC-04, AC-08, AC-10, AC-12 y el resto) | TASK-002 | 170 | `TASK-003.scope` | programmer | `claude:sonnet` (D-05) |

Los presupuestos y las superficies los afinan las notas de diseño. TASK-002 deja el foco, al eliminar bien, en la tarea que quedó en su lugar (D-10); TASK-003 lo pasa a «Deshacer» (D-04) y usa D-10 al vencer el aviso.

**Criterios que verifican el harness:** ninguno.

## Riesgos técnicos y preguntas abiertas
- Segundo diálogo de confirmación: el catálogo de diseño pospuso un componente genérico «hasta el segundo diálogo». Lo decide la nota de TASK-002 (extraerlo en un commit `struct:` o un segundo componente concreto).
- El aviso fijo abajo no debe tapar el último elemento ni el campo de agregar en un celular de 360 px (AC-12).
- `<dialog>` con `showModal()` en jsdom: `stubDialog()` de `src/web/src/test/dialog.ts`.

## Para consolidar en el cierre
- Catálogo de diseño: borrado lógico con `deleted_at` y 404 para las demás acciones, el aviso con deshacer (primero de la app), el foco al vencer, y el segundo diálogo.
- `docs/feature-map.md`: fila «Eliminar una tarea (y deshacer)».
- `docs/architecture.md`: la papelera es `task.deleted_at`. ADR: ninguno nuevo.
