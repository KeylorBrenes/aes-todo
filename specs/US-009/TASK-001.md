# TASK-001 — El servidor completa una tarea y la entrega con `completedAt`

- **Historia:** US-009
- **Track:** T2
- **Estado:** Ready
- **Agente asignado:** programmer
- **Nivel de modelo:** claude:sonnet — solo Claude, por decisión del humano (D-01)
- **Datos que ve el rol:** solo código
- **Riesgo:** Bajo
- **Depende de:** none
- **Presupuesto de producción:** 90 líneas
- **Test budget:** 260
- **Ciclos FAIL acumulados:** 0 / 3

## Objetivo y resultado esperado
`POST /api/tasks/{id}/complete` guarda una sola vez la hora de fin de una tarea, iniciada o no, y todas las rutas de tareas la entregan como `completedAt`.

## Alcance
La columna `completed_at`, `completed_at` en `Task`, la lectura de esa columna en todas las consultas de tareas, la ruta de completar y sus pruebas del servidor.

## Fuera de alcance
- La web entera: TASK-002.
- Ordenar por `completed_at` en el servidor: la web separa y ordena (plan).
- Cambiar `task_id` (BUG-009), ni lo que pasa al iniciar una tarea completada: `start` no se toca salvo su `RETURNING`.
- Reabrir (US-014), deshacer el inicio (US-027), eliminar (US-007).

## Criterios que pone en verde
Ninguno (`TASK-001.criteria`: `none`). Pone en verde las pruebas del servidor de esta nota; los criterios los pone en verde TASK-002.

## Contexto técnico
Contrato: `specs/US-009/plan.md` (API). Catálogo: «Acción idempotente en una sola sentencia: `UPDATE … SET x = COALESCE(x, ahora) … RETURNING`» (US-008) y fechas puestas por SQLite, sin `chrono`.

## Superficie de cambio
Publicada en `specs/US-009/TASK-001.scope`.

## Restricciones y permisos
Sin dependencias nuevas.

## Nota de diseño

### Piezas
| Pieza | Nueva o existente | Responsabilidad (una) |
|---|---|---|
| `migrations/20261210041009_task_completed_at.sql` | Nueva | `ALTER TABLE task ADD COLUMN completed_at TEXT;` (nula: las tareas de antes quedan pendientes) |
| `domain/task.rs`, `Task` | Existente | Suma `completed_at: Option<String>` con su comentario, como `started_at` |
| `store/task.rs`, `TaskRow`, `task_of` y las sentencias de `create`, `list`, `update` y `start` | Existente | Leen también `completed_at` (`RETURNING`/`SELECT … , started_at, completed_at`). Ni el orden ni el resto de cada sentencia cambian |
| `store/task.rs`, `start` (enmienda E-01) | Existente | Una tarea completada no se inicia: su sentencia pasa a `SET started_at = CASE WHEN completed_at IS NULL THEN COALESCE(started_at, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) ELSE started_at END`, en el mismo `UPDATE … RETURNING`. Así `POST /start` a una tarea completada responde 200 con la tarea como está, como dice el contrato del plan |
| `store/task.rs`, `complete(pool, id: i64) -> Result<Option<Task>, sqlx::Error>` | Nueva | Una sola sentencia: `UPDATE task SET completed_at = COALESCE(completed_at, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) WHERE id = ? RETURNING id, text, created_at, started_at, completed_at`, `fetch_optional`. No toca `started_at`. `None` si no existe |
| `http/tasks.rs`, `TaskBody` y su `From<Task>` | Existente | Suma `completed_at: Option<String>` → `completedAt`, que sale `null` (sin `skip_serializing_if`) |
| `http/tasks.rs`, `complete_task(_: SignedIn, State, Path(raw): Path<String>)` | Nueva | Igual que `start_task`: `task_id(&raw)?`; error de la base → `tracing::error!(%error, "no se pudo completar la tarea")` y 503; `None` → `task_not_found()`; si no, 200 con `TaskBody` |
| `http/mod.rs` | Existente | `.route("/tasks/{id}/complete", post(tasks::complete_task))` y la ruta en el comentario del router |

### Patrón (nivel 2)
- **Ninguno.** `complete` y `complete_task` repiten la forma de `start` y `start_task`; dos rutas no justifican un manejador genérico «acción con marca de tiempo» (lo que no se hace).

### Lo que no se hace
- Sin manejador ni función de la base genérica para iniciar y completar: dos casos, cada uno con su columna; si US-014 o US-027 suman un tercero, deciden ellos.
- Sin dos sentencias (leer y luego escribir) en `complete`: `COALESCE` en un solo `UPDATE … RETURNING`, así el segundo completar no cambia la hora, tampoco con dos peticiones a la vez.
- Sin exigir que la tarea esté iniciada (D-02), ni iniciarla al completarla.
- `start` solo cambia en su condición (E-01): ni el manejador `start_task`, ni el código de respuesta, ni la idempotencia de hoy. Iniciar una tarea completada no es un error (ni 409 ni 400): 200 con la tarea sin cambiar. El botón no se ve en la web.
- Sin leer el cuerpo de la petición: no hay extractor de JSON en `complete_task`.
- Sin `ORDER BY completed_at` ni un filtro en `list`.
- Sin tocar `task_id` (BUG-009).

### Nivel 1 donde no es obvio
SQLite fija la hora de fin, como la de creación y la de inicio: un solo reloj. La idempotencia vive en la sentencia, no en el manejador. El dominio no calcula duraciones: la web resta `completedAt − startedAt`.

### Bordes de la API
| Petición | Respuesta |
|---|---|
| Sin cookie o con sesión vencida, a una tarea que existe o no | 401 `unauthorized`, y la tarea no cambia |
| `id` que existe, iniciada | 200, `completedAt` con forma `9999-99-99T99:99:99.999Z`, igual al de la base; `startedAt` sin cambiar |
| `id` que existe, sin iniciar | 200, `completedAt` con su forma y `startedAt: null` |
| El mismo `id` otra vez (ya completada, también tras mover `completed_at` en la base) | 200 con el `completedAt` guardado, sin cambiarlo |
| Dos peticiones a la vez | Las dos devuelven el mismo `completedAt` |
| `id` que no existe; `0`, `-1`, `abc`, `1.5`, `99999999999999999999` | 404 `not_found`, sin cambiar nada |
| Con cuerpo JSON (`{"completedAt":"2000-01-01T00:00:00.000Z"}`) | Se ignora: 200 con la hora del servidor |
| `GET`, `PUT`, `PATCH` o `DELETE` a `/api/tasks/{id}/complete`, con o sin sesión | 405 uniforme (el fallback de hoy) |
| `/api/tasks/{id}/complete/` (barra final) | 404 uniforme de `/api/*`, como la de `/start/` |
| Base cerrada, o sesión válida sin la tabla `task` | 503 `database_unavailable` |
| `GET /api/tasks` tras completar | La tarea con el mismo `completedAt`, en el mismo lugar (`id` descendente); las demás con `null` |
| `POST /api/tasks`, `PATCH /api/tasks/{id}`, `POST /api/tasks/{id}/start` | Con `completedAt` (`null` o el guardado) |
| Una tarea anotada antes de la migración | `completedAt: null` |
| `POST /api/tasks/{id}/start` a una tarea completada sin iniciar (E-01) | 200 con `startedAt: null` y su `completedAt`; la base no cambia |
| `POST /api/tasks/{id}/start` a una tarea completada e iniciada (E-01) | 200 con su `startedAt` y su `completedAt` de siempre |

**Enmienda E-01 (2026-12-09).** La primera versión de esta nota decía «sin cambiar `start`: … con su `started_at` de antes o recién puesto», que contradecía el contrato del plan («Iniciar una tarea completada no cambia nada»). La prueba de aceptación de AC-02 sigue el contrato. Error de la nota, no del programador.

### Pruebas que la tarea obliga a cambiar
| Prueba | Por qué cambia | En la superficie |
|---|---|---|
| `src/server/tests/tasks.rs` | Cuenta 4 claves en el 201 (línea 74) y compara un cuerpo entero sin `completedAt` (línea 592): pasan a 5 claves y `"completedAt": null`; donde ya se comprueba `startedAt: null` se suma `completedAt: null` | Sí |
| `src/server/tests/task_start.rs` | Cuenta 4 claves (línea 101) → 5. Sus funciones `add_task`, `call` (con la ruta como parámetro) y `list` pasan a `tests/common/mod.rs` | Sí |
| `src/server/tests/common/mod.rs` | Recibe `add_task(app, cookie, text)`, `task_action(router, cookie, method, path, body)` (lo que hoy es `call`, con la ruta completa) y `list_tasks(router, cookie)`, para que `task_complete.rs` no los copie (el guardián lo rechaza) | Sí |
| `src/server/tests/task_complete.rs` | Nueva: las pruebas de completar | Sí |
| `src/server/src/domain/task.rs` (`#[cfg(test)]`) | Si alguna prueba construye un `Task`, suma `completed_at: None` | Sí |
| `tests/acceptance/**` | QA las dejó neutrales en el PR de la historia | No (protegidas) |

### Casos que cubren las pruebas técnicas
- **`task_complete.rs`:** cada fila de «Bordes de la API»; completar una tarea iniciada no cambia su `startedAt` (comparado con la base); `completed_at` guardado en la base igual al de la respuesta; ninguna otra tarea cambia.
- **`tasks.rs` y `task_start.rs`:** las claves y cuerpos que cambian por `completedAt` (tabla de arriba). Nada más.

### Plan de commits
1. `struct(US-009): move the task test helpers to the shared module` — `add_task`, `task_action`, `list_tasks` a `common/mod.rs`; `task_start.rs` los usa. Sin cambio de comportamiento; `cargo test` verde.
2. `feat(US-009): tasks carry completedAt` — migración, `Task`, `TaskRow`, las sentencias, `TaskBody`, y los cambios de `tasks.rs`, `task_start.rs` y del dominio.
3. `feat(US-009): complete a task` — `complete`, `complete_task`, la ruta y `task_complete.rs`.

### ¿Cambia el catálogo de diseño?
No: repite «acción idempotente en una sola sentencia».

## Comandos exactos de validación
```
cargo test --manifest-path src/server/Cargo.toml --test task_complete
cargo test --manifest-path src/server/Cargo.toml --test task_start
cargo test --manifest-path src/server/Cargo.toml --test tasks
bash ci/validate.sh
```
