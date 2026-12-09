# Catálogo de diseño — aes-todo

Memoria de diseño del proyecto (10 §6). Lo consulta el orquestador antes de cada nota de diseño y lo actualiza en el cierre de cada elemento.

## Patrones en uso (nivel 2)
| Patrón | Dónde | Razón presente | Desde (elemento / ADR) |
|---|---|---|---|
| Capas `http` / `store` / `domain` en el servidor | `src/server/src/http/`, `src/server/src/store/`, `src/server/src/domain/` | ADR-001 y `docs/architecture.md`: el dominio no depende de Axum ni de SQLx. `domain` existe desde US-001 (reglas de usuario y contraseña, hash, token) | EN-001, US-001 |
| `ApiError` como único productor del cuerpo de error `{"error":{"code","message"}}`, con `fields` opcional | `src/server/src/http/error.rs` | Contrato uniforme de la API. Códigos en uso: `not_found` (404), `method_not_allowed` (405), `database_unavailable` (503), `validation_failed` (400, con `fields` por campo), `invalid_body` (400), `account_exists` (409), `unauthorized` (401, falta la sesión) e `internal` (500). `validation_failed` recibe el mapa campo → código | EN-001, US-001, US-004 |
| Extractor `SignedIn` como **primer** argumento de cada handler que exige sesión: sin ella, 401 antes de leer el cuerpo y sin tocar la cookie | `src/server/src/http/signed_in.rs` | Todas las rutas de tareas lo necesitan, y la exigencia se ve en la firma. Sin middleware | US-004 |
| Texto de una tarea como `TaskText`: primero se normaliza (saltos a `\n`, sin blancos en los extremos) y después se valida (de 1 a 500 puntos de código). El mismo límite en la web, `checkTaskText` | `src/server/src/domain/task.rs`, `src/web/src/taskRules.ts` | Nadie maneja un texto sin validar; US-006 (editar) reutiliza la regla | US-004 |
| Borrador de un formulario guardado en `App`, por encima del componente que se desmonta al perder la sesión; «Cerrar sesión» lo descarta, un 401 no. Nunca en el almacenamiento del navegador | `src/web/src/App.tsx` | D-04 y D-07 de US-004 | US-004 |
| Anuncio de un éxito en un `<p aria-live="polite">` oculto y **sin** `role`, siempre montado y vaciado al volver a enviar | `src/web/src/NewTaskForm.tsx` | Sigue habiendo un solo `role="status"`, que las suites esperan | US-004 |
| Campo `readOnly` mientras se envía | `src/web/src/NewTaskForm.tsx` | Lo escrito durante el envío se borraría al terminar | US-004 |
| Una carga conserva lo agregado entretanto (se unen por `id`) y «Reintentar» sigue montado durante el reintento | `src/web/src/TaskPanel.tsx` | La lista puede llegar después de agregar; el foco no se pierde | US-004 |
| Tarjeta de tarea: `pre-wrap` y `overflow-wrap: anywhere`, lista con `role="list"`, rejillas con `minmax(0, 1fr)` y la página alineada arriba | `src/web/src/styles/tasks.css` | Varias líneas y palabras largas a 360 px; el campo no se mueve al crecer la lista | US-004 |
| Cuerpo JSON recibido como `Result<Json<T>, JsonRejection>`, y cualquier rechazo traducido a `invalid_body` | `src/server/src/http/account.rs` | Axum responde 400, 415 o 422 en texto plano por defecto, fuera del contrato | US-001 |
| «Una sola fila» garantizada por la base: clave fija `id INTEGER PRIMARY KEY CHECK (id = 1)` y el error de clave duplicada traducido a 409. Sin consulta previa | `src/server/migrations/0002_account.sql`, `src/server/src/store/account.rs` | Regla «una sola cuenta», atómica también con peticiones simultáneas (12 a la vez: un 201 y once 409) | US-001 |
| Sesión por cookie `aes_session` (`HttpOnly; SameSite=Strict; Path=/; Max-Age=34560000`, 400 días), que `GET /api/session` renueva con el mismo valor si la sesión es válida (ADR-003; las demás rutas no), valor aleatorio de 32 bytes; en la base solo su SHA-256 | `src/server/src/domain/session.rs`, `src/server/src/http/session_cookie.rs`, `src/server/src/http/session.rs` | Sesión por navegador hasta cerrar sesión (brief). `Secure` llega con HTTPS (EN-003) | US-001, US-026 |
| Cerrar sesión `DELETE /api/session` idempotente: 204 y la cookie borrada (`Max-Age=0`), también sin cookie o con una desconocida, nunca 401; con un fallo de la base, 503 **sin** tocar la cookie. En la web, todo lo que no sea 204 es un fallo y se sigue dentro | `src/server/src/http/session.rs`, `src/server/src/http/session_cookie.rs` (`clear_cookie`), `src/web/src/SignOutButton.tsx` | D-02 y AC-06 de US-003: nunca aparentar un cierre que no ocurrió, y una segunda pestaña no da error | US-003 |
| Contraseña solo como hash Argon2id (formato PHC), calculado en `spawn_blocking` | `src/server/src/domain/account.rs`, `src/server/src/http/account.rs` | Brief (Argon2id); el hash bloquea decenas de ms | US-001 |
| Reglas de entrada duplicadas en el cliente y el servidor, con el mismo conteo de caracteres (puntos de código Unicode) | `src/web/src/accountRules.ts`, `src/server/src/domain/account.rs` | El cliente da los errores sin llamar a la API; el servidor es la garantía | US-001 |
| Elemento de resultado enfocado tras un cambio de vista asíncrono: `tabIndex={-1}`, foco en un `useEffect` **solo si el cambio vino del formulario** (ref de origen); al recargar no se mueve | `src/web/src/App.tsx` | El control que se envió se desmonta al terminar la petición (WCAG 2.4.3) | US-001 |
| Errores por campo como descripción accesible (`aria-describedby` con solo los ids presentes, `aria-invalid`); el foco va al primer campo con error; sin región viva | `src/web/src/CreateAccountForm.tsx` | D-06; el error se lee al recibir el foco | US-001 |
| Indicador de ayuda como descripción del campo, no como región viva | `src/web/src/CreateAccountForm.tsx` | Una región viva se anunciaría en cada tecla | US-001 |
| Botón de acción `.action-button` y botón secundario `.secondary-button` | `src/web/src/styles/button.css` | Dos botones en la misma pantalla (antes `.retry`) | US-001 |
| Pruebas de aceptación con un servidor y una base nuevos por prueba cuando el elemento depende del estado de la base | `tests/acceptance/fixtures/app.ts` | US-001 necesita «sin cuenta» en cada prueba | US-001 |
| El puerto de cada worker de aceptación se calcula en un solo lugar | `tests/acceptance/support/ports.ts` | Las pruebas corren en paralelo y dos corridas pueden ir a la vez | CH-015 |
| El vencimiento de algo que guarda el servidor se prueba moviendo su fecha en la base de la prueba, sin esperar | `moveLockoutEnd` en `tests/acceptance/support/database.ts`; `src/server/tests/login.rs` | La hora del servidor es la de SQLite | CH-015 |
| Fallbacks del router de `/api`: ruta explícita `/api/` y `method_not_allowed_fallback` | `src/server/src/http/mod.rs` | `nest("/api")` no cubre la barra final, y Axum responde 405 sin cuerpo por defecto | EN-001 |
| Estado de petición con tres valores (`checking` / `ok` / `error`) en el componente dueño | `src/web/src/App.tsx` | Una sola pantalla y una sola llamada | EN-001 |
| Un módulo por llamada a la API, única pieza que conoce URL y forma de la respuesta | `src/web/src/api/` | Separar la entrada/salida de la presentación | EN-001 |
| Textos de la interfaz en un catálogo por pantalla, reunidos en `es.ts`; los componentes importan solo `es.ts` y ninguna clave se repite entre pantallas (`es.test.ts`) | `src/web/src/i18n/es.ts`, `src/web/src/i18n/es/` | Perfil: textos en catálogos desde el principio; sin biblioteca de i18n (D-05 de US-005). Por pantalla, para que dos historias no choquen | EN-001, CH-016 |
| Estilos: lo propio de una pantalla en su archivo y lo común por tipo, importados en orden desde `styles.css`; las pantallas van al final | `src/web/src/styles.css`, `src/web/src/styles/` | Dos historias no chocan en el mismo archivo; el orden de importación decide la cascada | CH-016 |
| Región viva única: un solo `role="status"` siempre montado cuyo texto cambia; el aviso de error en un `role="alert"` aparte, con su botón como hermano | `src/web/src/App.tsx` | Un lector de pantalla no siempre anuncia una región viva que se inserta ya con texto (WCAG 4.1.3); el `alert` no debe contener el control | EN-001 |
| Gestión del foco tras una acción que desmonta su control: el foco va al elemento de estado (`tabIndex={-1}`) **en el manejador del evento, antes del render** que desmonta el control; si la acción falla, vuelve al control; si funciona, se queda en el estado | `src/web/src/App.tsx` | Si se espera al efecto, el foco ya cayó a `body` (WCAG 2.4.3) | EN-001, ST-001 |
| Elemento de estado vacío fuera del flujo con una clase de ocultación visual (`status-empty`: absoluto, 1 px, `clip-path`), sin desmontarlo | `src/web/src/App.tsx`, `src/web/src/styles/text.css` | No suma `gap` y sigue en el árbol de accesibilidad para anunciar el siguiente texto | ST-001 |
| Inicio de sesión `POST /api/session`: 200 con una sesión **nueva** (las demás siguen); `invalid_credentials` (401) idéntico ante usuario, contraseña o campos incorrectos y sin cuenta; `too_many_attempts` (429) con `retryAfter` en el cuerpo y la cabecera `Retry-After` | `src/server/src/http/login.rs`, `src/server/src/http/error.rs` | D-03 y D-04 de US-002: no revelar cuál dato falló | US-002 |
| Contador global de intentos en una fila (`login_attempts`, `CHECK (id = 1)`); el fallo y el bloqueo se registran en un solo `UPDATE … RETURNING`; las fechas las calcula SQLite | `src/server/migrations/0003_login_attempts.sql`, `src/server/src/store/login_attempts.rs` | D-01 de US-002: una sola cuenta; el bloqueo sobrevive a reiniciar | US-002 |
| Un `tokio::sync::Mutex` en `LoginPolicy` atiende un intento de inicio de sesión a la vez, mantenido durante la verificación | `src/server/src/http/login.rs` | Comprobar bloqueo → verificar → registrar no es atómico; con intentos simultáneos se probarían más de 5 contraseñas (12 a la vez: 4 × 401 y 8 × 429) | US-002 |
| La contraseña se verifica siempre, también con un usuario distinto, y solo después se combinan los dos resultados | `src/server/src/domain/account.rs` (`credentials_match`) | El tiempo de respuesta no distingue usuario de contraseña | US-002 |
| Un dato guardado se compara con **la misma normalización con la que se guardó** (el usuario: `to_ascii_lowercase`, nunca `to_lowercase`) | `src/server/src/domain/account.rs` | F-2 de US-002: con Unicode, el signo Kelvin (U+212A) entraba como «k» | US-002 |
| `LOGIN_LOCKOUT_SECONDS`: entero de 1 a 31 536 000 (un año); fuera de ese rango, 60 | `src/server/src/config.rs` | Con valores enormes `strftime` devuelve NULL y el bloqueo fallaba abierto (F-1 de US-002) | US-002 |
| `SignInForm` con `focusOnMount`: el foco va a «Usuario» al montarse solo si se llegó por un 409 al crear la cuenta; tras un rechazo, a la contraseña (vacía); tras un bloqueo o un fallo, se queda en el botón | `src/web/src/SignInForm.tsx`, `src/web/src/App.tsx` | Nota de TASK-002 de US-002 | US-002 |
| Cuando una historia reemplaza la pantalla de otra, la regresión de la historia anterior comprueba solo el invariante que sigue valiendo (p. ej., «no aparece el formulario de crear cuenta»), tras un ancla positiva («Conectado con el servidor»), y la pantalla nueva la comprueba la suite de la historia nueva | `tests/acceptance/tests/us-001.spec.ts`, `us-002.spec.ts` | D-05 y D-08 de US-002: cambiar la regresión antes que el código dejó `dev` en rojo | US-002 |
| Contador dentro de un aviso vivo: el `role="alert"` se anuncia al insertarse (una `key` nueva por respuesta lo vuelve a insertar) y la parte que cambia va en un `<span aria-live="off">`. El final se anuncia en una región `aria-live="polite"` oculta, montada desde el principio y sin `role="status"` | `src/web/src/LockoutNotice.tsx`, `src/web/src/SignInForm.tsx` | Un lector de pantalla no debe oír cada segundo, y el único `status` es la línea de conexión | US-025 |
| Tiempo restante calculado desde la hora de fin (`Date.now()`), no restando 1 por vuelta: un intervalo de 250 ms y `visibilitychange` solo vuelven a calcularlo | `src/web/src/LockoutNotice.tsx` | Sigue siendo cierto tras una pestaña dormida o un equipo suspendido | US-025 |
| `formatDateTime(date, timeZone?)` es el único lugar que da formato a una fecha con hora: idioma fijo `'es'`, 24 h, zona del equipo. Las opciones van una a una, no con `dateStyle`/`timeStyle`, que en español dan la hora sin cero. Los textos que llevan fecha son funciones del catálogo | `src/web/src/i18n/es/dateTime.ts`, `src/web/src/i18n/es/tasks.ts` | Las fechas de inicio y fin (US-008, US-009) se leen igual; la zona se pasa solo en las pruebas | US-005 |
| La fecha de una tarea la fija SQLite y viaja como cadena ISO 8601 UTC (`createdAt`) sin que el servidor la interprete; la web la exige válida | `src/server/src/store/task.rs`, `src/web/src/api/task.ts` | Un solo reloj | US-005 |
| Tarjeta de tarea con texto (`.task-text`) y línea de datos (`<time className="task-meta">`) | `src/web/src/TaskPanel.tsx`, `src/web/src/styles/tasks.css` | `DESIGN.md`; las acciones de US-006 a US-009 se suman aquí | US-005 |
| Lista vacía: un texto que no es región viva, solo con la carga terminada bien y sin tareas | `src/web/src/TaskPanel.tsx` | Nunca decir que no hay tareas sin saberlo | US-005 |
| `TaskItem` como tarjeta de la tarea, con el estado de su acción local (`idle`, `starting`, `failed`); `TaskPanel` reemplaza la tarea por `id` sin reordenar | `src/web/src/TaskItem.tsx`, `src/web/src/TaskPanel.tsx` | Varias tareas pueden iniciarse a la vez (D-02 de US-008) | US-008 |
| Acción por tarea con reintentos fijos dentro de su función de la API: 3 intentos, esperas de 1000 y 2000 ms con `setTimeout`, solo tras red o 5xx; 401 → sesión perdida; otra respuesta → fallo | `src/web/src/api/startTask.ts` | D-04, D-05 y D-09 de US-008. Sin `retry` genérico: la segunda acción con reintentos decide si se extrae | US-008 |
| Botón en curso con `aria-disabled` y una ref que ignora el segundo clic | `src/web/src/TaskItem.tsx` | `disabled` pierde el foco | US-008 |
| Foco cuando el control se desmonta y lo que lo reemplaza nace en el mismo render: `flushSync` y el foco en el mismo manejador | `src/web/src/TaskItem.tsx` | El foco no cae a `body` esperando un efecto (WCAG 2.4.3) | US-008 |
| Acción idempotente en una sola sentencia: `UPDATE … SET x = COALESCE(x, ahora) … RETURNING` | `src/server/src/store/task.rs` | El segundo inicio no cambia la hora, también con peticiones a la vez (D-06 de US-008) | US-008 |

## Decidido no usar
| Patrón o abstracción | Motivo | Señal que haría reconsiderarlo | Desde |
|---|---|---|---|
| Biblioteca de i18n o de fechas en la web | Un solo idioma; `Intl` da formato a las fechas | El segundo idioma (US-023) | US-005 |
| Trait de repositorio o de «health checker» | Una sola implementación | Una segunda fuente de datos o pruebas que necesiten sustituir el almacén | EN-001 |
| Tipo de error global de la app con variantes «por si acaso» | `ApiError` solo construye lo que la API responde hoy | Errores de dominio que crucen varias capas (US-001) | EN-001 |
| Macros `query!` de SQLx | Exigen base de datos en tiempo de compilación. La feature `macros` sí se activa, porque `sqlx::migrate!` la necesita | Consultas complejas donde la comprobación en compilación compense el costo en la CI | EN-001 |
| `dotenvy` / archivos `.env` | La configuración entra por variables de entorno leídas solo en `main` | Un despliegue que no permita variables de entorno (SP-001) | EN-001 |
| Cliente HTTP genérico, `useFetch`, React Query | Una sola llamada | Tres o más llamadas con carga, error y reintento repetidos | EN-001 |
| Componentes reutilizables `Button`, `Card`, `Alert` | Una sola pantalla | La segunda pantalla con los mismos elementos (US-001) | EN-001 |
| Enrutador, contexto o estado global | Una sola pantalla sin sesión | Sesión de usuario (US-002) o una segunda ruta | EN-001 |
| Anillo de foco propio por tipo de elemento (p. ej. neutro para elementos de estado) | `DESIGN.md` define un solo anillo; decisión del responsable del producto en BUG-001 | Un cambio de la dirección visual | ST-001 |
| `display: none`, `hidden` o `:empty` para ocultar una región viva vacía | Las dos primeras la sacan del árbol de accesibilidad; `:empty` depende de que React no cree un nodo de texto | — | ST-001 |
| Hook de foco (`useFocus…`) o componente `<Status>` | Una sola pantalla | La segunda pantalla con estado y reintento | ST-001 |
| `axum-extra` u otra biblioteca de cookies | Leer una cookie y escribir un `Set-Cookie` son pocas líneas | Varias cookies o atributos que cambien por entorno (EN-003) | US-001 |
| `chrono`, `time` o `uuid` | SQLite pone las fechas (`DEFAULT strftime(…)`) y la cuenta tiene clave fija | Fechas calculadas en el dominio (US-008, inicio de una tarea) | US-001 |
| Traits de «hasher» o de generador de tokens | Una sola implementación | Pruebas que necesiten un hash determinista | US-001 |
| Biblioteca de formularios o de validación (`react-hook-form`, `zod`) y componentes `Field` o `PasswordInput` | Un formulario de tres campos; con el de inicio de sesión (US-002), los campos no son los mismos: el de crear tiene dos contraseñas, indicador y reglas, y el de iniciar, una sola sin reglas | Un tercer formulario con contraseña (p. ej., cambiarla) | US-001, US-002 |
| Límite de intentos por dirección IP o por cliente | Una sola cuenta en local; el contador global basta (D-01 de US-002) | Publicar en internet (EN-003) | US-002 |
| Hook `useCountdown` o contador genérico | Un solo uso: el aviso de espera | El reloj de una tarea en curso (US-008), que cuenta hacia arriba | US-025 |
| `--danger` en los errores de un formulario | `DESIGN.md` lo reserva para la papelera; el error va en `--ink` 600 y el campo con borde de 2 px `--ink` | Un cambio de la dirección visual | US-001 |
| `disabled` en un botón de envío en curso | Pierde el foco; se ignora el segundo envío con una ref | — | US-001 |
| `aria-pressed` en un botón cuyo nombre cambia («Mostrar» / «Ocultar») | Combinar los dos confunde al lector de pantalla | — | US-001 |

## Huecos conocidos (para la próxima nota que toque la zona)
| Hueco | Dónde | Qué decidir | Desde |
|---|---|---|---|
| Con la cuenta ya creada, `POST /api/account` calcula el hash Argon2id (unos 19 MiB, decenas de ms) antes de responder 409 | `src/server/src/http/account.rs` | Antes de EN-003: un límite de peticiones o una comprobación barata previa (la clave fija sigue siendo la garantía) | US-001 (F-2 de TASK-001) |
| Un `invalid` del servidor con `fields` vacío o con claves desconocidas no muestra ningún error ni aviso en el formulario | `src/web/src/CreateAccountForm.tsx` | Mostrar el aviso de fallo general; hoy no ocurre, porque el servidor siempre indica el campo | US-001 (verificación de TASK-002) |
| Al juntar la carga de la lista con lo que hay en pantalla (`mergeLoaded`) gana la copia del servidor: una tarea agregada e iniciada mientras la lista cargaba podría volver a mostrar «Iniciar» (no reproducido; pulsar de nuevo es inocuo) | `src/web/src/TaskPanel.tsx` | Que una tarea iniciada localmente conserve su `startedAt`; en US-027 o US-009 | US-008 (F-3 de TASK-001) |
| Las pruebas que cuentan elementos globales (migraciones, rutas) o cuyo camino depende del componente que cambia rompen tareas que no las tienen en la superficie | Notas de diseño | Incluirlas en la superficie al escribir la nota (FL-006) | US-001 |

## Cómo se aplica el nivel 1 en este proyecto
- **Configuración:** `Config::from_env()` se lee una vez en `main` y se pasa por parámetro; ningún otro módulo lee variables de entorno. `AppState` lleva lo que los handlers y el router necesitan (`pool` y `web_dist`).
- **Acceso a datos:** solo `store/` conoce `SqliteConnectOptions` y el SQL; los handlers de `http/` llaman a funciones de `store`.
- **Pruebas del servidor:** `http::app(state)` con `tower::ServiceExt::oneshot`, sin abrir puertos, con base SQLite temporal (`tempfile`).
- **Helpers de pruebas:** uno que usan dos archivos vive en el módulo compartido de su conjunto y se importa: `tests/acceptance/support/` (aceptación), `src/server/tests/common/` (servidor), `src/web/src/test/` (web). No se unen los archivos de `src/server/tests/` en un solo crate, para conservar `cargo test --test <archivo>` (CH-009).
- **Web:** los componentes no llaman a `fetch`; usan el módulo de `src/web/src/api/`. Sin estilos en línea ni textos en el JSX.
- **Foco:** un solo anillo para todo, la regla global `:focus-visible` de 3 px `--action` con `outline-offset: 2px` (`DESIGN.md`), también para el elemento de estado enfocado por programa; con ratón no se dibuja (`:focus:not(:focus-visible) { outline: none }`). Ningún elemento define su propio anillo.

## Reglas del nivel 1 cubiertas por la CI
| Regla | Herramienta y configuración |
|---|---|
| Formato del servidor | `cargo fmt --check` |
| Sin `unwrap`/`expect` fuera de pruebas | `[lints.clippy] unwrap_used = "deny"`, `expect_used = "deny"`; `clippy.toml` los permite en pruebas |
| Lints del servidor | `cargo clippy --all-targets --locked -- -D warnings` |
| Tipos y lint de la web | `tsc --noEmit` (estricto, `noUncheckedIndexedAccess`); ESLint con `typescript-eslint` `strict` y `react-hooks` |
| Dependencias | `cargo audit`; `npm audit --audit-level=high` |
| Accesibilidad de cada pantalla | axe en la aceptación (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`) |
