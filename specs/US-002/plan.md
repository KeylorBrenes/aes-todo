# Plan técnico — US-002

[Para los agentes: orquestador, QA, programador y verificador (03 §1.2). Se elimina en el cierre.]

- **Historia:** [US-002](US-002.md)
- **Resumen estructural usado:** lectura de `src/server/src/{config.rs,http/{mod,account,session,session_cookie,error}.rs,store/account.rs}`, `src/server/migrations/0002_account.sql`, `src/web/src/{App.tsx,i18n/es.ts}` y `tests/acceptance/fixtures/app.ts` en `9f0779b`

## Contrato de interfaz

### API (JSON, mismo origen que la web, bajo `/api/`)
| Tipo | Definición |
|---|---|
| API | `GET /api/session`: sin cambios (`{"accountExists", "username"}`). Con una cookie de cualquier sesión guardada devuelve el usuario |
| API | `POST /api/session` con `{"username": string, "password": string}` → 200 `{"username": "<en minúsculas>"}` y `Set-Cookie` de una sesión **nueva** (las demás sesiones guardadas siguen valiendo, D-03). El usuario se compara en minúsculas; la contraseña, contra el hash Argon2id guardado |
| API | Usuario o contraseña incorrectos, alguno vacío, o sin cuenta creada → 401 `{"error":{"code":"invalid_credentials","message"}}`. La respuesta es la misma en todos esos casos (no revela cuál falló ni las reglas del usuario) |
| API | Bloqueo: el 5.º fallo seguido y cualquier intento mientras dura el bloqueo → 429 `{"error":{"code":"too_many_attempts","message","retryAfter": <segundos enteros, ≥ 1>}}` y cabecera `Retry-After` con el mismo número. Durante el bloqueo se rechaza **sin comprobar** las credenciales, también las correctas. Un inicio correcto pone el contador de fallos en 0. El bloqueo dura `LOGIN_LOCKOUT_SECONDS` (variable de entorno del servidor, por defecto 60) |
| API | Cuerpo que no es JSON o le faltan campos → 400 `invalid_body` (no cuenta como fallo). Fallo de la base → 503 `database_unavailable`; otro fallo → 500 `internal`. Otros métodos en `/api/session` → 405 |
| Cookie | La misma de US-001: `aes_session`, 32 bytes aleatorios, `HttpOnly; SameSite=Strict; Path=/`; en la base solo su SHA-256 |

- El contador de fallos y el fin del bloqueo se guardan en la base (sobreviven a reiniciar el servidor), como un único contador global: hay una sola cuenta.
- Con el usuario incorrecto también se calcula una verificación Argon2id, para que el tiempo de respuesta no distinga usuario de contraseña.

### Pantalla (lo que usan las pruebas: roles y nombres accesibles)
| Estado | Lo que hay en la tarjeta |
|---|---|
| Comprobando / servidor caído | Igual que en EN-001 |
| Sin cuenta | «Crear la cuenta», igual que en US-001 |
| Con cuenta y sin sesión | Encabezado «Iniciar sesión»; campos con etiqueta «Usuario» y «Contraseña»; botón «Mostrar contraseña» (cambia a «Ocultar contraseña»); botón «Iniciar sesión». Ya no aparece «La cuenta ya está creada.» |
| Con sesión | «Sesión iniciada como <usuario>», igual que en US-001 |

- La línea «Conectado con el servidor» de EN-001 sigue visible en todos los estados conectados.
- Campo vacío al pulsar «Iniciar sesión» (sin llamar a la API): «Escribir el usuario.» / «Escribir la contraseña.», junto al campo y como su descripción accesible (`aria-invalid`), como en US-001. Los campos no se recortan ni se validan con las reglas de US-001.
- 401: «Usuario o contraseña incorrectos.» en un aviso (`role="alert"`); el usuario se conserva y la contraseña se vacía.
- 429: «Demasiados intentos fallidos. Se puede intentar de nuevo en N segundos.» (con «1 segundo» en singular), en el mismo aviso, con N = `retryAfter`. El número no se actualiza solo; el botón sigue disponible y otro intento antes de tiempo vuelve a mostrar el aviso con el tiempo restante.
- 500, 503 o sin red: «No se pudo iniciar sesión. Intentar de nuevo.»; los campos conservan lo escrito.
- Cualquier aviso desaparece al volver a pulsar «Iniciar sesión». Tras entrar, el foco va al texto «Sesión iniciada como …», como tras crear la cuenta.
- Un 409 al crear la cuenta (alguien la creó mientras se llenaba el formulario) lleva a «Iniciar sesión».

### Restricciones para las pruebas
- Las pruebas parten de una cuenta ya creada (con `POST /api/account` desde un contexto de navegador o cliente aparte), sin sesión en el navegador de la prueba.
- AC-05: el fixture debe poder arrancar el servidor con `LOGIN_LOCKOUT_SECONDS` corto (p. ej. 3) para comprobar que, pasado el tiempo, se entra; con el valor por defecto se comprueba solo que dice «60 segundos» o menos. Sin esperas de un minuto en la suite.
- AC-06: se intercepta `POST /api/session` en el navegador (500 y conexión abortada).
- AC-07: dos contextos de navegador distintos (cookies separadas).
- La prueba de AC-05 de US-001 («La cuenta ya está creada.») se actualiza a «Iniciar sesión» (D-05); sigue con las etiquetas de US-001.

## Corte vertical
- **Migración** `0003_login_attempts.sql`: una fila fija (clave `id = 1` con `CHECK`) con el número de fallos seguidos y el fin del bloqueo (UTC, puesto por SQLite).
- **Servidor:** verificación Argon2id en el dominio (también para usuario incorrecto); en `store`, leer la cuenta, registrar fallo / reiniciar contador / consultar bloqueo y crear una sesión; `POST /api/session`; `LOGIN_LOCKOUT_SECONDS` en `Config`; códigos `invalid_credentials` y `too_many_attempts` (con `retryAfter`) en `ApiError`.
- **Web:** módulo de API para iniciar sesión, formulario «Iniciar sesión» con sus avisos, `App` que lo muestra con cuenta y sin sesión, textos en `i18n/es.ts`.
- Nada de cerrar sesión (US-003) ni de recuperar la contraseña (US-024).

## Tareas (3 como máximo, 04 §3)
| ID | Resultado | Criterios que pone en verde | Depende de (04 §5) | Presupuesto de producción | Superficie | Agente | Nivel de modelo |
|---|---|---|---|---|---|---|---|
| TASK-001 | `POST /api/session` con el bloqueo tras 5 fallos | `none` (pruebas técnicas de la nota) | ninguna | 230 | `TASK-001.scope` | programmer | alto — autenticación y bloqueo |
| TASK-002 | Formulario «Iniciar sesión» con sus avisos y su accesibilidad | Elemento completo (AC-01 a AC-08) | TASK-001 (contrato) | 230 | `TASK-002.scope` | programmer | estándar |

**Criterios que verifican el harness:** ninguno.

## Riesgos técnicos y preguntas abiertas
- El fallo y su conteo deben ser atómicos: dos intentos a la vez no pueden saltarse el bloqueo (un `UPDATE` con la condición en la misma sentencia).
- Cada intento calcula un hash Argon2id (decenas de ms): el bloqueo limita cuántos; el límite por dirección queda para EN-003 (D-14 de US-001).
- Sin dependencias nuevas previstas: `argon2` ya incluye la verificación.

## Para consolidar en el cierre
- Catálogo de diseño: bloqueo global de intentos en la base, verificación con usuario incorrecto, formulario de inicio de sesión y lo que comparta con el de crear cuenta.
- ADR: convención de sesión (cookie, hash del token, una sesión por navegador, sin caducidad), ahora que US-002 la reutiliza.
