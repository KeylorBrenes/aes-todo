# TASK-001 — El servidor manda una tarea a la papelera y la saca de ella, y la lista y las demás acciones ya no la ven

- **Historia:** US-007
- **Track:** T2
- **Estado:** Ready
- **Agente asignado:** programmer
- **Nivel de modelo:** `claude:sonnet` (D-05 de US-007)
- **Datos que ve el rol:** solo código
- **Depende de:** none
- **Riesgo:** Medio (cambia las consultas de todas las acciones sobre una tarea)
- **Ciclos FAIL acumulados:** 0 / 3

## Objetivo y resultado esperado
`POST /api/tasks/{id}/delete` y `POST /api/tasks/{id}/restore` existen como dice el contrato de `plan.md`; `GET /api/tasks` no entrega las eliminadas; `PATCH`, `start`, `complete` y `unstart` responden 404 con una tarea eliminada. Ninguna fila se borra.

## Alcance
Migración `deleted_at`, el campo en el dominio, el almacén y el cuerpo JSON (`deletedAt`), las dos rutas nuevas y el filtro `deleted_at IS NULL` en las consultas existentes.

## Fuera de alcance
- La web (TASK-002 y TASK-003).
- Borrar filas (`DELETE FROM task`): solo US-017.
- Una ruta para listar la papelera (US-015) o un parámetro `?deleted=true` en `GET /api/tasks`.
- Un `DELETE /api/tasks/{id}`: la acción es `POST …/delete`, como las demás acciones, para que la web la pida con `runTaskAction`.
- Un error nuevo (`task_deleted` o 410): una tarea eliminada es, para las demás acciones, una tarea que no existe (404 `not_found`, el de `task_not_found`).

## Criterios que pone en verde
`none`: pone en verde las pruebas del servidor de esta nota.

## Nota de diseño

### Piezas
| Pieza | Nueva o existente | Responsabilidad |
|---|---|---|
| `src/server/migrations/<AAAAMMDDHHMMSS>_task_deleted_at.sql` | nueva | `ALTER TABLE task ADD COLUMN deleted_at TEXT;` (hora UTC real al crearla, `ci/stack.sh` la comprueba) |
| `domain::task::Task.deleted_at: Option<String>` | existente | El instante de eliminación en ISO 8601 UTC tal como lo guarda la base, o `None` |
| `store::task::TaskRow` y `task_of` | existentes | La fila con su sexta columna |
| `store::task::delete(pool, id)` | nueva | `UPDATE task SET deleted_at = COALESCE(deleted_at, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) WHERE id = ? RETURNING …` → `Option<Task>` |
| `store::task::restore(pool, id)` | nueva | `UPDATE task SET deleted_at = NULL WHERE id = ? RETURNING …` → `Option<Task>` |
| `store::task::list` | existente | Agrega `WHERE deleted_at IS NULL` (el orden no cambia) |
| `store::task::{update, start, complete, unstart}` | existentes | Agregan `AND deleted_at IS NULL` al `WHERE`: con una eliminada devuelven `None` |
| `http::tasks::TaskBody.deleted_at` | existente | Se serializa como `deletedAt` (`null` o la cadena) |
| `http::tasks::delete_task` y `restore_task` | nuevas | Como `start_task`: `task_id(&raw)?`, el almacén, `database_unavailable` con su propio mensaje de registro («no se pudo eliminar la tarea», «no se pudo restaurar la tarea»), `None` → `task_not_found()` |
| `http::mod` | existente | `.route("/tasks/{id}/delete", post(tasks::delete_task))` y `.route("/tasks/{id}/restore", post(tasks::restore_task))` |

**Patrón:** ninguno nuevo. Acción idempotente en una sola sentencia (catálogo, US-008) y `task_id` para el `{id}` (catálogo, US-006).

### Lo que no se hace
- No se crea un tipo `DeletedTask` ni un estado enumerado: `deleted_at` es una fecha opcional, como `started_at` y `completed_at`.
- `restore` no comprueba nada más que la existencia: una tarea no eliminada responde 200 sin cambios.
- No se cambia `task_id`, `ApiError` ni los fallbacks de `http::mod`.
- No se agrega un índice sobre `deleted_at`: una sola cuenta, pocas filas.
- No se toca `create`: una tarea nueva nace con `deleted_at` en `NULL` (columna sin valor por defecto).

### Bordes de la API
| Petición | Respuesta |
|---|---|
| `GET /api/tasks/1/delete` o `…/restore` (u otro método) | 405 uniforme (`api_method_not_allowed`, ya existe) |
| `POST /api/tasks/1/delete/` (barra final) | 404 `not_found` del fallback de `/api` (como `…/start/` hoy) |
| `POST /api/tasks/+1/delete`, `/0/`, `/abc/` | 404 «La tarea no existe» (`task_id`) |
| Sin sesión | 401 (`SignedIn`), antes de leer el `id` |
| Base caída | 503 `database_unavailable` |
| Con cuerpo (aunque no sea JSON) | Se ignora |

### Pruebas técnicas (nuevo `src/server/tests/task_delete.rs`)
| Caso | Comprueba |
|---|---|
| Eliminar una tarea | 200 con los 6 campos, `deletedAt` con la forma de fecha (`shape`), los demás iguales; la fila sigue en la base |
| Eliminar dos veces | La segunda responde 200 con el mismo `deletedAt` |
| Eliminar una iniciada y una completada | Conservan `startedAt` y `completedAt` |
| Lista | No trae la eliminada; trae las demás en el mismo orden |
| Restaurar | 200 con `deletedAt: null` y los demás campos como antes de eliminar; vuelve a la lista en su lugar |
| Restaurar una no eliminada | 200 sin cambios |
| `PATCH`, `start`, `complete`, `unstart` sobre una eliminada | 404 `not_found` y la fila no cambia (`stored_dates` y el texto) |
| Eliminar y restaurar un `id` que no existe, o con forma inválida | 404 |
| Sin sesión | 401 en las dos rutas |
| `GET` a las dos rutas | 405 |

Usa `common::task_action` (ya existe) para las dos rutas, y `common::stored_dates`, que esta tarea amplía con `deleted_at`.

## Mapa de pruebas afectadas
| Archivo | ¿Cambia? | Por qué |
|---|---|---|
| `src/server/tests/tasks.rs` | Sí | `len() == 5` pasa a 6 y se comprueba `deletedAt: null` en lo que crea y lista |
| `src/server/tests/task_start.rs`, `task_complete.rs`, `task_unstart.rs` | Sí | `len() == 5` pasa a 6 y `deletedAt: null` |
| `src/server/tests/common/mod.rs` | Sí | `StoredDates` con `deleted_at` |
| `src/server/src/domain/task.rs` (pruebas en el archivo) | No | Solo `TaskText` |

## Superficie de cambio (`TASK-001.scope`)
Ver el archivo.

## Presupuesto
- **Presupuesto de producción:** 90 (migración 1, dominio 3, almacén 35, HTTP 45, rutas 2)
- **Presupuesto de pruebas:** 230 (nuevo archivo ~200, los cinco existentes ~30)

## Plan de commits
1. `feat(US-007): deleted_at en la tarea y en su JSON` — migración, dominio, almacén (`task_of`), `TaskBody`, y los cinco archivos de pruebas existentes (6 campos). Compila y pasa solo.
2. `feat(US-007): eliminar y restaurar una tarea` — `delete`, `restore`, sus rutas y `task_delete.rs` sin los casos de la lista ni de las demás acciones.
3. `feat(US-007): la lista y las demás acciones no ven una tarea eliminada` — los filtros y sus casos.

## Comandos de validación
```
cargo test --manifest-path src/server/Cargo.toml --test task_delete
bash ci/validate.sh
```

## Condición de terminado
`bash ci/validate.sh` en verde y el guardián sin hallazgos con `TASK-001.scope`.

## Informe de ejecución
