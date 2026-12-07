# TASK-001 — Los helpers repetidos del servidor y de la web viven en un módulo compartido

- **Chore:** CH-009
- **Track:** T1
- **Estado:** Ready
- **Agente:** programmer
- **Nivel de modelo:** estándar
- **Datos que ve el rol:** solo código
- **Depends on:** none
- **Riesgo:** Bajo
- **Ciclos FAIL acumulados:** 0 / 3

## Objetivo y resultado
Las pruebas del servidor y de la web importan sus helpers repetidos de `src/server/tests/common/` y `src/web/src/test/`. Se ejecutan las mismas pruebas, con los mismos nombres y aserciones, en verde.

## Fuera de alcance
Código de producción, `Cargo.toml`, `package.json`, `vite.config.ts`, `test-setup.ts` y `tests/acceptance/`. Pruebas nuevas, borradas, renombradas o con otras aserciones.

## Criterios que pone en verde
AC-02 y AC-03. Es la única tarea: no lleva `.criteria`, y `specs/CH-009/CH-009.verify` queda en verde.

## Nota de diseño

### Piezas
**`src/server/tests/common/mod.rs`** (nueva): arranque de la app de prueba y peticiones. Empieza con `#![allow(dead_code)]` y un comentario con el motivo: cada archivo de `tests/` es un crate distinto que compila el módulo entero y usa solo una parte. Cada archivo lo usa con `mod common;` y `use common::{…};`. Todo lo siguiente es `pub`:

| Pieza | Responsabilidad | De dónde sale |
|---|---|---|
| `const PASSWORD: &str`, `const LOCKOUT_SECONDS: u64 = 60` | Datos comunes | `login.rs` |
| `struct TestApp { router, pool, db_path, _dir }` (campos `pub` salvo `_dir`) | La app de prueba | `health.rs` (la que tiene `db_path`) |
| `struct Reply { status, headers, text }` (campos `pub`) con `json`, `header`, `cookie_pair` | La respuesta ya leída | `login.rs` |
| `async fn start()` | `start_with_lockout(LOCKOUT_SECONDS)` | — |
| `async fn start_with_lockout(lockout_seconds: u64)` | Arranca la app sobre una base nueva | el `start` de `login.rs` |
| `async fn start_with_account(lockout_seconds: u64) -> (TestApp, cookie)` | App con la cuenta `ana` | `login.rs` |
| `async fn send(router: &Router, method, uri, content_type: Option<&str>, cookie: Option<&str>, body: String) -> Reply` | Una petición | `send` de `login.rs` (idéntico a `request` de `account.rs`) |
| `fn credentials(username, password) -> Value` | El cuerpo JSON | `login.rs` |
| `async fn sign_in(router, username, password) -> Reply` | `POST /api/session` con JSON | `login.rs`, llamando a `send` |
| `async fn get_session(router, cookie: Option<&str>) -> Reply` | `GET /api/session` | `account.rs` |
| `async fn session_rows(pool) -> i64` | Cuenta de sesiones | `account.rs` |

Cómo queda cada archivo:
- `account.rs`: `request` pasa a ser `send`; `reply.set_cookie()` pasa a `reply.header(header::SET_COOKIE)`; `session_cookie_pair(&r)` a `r.cookie_pair()`. Conserva `post_account`, `post_raw` y `account_rows`.
- `health.rs`: desaparecen `start`, `TestApp` y su `send`. Conserva `get`, que pasa a usar `send` de `common`, `applied_migrations` y `assert_created_database`. Las dos pruebas que usaban su `send` llaman al común.
- `login.rs`: `start(LOCKOUT_SECONDS)` pasa a `start()`. Conserva `WRONG_PASSWORD`, `sign_in_raw` y `session_username`, que usa `get_session`.
- `logout.rs`: `start_with_account()` pasa a `start_with_account(LOCKOUT_SECONDS)` y `sign_in(&app.router)` a `sign_in(&app.router, "ana", PASSWORD)`. Su `send` deducía el tipo de contenido del cuerpo: con el común, `a_request_body_is_ignored` pasa `Some("application/json")`, y `sign_out` pasa `None`, para enviar lo mismo que hoy. Conserva `CLEARING_COOKIE`, `sign_out`, `session_view` (usa `get_session`) y `assert_cleared`.

**Comentarios:** al mover líneas, el guardián las lee como nuevas, y la palabra «temporal» en un comentario le parece un atajo justificado. Los comentarios de `TestApp` y `start` dicen «base de prueba».

**`src/web/src/test/responses.ts`** (nueva): respuestas simuladas de la API.

| Pieza | Responsabilidad | La usan |
|---|---|---|
| `jsonResponse(body: unknown, status = 200): Response` | Respuesta JSON | `App`, `CreateAccountForm`, `SignInForm`, `api/account`, `api/session`, `api/signIn` (sus `.test`) |
| `stubResponse(response: Response)` | `fetch` responde siempre lo mismo; devuelve el mock | `api/account`, `api/signIn` |
| `stubResponses(responses: Array<Response \| (() => Promise<Response>)>)` | `fetch` responde en orden: una `Response` o el resultado de la función; devuelve el mock | `SignInForm` (pasa respuestas), `SignOutButton` (pasa funciones) |

Las llamadas no cambian.

### Patrón
Ninguno: funciones en un módulo. Nada de builders, traits ni macros: hay una sola forma de arrancar la app y de enviar peticiones.

### Lo que no se hace
- No se unen los archivos de `tests/` en un solo crate para evitar `dead_code`: rompería `cargo test --test <archivo>` (perfil, velocidad).
- No se renombran `renderForm` ni `fields` (D-03), ni se mueven `stubServer`, `stubStatus` u otros helpers de un solo archivo.
- No se cambia el nombre de un helper para esquivar una copia: si dos archivos tienen el mismo, se comparte.
- No se pasa el `afterEach` de cada archivo a `test-setup.ts`, ni se tocan las constantes de textos.
- No se reescriben pruebas «ya que estamos»: en el cuerpo de una prueba solo cambian las llamadas citadas arriba.

## Superficie
`specs/CH-009/TASK-001.scope`

## Pruebas que la tarea obliga a cambiar
Todas las de la superficie, solo en sus importaciones, sus helpers y las llamadas citadas.

## Comandos de validación
```
cargo test --locked --manifest-path src/server/Cargo.toml
npm --prefix src/web test
bash ci/validate.sh
bash specs/CH-009/CH-009.verify
```
Antes de cambiar nada, anota cuántas pruebas corre cada suite (`cargo test` y Vitest): al final deben ser las mismas.

## Presupuesto
- **Production budget:** 0
- **Test budget:** 270

## Plan de commits
1. `struct(CH-009): helpers compartidos de las pruebas del servidor` — `src/server/tests/`
2. `struct(CH-009): helpers compartidos de las pruebas de la web` — `src/web/src/`

## Condición de término
`CH-009.verify` y `ci/validate.sh` en verde, el mismo número de pruebas que antes y el guardián en verde.
