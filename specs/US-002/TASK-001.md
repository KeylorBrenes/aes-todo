# TASK-001 — El servidor inicia la sesión con usuario y contraseña y bloquea 1 minuto tras 5 fallos seguidos

- **Historia:** US-002
- **Track:** T2
- **Estado:** Ready
- **Agente asignado:** programmer
- **Nivel de modelo:** alto — autenticación, bloqueo y concurrencia
- **Datos que ve el rol:** solo código
- **Riesgo:** Alto
- **Depende de:** ninguna
- **Presupuesto de producción:** 230 líneas
- **Ciclos FAIL acumulados:** 0 / 3

## Objetivo y resultado esperado
`POST /api/session` con el usuario y la contraseña de la cuenta crea una sesión nueva en ese navegador. Los datos incorrectos responden siempre igual, y tras 5 fallos seguidos se rechaza todo intento durante `LOGIN_LOCKOUT_SECONDS` (60 por defecto), incluso con la contraseña correcta.

## Alcance
Solo el servidor: migración del contador de intentos, verificación de la contraseña, acceso a datos, handler, configuración y códigos de error nuevos, con sus pruebas técnicas.

## Fuera de alcance
- La web: no se toca (TASK-002).
- Cerrar sesión, caducidad de la sesión, listar sesiones (US-003 y fuera de la historia).
- Límite por dirección IP o por cliente (EN-003, D-14 de US-001).
- `POST /api/account` y `GET /api/session`: no cambian su comportamiento.

## Criterios que pone en verde
`none`: pone en verde las pruebas técnicas de esta nota. Los criterios de aceptación los pone en verde TASK-002.

## Contexto técnico
- Contrato: `specs/US-002/plan.md` (API, códigos, `retryAfter`, `LOGIN_LOCKOUT_SECONDS`). Decisiones D-01, D-03 y D-04 de `specs/US-002/US-002.md`.
- Catálogo: `docs/design-catalog.md` (capas `http` / `store` / `domain`, `ApiError`, `JsonRejection` → `invalid_body`, «una sola fila» con `CHECK (id = 1)`, sesión por cookie, Argon2id en `spawn_blocking`).
- Revisión de seguridad con `aes-security-review` antes de entregar (autenticación).

## Superficie de cambio
Publicada en `specs/US-002/TASK-001.scope`.

## Restricciones y permisos
Sin dependencias nuevas (`argon2` ya verifica hashes PHC). Supresiones (`#[allow]`, `nosemgrep`) solo con aprobación humana.

## Nota de diseño

### Piezas
| Pieza | Nueva o existente | Responsabilidad (una) |
|---|---|---|
| `src/server/migrations/0003_login_attempts.sql` | Nueva | Tabla `login_attempts` de una sola fila (`id INTEGER PRIMARY KEY CHECK (id = 1)`, `failures INTEGER NOT NULL DEFAULT 0`, `locked_until TEXT` nulo) y el `INSERT` de esa fila |
| `domain::account::credentials_match(stored_username, stored_hash, username, password) -> Result<bool, password_hash::Error>` | Nueva | Decidir si el usuario (comparado en minúsculas con `to_lowercase`) y la contraseña (verificada contra el hash PHC) corresponden a la cuenta. **Verifica la contraseña siempre**, también si el usuario no coincide, y solo después combina los dos resultados |
| `domain::account::MAX_FAILED_SIGN_INS` | Nueva | La regla «5 fallos seguidos» (constante `5`) |
| `store::account::credentials(pool) -> Result<Option<(String, String)>, sqlx::Error>` | Nueva | Leer el usuario y el hash de la cuenta, si existe |
| `store::account::create_session(pool, token_hash) -> Result<(), sqlx::Error>` | Nueva | Guardar el hash de una sesión nueva (las demás siguen) |
| `store::login_attempts` (módulo nuevo `src/server/src/store/login_attempts.rs`) | Nueva | Acceso a la fila de intentos: `locked_for(pool) -> Option<u64>` (segundos que faltan, redondeados hacia arriba y ≥ 1, si `locked_until` es posterior a ahora), `record_failure(pool, max_failures, lockout_seconds) -> Option<u64>` (suma un fallo; si llega a `max_failures`, en **la misma sentencia** pone `failures = 0` y `locked_until = ahora + lockout_seconds` y devuelve `Some(lockout_seconds)`) y `clear(pool)` (`failures = 0`, `locked_until = NULL`). Las fechas las calcula SQLite (`strftime('%Y-%m-%dT%H:%M:%fZ', 'now', …)`), en UTC |
| `http::login::sign_in` (módulo nuevo `src/server/src/http/login.rs`) | Nueva | Handler de `POST /api/session` con el orden de pasos de «Nivel 1» |
| `http::login::LoginPolicy` | Nueva | Lo que el handler necesita del inicio de sesión: los segundos de bloqueo y un `Arc<tokio::sync::Mutex<()>>` que **atiende un intento a la vez**. `LoginPolicy::new(lockout_seconds: u64)` |
| `http::AppState` | Existente | Agrega el campo `pub login: LoginPolicy` |
| `http::app` | Existente | `.route("/session", get(session::get_session).post(login::sign_in))` |
| `ApiError::invalid_credentials()` y `ApiError::too_many_attempts(retry_after: u64)` | Nuevas | 401 `invalid_credentials` y 429 `too_many_attempts` con `retryAfter` en el cuerpo y la cabecera `Retry-After`. Mensajes: «Usuario o contraseña incorrectos.» y «Demasiados intentos fallidos.» |
| `Config::login_lockout_seconds` | Nueva | Leer `LOGIN_LOCKOUT_SECONDS`; si falta, no es un entero o es 0, vale 60 |
| `main.rs` | Existente | Pasar `LoginPolicy::new(config.login_lockout_seconds)` a `AppState` |

### Patrón (nivel 2)
- **Usado:** «una sola fila» con `CHECK (id = 1)` del catálogo, para el contador global: hay una sola cuenta.
- **Usado:** un `Mutex` que serializa los intentos — razón presente: el paso «comprobar bloqueo → verificar → registrar fallo» no es atómico (la verificación tarda decenas de ms) y con intentos simultáneos se podrían probar más de 5 contraseñas antes del bloqueo. Con una cuenta y un solo proceso, un intento a la vez cuesta nada.

### Lo que no se hace
- No se crea un trait de almacén de intentos ni de verificador: una sola implementación (catálogo).
- No se agrega `chrono` ni `time`: las fechas las pone y compara SQLite (catálogo).
- No se cuenta por IP ni por usuario: el contador es uno solo (D-01).
- No se valida el usuario con las reglas de US-001 al iniciar sesión, ni se devuelve `validation_failed`: cualquier dato que no coincide es `invalid_credentials` (D-04).
- No cuenta como fallo: `invalid_body`, la falta de cuenta, ni un intento rechazado por bloqueo.
- No se toca `POST /api/account`, `GET /api/session`, `session_cookie.rs` ni `domain/session.rs`: se reutilizan tal cual.
- No se cierran las otras sesiones al iniciar una nueva (D-03).
- No se registra en el log el usuario ni la contraseña recibidos.

### Pruebas que la tarea obliga a cambiar
| Prueba | Por qué cambia | En la superficie |
|---|---|---|
| `src/server/tests/account.rs`, `the_two_routes_reject_other_methods_with_the_uniform_error` | Hoy exige 405 para `POST /api/session`: se quita ese caso (el resto queda igual) | Sí |
| `src/server/tests/account.rs` y `src/server/tests/health.rs`, función `start` | Construyen `AppState`: agregan `login: LoginPolicy::new(60)`. Nada más cambia en esos archivos | Sí |
| `src/server/tests/health.rs`, `health_creates_the_database_and_applies_migrations` | No cambia: cuenta las migraciones con `migrate!().iter().count()` | — |

### Plan de commits
1. `feat(US-002)`: migración `0003_login_attempts.sql` y `store::login_attempts` con sus pruebas (sumar fallos, bloquear al 5.º, segundos que faltan, `clear`, bloqueo vencido).
2. `feat(US-002)`: `credentials_match` y `MAX_FAILED_SIGN_INS` con sus pruebas unitarias (usuario en mayúsculas, usuario distinto, contraseña distinta, hash inválido → error).
3. `feat(US-002)`: `POST /api/session` (`login.rs`, `LoginPolicy`, `AppState`, `Config`, `main.rs`, `ApiError`, `store::account`) con las pruebas de `src/server/tests/login.rs` y los cambios de `account.rs` y `health.rs`.

### Nivel 1 donde no es obvio
Orden de `sign_in`, en este orden y sin otro:
1. Cuerpo → `Result<Json<SignInBody>, JsonRejection>`; un rechazo es `invalid_body` (no toma el `Mutex`, no cuenta).
2. Toma el `Mutex` de `LoginPolicy` y lo mantiene hasta responder.
3. `login_attempts::locked_for` → `Some(n)`: 429 con `n`, sin leer la cuenta ni verificar.
4. `account::credentials` → `None`: 401, sin contar.
5. `credentials_match` en `spawn_blocking` (copias de las cadenas). Error del hash o de la tarea → 500 `internal`.
6. `false` → `record_failure(pool, MAX_FAILED_SIGN_INS, policy.lockout_seconds)`: `Some(n)` → 429 con `n`; `None` → 401.
7. `true` → `clear`, `SessionToken::generate`, `account::create_session(token.hash())`, 200 `{"username": <el guardado>}` con `Set-Cookie: session_cookie::set_cookie(&token)`.
- Cualquier `sqlx::Error` → 503 `database_unavailable`, registrado con `tracing::error!` sin datos del cuerpo.
- El dominio no recibe tipos de Axum ni de SQLx; el handler no escribe SQL.

### Bordes de la API
| Ruta | Método no permitido | Ruta desconocida y barra final | Cuerpo de error | Lo cubre |
|---|---|---|---|---|
| `/api/session` | PUT, DELETE, PATCH → 405 `method_not_allowed` | `/api/session/` → 404 `not_found` (sin cambios) | `{"error":{"code","message"}}`; el 429 agrega `retryAfter` | `method_not_allowed_fallback` y el `fallback` existentes de `/api` |

### Pruebas técnicas que la nota exige (`src/server/tests/login.rs`)
- 200 con el usuario en mayúsculas: cuerpo con el usuario en minúsculas, `Set-Cookie` con los atributos de US-001, y `GET /api/session` con esa cookie devuelve el usuario.
- Dos inicios seguidos dan dos cookies distintas y las dos siguen valiendo en `GET /api/session` (D-03); la cookie de la creación de la cuenta también.
- 401 idéntico (estado y cuerpo) para usuario distinto, contraseña distinta, campos vacíos y sin cuenta.
- 4 fallos → 401; el 5.º → 429 con `retryAfter` = segundos configurados y `Retry-After` igual; el 6.º con la contraseña correcta → 429 con `retryAfter` ≤ configurados y sin `Set-Cookie`.
- Con `LoginPolicy::new(1)`: tras el bloqueo y esperar a que venza, la contraseña correcta entra (200).
- Un inicio correcto tras 4 fallos reinicia el contador: 4 fallos más dan 401, no 429.
- 10 intentos fallidos **simultáneos**: después, la contraseña correcta recibe 429 (el bloqueo no se salta con concurrencia).
- Cuerpo que no es JSON o sin `password` → 400 `invalid_body`, y no cuenta como fallo (5 cuerpos inválidos y luego la contraseña correcta → 200).
- La contraseña recibida no aparece en ninguna respuesta.

### ¿Cambia el catálogo de diseño?
Sí, en el cierre: códigos `invalid_credentials` (401) y `too_many_attempts` (429, `retryAfter`); contador global de una fila con bloqueo; `Mutex` que serializa los intentos; verificación siempre, también con usuario distinto; `LOGIN_LOCKOUT_SECONDS`.
