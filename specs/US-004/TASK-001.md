# TASK-001 — El servidor guarda y entrega las tareas a quien tiene sesión

- **Historia:** US-004
- **Track:** T2
- **Estado:** Ready
- **Agente asignado:** programmer
- **Nivel de modelo:** claude:sonnet — solo Claude, por decisión del humano (D-05)
- **Datos que ve el rol:** solo código
- **Riesgo:** Medio
- **Depende de:** none
- **Ciclos FAIL acumulados:** 0 / 3

## Objetivo y resultado esperado
`GET` y `POST /api/tasks` funcionan según el contrato de `specs/US-004/plan.md`, y solo con sesión.

## Alcance
La migración, la regla del texto, guardar y listar, las dos rutas y la exigencia de sesión.

## Fuera de alcance
- `src/web/`: es TASK-002.
- Devolver la fecha de creación (US-005); editar, eliminar, iniciar o completar; paginar.
- Cambiar `GET`, `POST` o `DELETE /api/session`, o cómo se lee la cookie.

## Criterios que pone en verde
`none`: las pruebas técnicas de esta nota. Los criterios los pone en verde TASK-002.

## Contexto técnico
Contrato: `specs/US-004/plan.md`. ADR-002 (sesión). Catálogo: `docs/design-catalog.md` (capas, `ApiError`, `JsonRejection` → `invalid_body`, fechas puestas por SQLite).

## Superficie de cambio
Publicada en `specs/US-004/TASK-001.scope`.

## Restricciones y permisos
Sin dependencias nuevas. Supresiones (`allow(clippy…)`, `nosemgrep`) solo con aprobación humana. Antes de entregar, `aes-security-review`, con su sección en el informe.

## Nota de diseño

### Piezas
| Pieza | Nueva o existente | Responsabilidad (una) |
|---|---|---|
| `src/server/migrations/20261207223000_task.sql` | Nueva | Tabla `task`: `id INTEGER PRIMARY KEY AUTOINCREMENT`, `text TEXT NOT NULL`, `created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))` |
| `src/server/src/domain/task.rs`, `TaskText` | Nueva | Texto válido de una tarea (tipo con campo privado y `as_str()`, como `Username`). `TaskText::parse(&str) -> Result<TaskText, TaskTextError>`: normaliza (`\r\n` → `\n`, luego `\r` → `\n`, luego `trim()`) y después valida. `TaskTextError { Required, TooLong }`. Máximo 500, contado con `chars().count()` |
| `src/server/src/domain/task.rs`, `Task { id: i64, text: String }` | Nueva | Una tarea guardada |
| `src/server/src/store/task.rs` | Nueva | `create(pool, &TaskText) -> Result<Task, sqlx::Error>` (`INSERT … RETURNING id, text`) y `list(pool) -> Result<Vec<Task>, sqlx::Error>` (`ORDER BY id DESC`) |
| `src/server/src/http/signed_in.rs`, `SignedIn` | Nueva | Extractor (`FromRequestParts<AppState>`, `Rejection = ApiError`, sin datos) que deja pasar solo con sesión: cookie con `session_cookie::read` y `account::session_username` con `token.hash()`. Sin sesión → `ApiError::unauthorized()`; error de la base → registro «no se pudo comprobar la sesión» y `database_unavailable` |
| `src/server/src/http/tasks.rs` | Nueva | Handlers `list_tasks` y `create_task`, con sus cuerpos JSON. `_: SignedIn` es su **primer** argumento: un 401 gana a un cuerpo inválido. Un error de la base se registra diciendo qué operación falló («no se pudieron consultar las tareas», «no se pudo guardar la tarea») y da `database_unavailable`. Nunca se registra el texto de una tarea |
| `src/server/src/http/error.rs` | Existente | `ApiError::unauthorized()` (401, `unauthorized`, «Hay que iniciar sesión»). `validation_failed` pasa a recibir `BTreeMap<&'static str, &'static str>` (campo → código), para que `error.rs` no conozca `domain::account` |
| `src/server/src/http/account.rs` | Existente | Construye ese mapa desde `FieldErrors`. La respuesta no cambia |
| `src/server/src/http/mod.rs` | Existente | Los módulos, la ruta `/tasks` y el comentario de `app` |
| `src/server/src/domain/mod.rs`, `src/server/src/store/mod.rs` | Existentes | Declarar los módulos |

### Patrón (nivel 2)
- **Extractor de sesión.** Razón presente: dos handlers ahora, y todas las rutas de US-005 a US-021 lo necesitan; con él, la exigencia se ve en la firma de cada handler.

### Lo que no se hace
- Sin middleware ni capa sobre el router: `health`, `session` y `account` son públicas, y la firma del handler basta.
- Sin que `get_session` use `SignedIn`: no exige sesión.
- Sin trait de repositorio, sin `impl From<sqlx::Error> for ApiError` (cada operación dice qué falló).
- Sin `serde` en `domain`: los cuerpos JSON viven en `http/tasks.rs`.
- Sin `proptest` ni otra dependencia.
- Sin `account_id` en `task`: hay una sola cuenta.
- Sin paginar, sin límite de cuerpo propio (vale el de Axum) y sin columnas de historias futuras.

### Pruebas que la tarea obliga a cambiar
| Prueba | Por qué cambia / por qué no | En la superficie |
|---|---|---|
| `src/server/tests/health.rs` | No cambia: cuenta las migraciones desde la carpeta | No |
| `src/server/tests/account.rs` | No cambia: la respuesta de `validation_failed` es la misma, y esas pruebas son las que lo demuestran | No |
| `src/server/tests/common/mod.rs` | Puede recibir helpers que usen dos archivos; si no, los de tareas van en `tests/tasks.rs` | No |

### Nivel 1 donde no es obvio
El texto se convierte a `TaskText` en el handler; desde ahí nadie maneja el texto sin validar. Lo que devuelve `POST` es lo que quedó en la base (`RETURNING`).

### Bordes de la API
| Ruta | Método no permitido | Ruta desconocida y barra final | Cuerpo de error | Qué lo cubre |
|---|---|---|---|---|
| `/api/tasks` | `PUT`, `PATCH`, `DELETE` → 405 uniforme, también sin sesión | `/api/tasks/` y `/api/tasks/1` → 404 uniforme, también sin sesión | `{"error":{"code","message"}}` | Los fallbacks que ya existen en `http/mod.rs` |

### Casos que cubren las pruebas técnicas
- **`domain/task.rs`** (`#[cfg(test)]`): vacío y solo blancos → `Required`; 500 → vale, 501 → `TooLong`, también con caracteres de varios bytes (emoji) y cuando los blancos de los extremos son los que exceden; `\r\n` y `\r` → `\n`; los blancos interiores se conservan. **Propiedades**, sin dependencias: para cada `char` de Unicode como texto único, `parse` no entra en pánico y vale si y solo si `!c.is_whitespace()`; y para una tabla de textos variados, normalizar dos veces da lo mismo que una.
- **`src/server/tests/tasks.rs`** (con `tests/common`): 201 con `id` y texto normalizado; `GET` sin tareas, y con varias en orden (la más reciente primero); dos iguales; ida y vuelta de un texto con comillas SQL, HTML, emoji y saltos; `GET` y `POST` sin cookie, con una desconocida y con una sesión cerrada → 401 uniforme sin `Set-Cookie`, y nada guardado; 401 también con cuerpo inválido; las tareas se ven desde otra sesión; 400 `required` y `length` con su `fields` exacto, y nada guardado; `invalid_body` (no JSON, sin `Content-Type`, sin `text`, `text` numérico o nulo); pool cerrado → 503 en las dos rutas; tabla `task` renombrada con la sesión válida → 503 en las dos; `created_at` en ISO 8601 UTC; 405 y 404 de la tabla de bordes.

### ¿Cambia el catálogo de diseño?
Sí, al cierre: `SignedIn`, `unauthorized` y `TaskText`.

## Comandos exactos de validación
```
cargo test --manifest-path src/server/Cargo.toml --lib task
cargo test --manifest-path src/server/Cargo.toml --test tasks
bash ci/validate.sh
```

## Presupuesto
- **Production budget:** 200
- **Test budget:** 400

Estimación de producción: migración 5, dominio 40, store 30, extractor 35, handlers 65, error, cuenta y módulos 25.

## Plan de commits
1. `struct(US-004): validation_failed recibe los campos` — `error.rs` y `account.rs`, sin cambio de comportamiento
2. `feat(US-004): regla del texto de una tarea` — `domain/task.rs` con sus pruebas
3. `feat(US-004): guardar y listar tareas con sesión` — migración, `store`, `SignedIn`, handlers y ruta, con `tests/tasks.rs`

## Condición de finalización
Las pruebas de la nota y `bash ci/validate.sh` en verde, el guardián sin alertas y el informe con la sección de revisión de seguridad.
