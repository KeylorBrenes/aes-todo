# TASK-001 — El servidor guarda el texto nuevo de una tarea

- **Historia:** US-006
- **Track:** T2
- **Estado:** Ready
- **Agente asignado:** programmer
- **Nivel de modelo:** claude:sonnet — solo Claude, por decisión del humano (D-05)
- **Datos que ve el rol:** solo código
- **Riesgo:** Bajo
- **Depende de:** none
- **Ciclos FAIL acumulados:** 0 / 3

## Objetivo y resultado esperado
`PATCH /api/tasks/{id}` guarda el texto nuevo de una tarea con las reglas de `POST /api/tasks` y responde según el contrato de `specs/US-006/plan.md`.

## Alcance
La función de almacén que cambia el texto, el handler, su ruta y sus pruebas.

## Fuera de alcance
- Migraciones: la tabla `task` no cambia.
- `domain/task.rs`: `TaskText` y `Task` sirven tal cual.
- La web (TASK-002).

## Criterios que pone en verde
`none`: las pruebas técnicas de esta nota. Los criterios los pone en verde TASK-002.

## Contexto técnico
Contrato: `specs/US-006/plan.md` (API). Catálogo: `SignedIn` como primer argumento, cuerpo como `Result<Json<T>, JsonRejection>` → `invalid_body`, `ApiError` como único cuerpo de error, fallbacks del router de `/api`.

## Superficie de cambio
Publicada en `specs/US-006/TASK-001.scope`.

## Restricciones y permisos
Sin dependencias nuevas.

## Nota de diseño

### Piezas
| Pieza | Nueva o existente | Responsabilidad (una) |
|---|---|---|
| `store/task.rs`, `update(pool, id: i64, text: &TaskText) -> Result<Option<Task>, sqlx::Error>` | Nueva | Cambia el texto de la tarea `id` y devuelve lo que quedó en la base; `None` si no existe |
| `http/tasks.rs`, `UpdateTaskBody { text: String }` | Nueva | El cuerpo del `PATCH` (los demás campos se ignoran, como en `CreateTaskBody`) |
| `http/tasks.rs`, `update_task` | Nueva | El handler `PATCH /api/tasks/{id}` |
| `http/mod.rs` | Existente | La ruta `.route("/tasks/{id}", patch(tasks::update_task))` |

**`store::task::update`.** Una sola sentencia: `UPDATE task SET text = ? WHERE id = ? RETURNING id, text, created_at, started_at` con `fetch_optional` sobre `TaskRow` y `task_of` (los de US-008). Sin `SELECT` previo. `started_at` no cambia.

**`http/tasks.rs`, `task_id(raw: &str) -> Result<i64, ApiError>`** (nueva, privada): la regla que hoy está dentro de `start_task` (US-008): `raw.parse::<i64>()` mayor que 0, si no `not_found("La tarea no existe")`. `start_task` pasa a usarla (commit `struct:`, sin cambio de comportamiento) y `update_task` también: un solo lugar decide qué es un `id` de tarea.

**`update_task`.** Argumentos en este orden: `_: SignedIn`, `State(state)`, `Path(raw): Path<String>`, `body: Result<Json<UpdateTaskBody>, JsonRejection>`.
1. `task_id(&raw)?` → 404 si no es un entero mayor que 0 (`abc`, `0`, `-1`, `1.5`, fuera de `i64`).
2. Cuerpo rechazado → `ApiError::invalid_body()`.
3. `TaskText::parse(&body.text)` → el mismo mapeo de errores que `create_task` (`required`, `length`). Extraer ese mapeo a una función privada `text_error(TaskTextError) -> ApiError` que usen los dos handlers (commit `struct:` aparte, primero).
4. `store::task::update` → `Err` → `database_unavailable` (como `create_task`, con su `tracing::error!`); `Ok(None)` → `not_found("La tarea no existe")`; `Ok(Some(task))` → **200** con `Json(TaskBody::from(task))`.

Orden de las comprobaciones: sesión (401) → `id` (404) → cuerpo (400 `invalid_body`) → texto (400 `validation_failed`) → base (503 / 404 / 200). Así un `id` inválido sin sesión es 401, y un `id` inexistente con un texto vacío es 400 (el texto se valida antes de tocar la base).

### Patrón (nivel 2)
- **Ninguno.** Una ruta más con las piezas que ya existen.

### Lo que no se hace
- Sin `GET` ni `DELETE` de `/api/tasks/{id}`: no los pide ninguna historia de hoy (US-007 decidirá el suyo).
- Sin `PUT`: el cuerpo es parcial por naturaleza (solo el texto).
- Sin columna `updated_at`, ni cambio de `created_at` (D-04).
- Sin comprobar antes si la tarea existe: el `UPDATE … RETURNING` lo dice.
- Sin control de concurrencia (versión, `If-Match`): gana la última escritura (fuera de alcance).
- Sin tipo de dominio para el `id`.
- `domain/task.rs` no se toca.

### Pruebas que la tarea obliga a cambiar
| Prueba | Por qué cambia / por qué no | En la superficie |
|---|---|---|
| `src/server/tests/tasks.rs`, `other_methods_and_paths_return_the_uniform_errors_even_without_a_session` | Hoy espera 404 para `GET /api/tasks/1`; con la ruta nueva, `GET` en `/api/tasks/{id}` es **405** `method_not_allowed`. Cambia esa aserción; `/api/tasks/` sigue en 404 y `PATCH /api/tasks` (sin `id`) sigue en 405 | Sí |
| Resto de `src/server/tests/tasks.rs` | No cambian. Las pruebas nuevas van en el mismo archivo | Sí |
| `src/server/tests/health.rs` y los demás | No cuentan rutas ni usan `/api/tasks/{id}` | No |

### Nivel 1 donde no es obvio
El handler no conoce SQL: llama a `store::task::update`. La validación es la de `TaskText::parse`, la misma con la que se guardó al crear, así que el texto guardado se normaliza igual en las dos rutas.

### Bordes de la API
| Ruta | Método no permitido | Ruta desconocida y barra final | Cuerpo de error | Qué lo cubre |
|---|---|---|---|---|
| `/api/tasks/{id}` | `GET`, `POST`, `PUT`, `DELETE` → 405 `method_not_allowed`, también sin sesión | `/api/tasks/1/` y `/api/tasks/1/x` → 404 `not_found` | `{"error":{"code","message"}}` | `method_not_allowed_fallback` y `fallback` del router de `/api` (existentes) |
| `/api/tasks/abc`, `/api/tasks/0`, `/api/tasks/1.5`, `/api/tasks/99999999999999999999` | — | Con sesión: 404 `not_found`; sin sesión: 401 | El mismo | `task_id` en el handler |
| `/api/tasks/{id}/start` (US-008) | Sin cambios | Sin cambios | — | Su comportamiento sigue igual tras el `struct:` |

### Casos que cubren las pruebas técnicas
- 200 con `id`, `text` normalizado (`"  a\r\nb  "` → `"a\nb"`) y `createdAt` **igual** al que devolvió el 201, y `startedAt` sin cambios (`null` sin iniciar; el mismo instante en una tarea iniciada con `POST /api/tasks/{id}/start`); la fila en la base tiene el texto nuevo; `GET /api/tasks` lo entrega en el mismo orden.
- Solo cambia la tarea pedida: otra tarea sigue igual.
- Mismo texto → 200 y nada cambia.
- Comillas, HTML, emojis y saltos de línea vuelven intactos; 500 caracteres se aceptan y 501 dan `length`; vacío y solo blancos dan `required`; en esos 400 la fila no cambia.
- Un `createdAt`, un `startedAt` o un `id` en el cuerpo se ignoran (las fechas y el `id` siguen iguales).
- Cuerpos que no son JSON con un `text` (sin `Content-Type`, JSON roto, `text` numérico, sin `text`) → `invalid_body`.
- `id` inexistente, `0`, `-1`, `abc`, `1.5` y uno fuera de `i64` → 404 `not_found`, con sesión.
- Sin sesión o con una cookie desconocida → 401 y la fila no cambia, también con un `id` inválido.
- Con el pool cerrado, y con sesión válida y sin tabla `task` → 503 (como las pruebas existentes de las otras dos rutas).
- Los bordes de la tabla anterior.
- **Propiedad** (`TaskText` ya tiene las suyas): guardar con `PATCH` y crear con `POST` el mismo texto crudo dan el mismo `text`, para las muestras de `a_text_with_quotes_html_emoji_and_line_breaks_comes_back_intact` y las de normalización de `domain/task.rs`.

### ¿Cambia el catálogo de diseño?
Sí, al cierre: `PATCH /api/tasks/{id}` y el 404 por un `id` inválido o inexistente.

## Commit plan
1. `struct:` el mapeo de errores de texto a `text_error`, y la regla del `id` de `start_task` a `task_id`, sin cambio de comportamiento.
2. `feat:` `store::task::update`, el handler, la ruta y sus pruebas (incluida la aserción de 405 que cambia).

## Comandos exactos de validación
```
cargo test --manifest-path src/server/Cargo.toml --test tasks
bash ci/validate.sh
```

## Presupuesto
- **Production budget:** 90
- **Test budget:** 260
