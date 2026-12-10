# TASK-001 — El servidor deshace el inicio de una tarea sin completar y rechaza el de una completada

- **Historia:** US-027
- **Track:** T2
- **Estado:** Ready
- **Agente asignado:** programmer
- **Nivel de modelo:** claude:sonnet — solo Claude, por decisión del humano (D-04)
- **Datos que ve el rol:** solo código
- **Riesgo:** Bajo
- **Depende de:** none
- **Presupuesto de producción:** 70 líneas
- **Test budget:** 240
- **Ciclos FAIL acumulados:** 0 / 3

## Objetivo y resultado esperado
`POST /api/tasks/{id}/unstart` borra la hora de inicio de una tarea sin completar; con una tarea completada responde 409 `task_completed` sin cambiarla.

## Alcance
La función de la base `unstart`, el error `task_completed`, la ruta y sus pruebas del servidor.

## Fuera de alcance
- La web entera: TASK-002.
- Migraciones: `task.started_at` ya admite `NULL`.
- Cambiar `start`, `complete` o `task_id`.
- Reabrir (US-014), eliminar (US-007).

## Criterios que pone en verde
Ninguno (`TASK-001.criteria`: `none`). Pone en verde las pruebas del servidor de esta nota; los criterios los pone en verde TASK-002.

## Contexto técnico
Contrato: `specs/US-027/plan.md` (API). Catálogo: «Acción idempotente en una sola sentencia» (US-008) y «Una acción con marca de tiempo condiciona a otra en la misma sentencia» (US-009, `CASE WHEN completed_at IS NULL …`).

## Superficie de cambio
Publicada en `specs/US-027/TASK-001.scope`.

## Restricciones y permisos
Sin dependencias nuevas.

## Nota de diseño

### Piezas
| Pieza | Nueva o existente | Responsabilidad (una) |
|---|---|---|
| `store/task.rs`, `unstart(pool, id: i64) -> Result<Option<Task>, sqlx::Error>` | Nueva | Una sola sentencia: `UPDATE task SET started_at = CASE WHEN completed_at IS NULL THEN NULL ELSE started_at END WHERE id = ? RETURNING id, text, created_at, started_at, completed_at`, `fetch_optional`. Devuelve la tarea como quedó; `None` si no existe. Su comentario dice que una tarea completada se devuelve sin cambiar, y que por ser una sola sentencia un completado a la vez no puede quedar sin inicio |
| `http/error.rs`, `ApiError::task_completed()` | Nueva | 409, código `task_completed`, mensaje «La tarea está completada», con la forma de `account_exists` |
| `http/tasks.rs`, `unstart_task(_: SignedIn, State, Path(raw): Path<String>)` | Nueva | Como `start_task`: `task_id(&raw)?`; error de la base → `tracing::error!(%error, "no se pudo deshacer el inicio de la tarea")` y 503 `database_unavailable`; `None` → `task_not_found()`; tarea con `completed_at` → `ApiError::task_completed()`; si no, 200 con `TaskBody` |
| `http/mod.rs` | Existente | `.route("/tasks/{id}/unstart", post(tasks::unstart_task))` y la ruta en el comentario del router |

### Patrón (nivel 2)
- **Ninguno.** `unstart` repite la forma de `start` y `complete`. Un manejador genérico «acción sobre una tarea» para tres rutas casi iguales no paga su indirección: cada una tiene su sentencia, su mensaje de registro y, esta, su 409.

### Lo que no se hace
- Sin manejador ni función de la base genérica para iniciar, completar y deshacer.
- Sin dos sentencias (leer, comprobar, escribir) en `unstart`: el `CASE` en un solo `UPDATE … RETURNING`; el manejador decide el 409 mirando la fila devuelta.
- Sin un tipo de resultado nuevo en la base (`Unstarted | Completed | Missing`): la `Task` devuelta ya lo dice con `completed_at`.
- Sin borrar `completed_at` ni tocarlo (D-03).
- Sin leer el cuerpo: no hay extractor de JSON.
- Sin cambiar `task_id` ni las rutas que existen.

### Nivel 1 donde no es obvio
La regla «una tarea completada no se deshace» vive en la sentencia (que no la cambia) y en el manejador (que la traduce a 409). El dominio no cambia.

### Bordes de la API
| Petición | Respuesta |
|---|---|
| Sin cookie o con sesión vencida, a una tarea que existe o no | 401 `unauthorized`, y la tarea no cambia |
| `id` que existe, iniciada y sin completar | 200 con `startedAt: null`, `completedAt: null`; en la base `started_at` es `NULL`; ninguna otra tarea cambia |
| `id` que existe, sin iniciar | 200 con la tarea como está (`startedAt: null`) |
| El mismo `id` otra vez | 200, igual |
| Tarea completada, iniciada o no | 409 `{"error":{"code":"task_completed","message":"La tarea está completada"}}`; en la base `started_at` y `completed_at` como estaban |
| Tras deshacer, `POST /api/tasks/{id}/start` | 200 con un `startedAt` nuevo (la prueba pone antes una hora antigua en la base y comprueba que la nueva es distinta) |
| `id` que no existe; `0`, `-1`, `abc`, `1.5`, `+1`, `01`, `99999999999999999999` | 404 `not_found`, sin cambiar nada |
| Con cuerpo JSON (`{"startedAt":"2000-01-01T00:00:00.000Z"}`) | Se ignora: 200 con `startedAt: null` |
| `GET`, `PUT`, `PATCH` o `DELETE` a `/api/tasks/{id}/unstart`, con o sin sesión | 405 uniforme (el fallback de hoy) |
| `/api/tasks/{id}/unstart/` (barra final) | 404 uniforme de `/api/*`, como `/start/` |
| Base cerrada, o sesión válida sin la tabla `task` | 503 `database_unavailable` |
| `GET /api/tasks` tras deshacer | La tarea con `startedAt: null`, en el mismo lugar (`id` descendente) |

### Pruebas que la tarea obliga a cambiar
| Prueba | Por qué cambia | En la superficie |
|---|---|---|
| `src/server/tests/task_complete.rs` | Su función local `stored_dates` (y el tipo `StoredDates`) pasa a `tests/common/mod.rs`, para que `task_unstart.rs` no la copie (el guardián lo rechaza); el archivo la importa de ahí | Sí |
| `src/server/tests/common/mod.rs` | Recibe `StoredDates` y `stored_dates(pool, id)` tal como están hoy | Sí |
| `src/server/tests/task_unstart.rs` | Nueva: las pruebas de deshacer | Sí |
| `src/server/tests/tasks.rs`, `task_start.rs` | No cambian: la forma de la tarea no cambia | No |
| `tests/acceptance/**` | Las escribe QA en el PR de la historia | No (protegidas) |

### Casos que cubren las pruebas técnicas
- **`task_unstart.rs`:** cada fila de «Bordes de la API», comparando con la base (`stored_dates`). Para el 405 y los 404 de forma, las mismas listas que `task_complete.rs`. Funciones de apoyo: las de `common` (`start_with_account`, `add_task`, `start_request`, `task_action`, `list_tasks`, `error_code`, `stored_dates`); ninguna repetida.
- Sin pruebas de propiedades: la tarea no normaliza ni interpreta datos nuevos (el `id` lo lee `task_id`, ya probado).

### Plan de commits
1. `struct(US-027): move stored_dates to the shared test module` — `StoredDates` y `stored_dates` a `common/mod.rs`; `task_complete.rs` los importa. Sin cambio de comportamiento; `cargo test` verde.
2. `feat(US-027): undo the start of a task` — `unstart`, `task_completed`, `unstart_task`, la ruta y `task_unstart.rs`.

### ¿Cambia el catálogo de diseño?
Sí, al cierre: la tercera acción condicionada en una sola sentencia, ahora con un 409 decidido por el manejador sobre la fila devuelta.

## Comandos exactos de validación
```
cargo test --manifest-path src/server/Cargo.toml --test task_unstart
cargo test --manifest-path src/server/Cargo.toml --test task_complete
bash ci/validate.sh
```
