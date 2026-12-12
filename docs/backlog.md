# Backlog — aes-todo (nombre provisional)

Única fuente de verdad del backlog (AES 02 §11). Las vistas (tablero HTML, GitHub Projects, Trello…) se generan desde aquí, en una sola dirección. Los cambios entran por PR.

**Visión:** una lista de tareas personal, protegida con contraseña, que guarda todo en el servidor para que nada se pierda al cerrar o borrar el navegador, organiza las tareas en proyectos con subtareas y etiquetas, y mide cuánto tardó cada una desde que se inició hasta que se completó.
**Stack:** Rust (Axum + SQLx) + SQLite; web con React + TypeScript + Vite (ADR-001)

## Releases
| Release | Objetivo (lo que el usuario ya puede hacer) | Estado |
|---|---|---|
| REL-001 | Entrar con su contraseña, anotar, editar y eliminar tareas que no se pierden, y ver cuánto tardó en completar cada una (en local) | Liberado (v1.0.0) |
| REL-002 | Organizar las tareas en proyectos con subtareas y etiquetas de color, reabrirlas y recuperar lo eliminado | Previsto |
| REL-003 | Usar la app desde cualquier equipo por internet, en modo oscuro o en inglés, con respaldo diario | Previsto |

Solo el release en curso está comprometido; los siguientes son una previsión (AES 02 §12).

## Elementos
| ID | Tipo | Epic | Título | Requiere | Puntos | Prioridad | Release | Severidad | Estado |
|---|---|---|---|---|---|---|---|---|---|
| EN-001 | Enabler | — | Para que las historias se puedan probar de punta a punta, necesitamos el servidor Axum con SQLite entregando la web React, con una prueba de punta a punta y la CI en verde | — | 3 | P0 | REL-001 | — | Released |
| US-001 | Historia | Acceder | Como dueño de la app, quiero crear mi cuenta la primera vez que la abro, para que nadie más pueda reclamarla | EN-001 | 3 | P1 | REL-001 | — | Released |
| US-002 | Historia | Acceder | Como dueño de la app, quiero iniciar sesión con mi usuario y contraseña, para que solo yo vea mis tareas | US-001 | 3 | P1 | REL-001 | — | Released |
| US-003 | Historia | Acceder | Como dueño de la app, quiero cerrar sesión, para que nadie use mi cuenta en un equipo que no es mío | US-002 | 1 | P1 | REL-001 | — | Released |
| US-004 | Historia | Gestionar tareas | Como dueño de la app, quiero crear una tarea con un texto, para no olvidar lo que tengo que hacer | US-002 | 3 | P1 | REL-001 | — | Released |
| US-005 | Historia | Gestionar tareas | Como dueño de la app, quiero ver mis tareas con su fecha de creación, para saber qué tengo pendiente y desde cuándo | US-004 | 2 | P1 | REL-001 | — | Released |
| US-006 | Historia | Gestionar tareas | Como dueño de la app, quiero editar el texto de una tarea, para corregirla o precisarla | US-005 | 3 | P1 | REL-001 | — | Released |
| US-007 | Historia | Gestionar tareas | Como dueño de la app, quiero eliminar una tarea, para quitar de mi lista lo que ya no aplica sin perderlo del todo | US-005 | 5 | P1 | REL-001 | — | Released |
| US-008 | Historia | Medir el tiempo | Como dueño de la app, quiero iniciar una tarea, para que empiece a contar el tiempo que me toma | US-005 | 2 | P1 | REL-001 | — | Released |
| US-009 | Historia | Medir el tiempo | Como dueño de la app, quiero completar una tarea y ver cuánto duró, para saber cuánto me tomó de verdad | US-008 | 5 | P1 | REL-001 | — | Released |
| US-010 | Historia | Organizar en proyectos | Como dueño de la app, quiero agregar subtareas a una tarea, para dividir un proyecto en pasos pequeños | US-005 | 3 | P2 | REL-002 | — | Draft |
| US-011 | Historia | Organizar en proyectos | Como dueño de la app, quiero ver cuántas subtareas de un proyecto llevo completas, para saber cuánto me falta | US-010, US-009 | 2 | P2 | REL-002 | — | Draft |
| US-012 | Historia | Organizar en proyectos | Como dueño de la app, quiero que una tarea padre se complete sola al completar todas sus subtareas, para no tener que marcarla a mano | US-011 | 3 | P2 | REL-002 | — | Draft |
| US-013 | Historia | Organizar en proyectos | Como dueño de la app, quiero ver cuánto duró un proyecto completo, para saber cuánto me tomó en total | US-012 | 2 | P2 | REL-002 | — | Draft |
| US-014 | Historia | Medir el tiempo | Como dueño de la app, quiero reabrir una tarea completada, para corregir si la marqué por error | US-009 | 2 | P2 | REL-002 | — | Draft |
| US-015 | Historia | Gestionar tareas | Como dueño de la app, quiero ver la papelera, para saber qué eliminé | US-007 | 2 | P2 | REL-002 | — | Draft |
| US-016 | Historia | Gestionar tareas | Como dueño de la app, quiero restaurar una tarea de la papelera, para recuperar lo que eliminé por error | US-015 | 2 | P2 | REL-002 | — | Draft |
| US-017 | Historia | Gestionar tareas | Como dueño de la app, quiero borrar definitivamente una tarea de la papelera, para deshacerme de lo que ya no quiero guardar | US-015 | 2 | P2 | REL-002 | — | Draft |
| US-018 | Historia | Etiquetar | Como dueño de la app, quiero crear una etiqueta con un color, para clasificar mis tareas a mi manera | US-002 | 3 | P2 | REL-002 | — | Released |
| US-019 | Historia | Etiquetar | Como dueño de la app, quiero ponerle una o varias etiquetas a una tarea, para distinguirla a simple vista | US-018, US-005 | 3 | P2 | REL-002 | — | Draft |
| US-020 | Historia | Etiquetar | Como dueño de la app, quiero cambiar el nombre o el color de una etiqueta, para ajustar mi clasificación | US-018 | 2 | P2 | REL-002 | — | Draft |
| US-021 | Historia | Etiquetar | Como dueño de la app, quiero eliminar una etiqueta, para quitar las que ya no uso | US-019 | 2 | P2 | REL-002 | — | Draft |
| US-022 | Historia | Personalizar | Como dueño de la app, quiero usarla en modo oscuro, para trabajar cómodo con poca luz | EN-001 | 3 | P3 | REL-003 | — | Draft |
| US-023 | Historia | Personalizar | Como dueño de la app, quiero usarla en inglés, para elegir el idioma en que la leo | EN-001 | 3 | P3 | REL-003 | — | Draft |
| US-024 | Historia | Acceder | Como dueño de la app, quiero recuperar mi contraseña por correo, para volver a entrar si la olvido | US-002, SP-001 | 5 | P3 | REL-003 | — | Draft |
| US-025 | Historia | Acceder | Como dueño de la app, quiero ver bajar cada segundo el tiempo que falta para volver a intentar, para saber exactamente cuándo puedo entrar | US-002 | 1 | P1 | REL-001 | — | Released |
| US-026 | Historia | Acceder | Como dueño de la app, quiero seguir dentro aunque cierre el navegador por completo, para no escribir mi contraseña cada vez | US-003 | 1 | P2 | REL-002 | — | Released |
| US-027 | Historia | Medir el tiempo | Como dueño de la app, quiero deshacer el inicio de una tarea, para corregir si la inicié por error | US-008, US-009 | 2 | P1 | REL-001 | — | Released |
| US-028 | Historia | Medir el tiempo | Como dueño de la app, quiero ver correr el tiempo de las tareas que tengo en curso, para saber cuánto llevo sin esperar a completarlas | US-009 | 3 | P2 | REL-002 | — | Draft |
| SP-001 | Spike | Operar | Para publicar la app, necesitamos decidir dónde corre (plataforma, costo, disco persistente, HTTPS) | EN-001 | 2 | P3 | REL-003 | — | Draft |
| EN-002 | Enabler | Operar | Para que los datos no se pierdan aunque falle el servidor, necesitamos un respaldo diario automático de la base de datos que se pueda restaurar | SP-001 | 3 | P3 | REL-003 | — | Draft |
| EN-003 | Enabler | Operar | Para abrir la app desde cualquier equipo, necesitamos publicarla en internet con HTTPS | SP-001, EN-002 | 5 | P3 | REL-003 | — | Draft |
| BUG-001 | Defecto | — | El texto «Conectado con el servidor» enfocado muestra un anillo gris en vez del de DESIGN.md | EN-001 | 1 | P2 | REL-001 | Menor | Released |
| BUG-002 | Defecto | — | Tras reintentar con el ratón, el texto «Conectado con el servidor» queda con recuadro de foco | EN-001 | 1 | P2 | REL-001 | Menor | Released |
| BUG-003 | Defecto | — | Con el aviso visible la tarjeta deja un hueco, y mientras dice «Conectando…» el foco queda fuera de los controles | EN-001 | 1 | P2 | REL-001 | Menor | Released |
| ST-001 | Lote | — | Lote de estabilización tras EN-001: BUG-001, BUG-002 y BUG-003 | EN-001 | 2 | P1 | REL-001 | — | Released |
| BUG-004 | Defecto | — | La comprobación de tiempo de la suite de US-001 (`CH-001.verify`) falla a veces en local cuando varios roles corren pruebas a la vez | CH-001 | 1 | P2 | REL-001 | Menor | Released |
| BUG-005 | Defecto | — | Un comentario de documentación de `credentials_match` mide 118 columnas, contra las 100 del resto del código | US-002 | 1 | P3 | REL-001 | Menor | Released |
| BUG-006 | Defecto | — | Si la base falla al cerrar la sesión, el registro del servidor dice «no se pudo consultar la sesión» | US-003 | 1 | P3 | REL-001 | Menor | Released |
| BUG-007 | Defecto | — | Si la cuenta regresiva llega a 0 con un intento en curso y ese intento falla, el texto oculto «Ya se puede intentar de nuevo.» queda desactualizado | US-025 | 1 | P3 | REL-001 | Menor | Released |
| BUG-008 | Defecto | — | La prueba del redondeo de los segundos de bloqueo falla a veces en la CI, porque depende de que dos consultas ocurran con menos de 200 ms de diferencia | US-002 | 1 | P1 | REL-001 | Media | Released |
| BUG-009 | Defecto | — | Iniciar una tarea con su número escrito como «+2» o «002» la inicia igual, en vez de responder que no existe | US-008 | 1 | P3 | REL-001 | Menor | Released |
| BUG-010 | Defecto | — | En una tarea completada, la línea «Duró …» queda más separada que las otras fechas y agranda la tarjeta | US-009 | 1 | P3 | REL-001 | Menor | Released |
| BUG-011 | Defecto | — | En la web, guardar y completar una tarea usan una función llamada «mostrar iniciada», que solo reemplaza la tarea por su número | US-009 | 1 | P3 | REL-001 | Menor | Released |
| BUG-012 | Defecto | — | Si se elimina otra tarea mientras «Deshacer» está en curso, la tarea recuperada puede no verse hasta recargar | US-007 | 1 | P3 | REL-001 | Menor | Released |
| ST-002 | Lote | — | Lote de estabilización tras US-003: BUG-004, BUG-005 y BUG-006 | US-003 | 2 | P1 | REL-001 | — | Released |
| CH-001 | Chore | — | Para que los roles reciban la retroalimentación rápido, necesitamos el presupuesto y las reglas de velocidad (05 §13) en el perfil y un fixture de aceptación que arranque el servidor ya compilado | US-001 | 1 | P1 | REL-001 | — | Released |
| CH-002 | Chore | — | Para que la CI vuelva a aceptar PR hacia `dev`, necesitamos actualizar `cross-spawn` y `minimatch` en el lockfile de la web a versiones sin avisos de seguridad | — | 1 | P0 | REL-001 | — | Released |
| CH-003 | Chore | — | Para que un aviso nuevo de seguridad no bloquee PR que no cambian dependencias, necesitamos actualizar AES a 2.4.0 y mover `npm audit` a `ci/audit.sh` | — | 1 | P1 | REL-001 | — | Released |
| CH-004 | Chore | — | Para que un aviso nuevo del registro de Rust no bloquee PR que no cambian dependencias, necesitamos auditar el servidor con `cargo audit` desde `ci/audit.sh`, como ya se hace con npm | EN-001 | 1 | P1 | REL-001 | — | Released |
| CH-005 | Chore | — | Para seguir al día con el método, necesitamos actualizar AES a 2.4.1 y adoptar su `ci/audit.sh` (una herramienta que falta falla en vez de saltarse la auditoría) | — | 1 | P2 | REL-001 | — | Released |
| CH-006 | Chore | — | Para que ninguna parte del stack pase en verde sin revisarse, necesitamos actualizar AES a 2.5.0 y pasar las revisiones y la auditoría de Rust y Node a su adaptador del stack (`ci/stack.sh` y `.github/actions/aes-stack`) | EN-001 | 1 | P1 | REL-001 | — | Released |
| CH-007 | Chore | — | Para seguir al día con el método, necesitamos actualizar AES a 2.6.1 con `aes-update.sh` | — | 1 | P2 | REL-001 | — | Released |
| CH-008 | Chore | — | Para seguir al día con el método, necesitamos actualizar AES a 2.6.2 con `aes-update.sh` | — | 1 | P2 | REL-001 | — | Released |
| CH-009 | Chore | — | Para que los PR de pruebas sean cortos y se puedan leer, necesitamos mover los helpers repetidos de las pruebas a un módulo compartido por conjunto y que `playwright.config.ts` lea `AES_EXPECT_TIMEOUT` | US-003 | 1 | P1 | REL-001 | — | Released |
| CH-010 | Chore | — | Para que el servidor no dependa de una versión con avisos de seguridad, necesitamos actualizar `serde_json` a 1.0.157 o posterior | — | 1 | P1 | REL-001 | — | Released |
| CH-011 | Chore | — | Para seguir al día con el método, necesitamos actualizar AES a 2.6.4 con `aes-update.sh` | — | 1 | P2 | REL-001 | — | Released |
| CH-012 | Chore | — | Para seguir al día con el método, necesitamos actualizar AES a 2.6.5 con `aes-update.sh` | — | 1 | P2 | REL-001 | — | Released |
| CH-013 | Chore | — | Para seguir al día con el método, necesitamos actualizar AES a 2.7.0 con `aes-update.sh` | — | 1 | P2 | REL-001 | — | Released |
| CH-014 | Chore | — | Para seguir al día con el método, necesitamos actualizar AES a 2.7.2 con `aes-update.sh` | — | 1 | P2 | REL-001 | — | Released |
| CH-015 | Chore | — | Para que la CI baje de 5 minutos y las pruebas de dos orquestadores corran a la vez en lugar de por turnos, necesitamos que las pruebas de aceptación corran en paralelo, con puertos propios (`AES_PORT_5080`) y sin depender del reloj real | CH-019 | 2 | P1 | REL-001 | — | Released |
| CH-016 | Chore | — | Para que dos historias no choquen siempre en los mismos archivos, necesitamos dividir `es.ts` y `styles.css` de la web por pantalla | — | 1 | P2 | REL-001 | — | Released |
| CH-017 | Chore | — | Para seguir al día con el método, necesitamos actualizar AES a 2.7.3 con `aes-update.sh` | — | 1 | P2 | REL-001 | — | Released |
| CH-018 | Chore | — | Para seguir al día con el método, necesitamos actualizar AES a 2.8.0 con `aes-update.sh` | — | 1 | P2 | REL-001 | — | Released |
| CH-019 | Chore | — | Para que cada corrida de CI tarde menos, necesitamos optimizar Argon2 en la compilación de desarrollo y preparar los navegadores de las pruebas sin descargarlo todo cada vez | — | 1 | P1 | REL-001 | — | Released |
| CH-020 | Chore | — | Para que los roles vean en local lo que rechazaría la revisión, necesitamos que `ci/validate.sh` compruebe el ancho de los comentarios, el nombre de las migraciones, las capas del servidor y el formato de la web | — | 1 | P2 | REL-001 | — | Released |
| CH-021 | Chore | — | Para seguir al día con el método, necesitamos actualizar AES a 2.8.1 con `aes-update.sh` | — | 1 | P2 | REL-001 | — | Released |
| CH-022 | Chore | — | Para seguir al día con el método, necesitamos actualizar AES a 2.9.0 con `aes-update.sh` | — | 1 | P2 | REL-001 | — | Released |
| CH-023 | Chore | — | Para seguir al día con el método, necesitamos actualizar AES a 2.9.2 con `aes-update.sh` | — | 1 | P2 | REL-001 | — | Released |
| CH-024 | Chore | — | Para seguir al día con el método, necesitamos actualizar AES a 2.10.0 con `aes-update.sh` | — | 1 | P2 | REL-001 | — | Released |
| CH-025 | Chore | — | Para seguir al día con el método, necesitamos actualizar AES a 2.11.0 con `aes-update.sh` | — | 1 | P2 | REL-001 | — | Released |
| CH-026 | Chore | — | Para seguir al día con el método, necesitamos actualizar AES a 2.12.0 con `aes-update.sh` | — | 1 | P2 | REL-001 | — | Released |
| CH-027 | Chore | — | Para que el orquestador no trabaje dentro de un worktree, necesitamos que `bash-guard.sh` bloquee también un `cd` cuyo destino es una variable (FL-BUG-012-1) | — | 1 | P3 | REL-001 | — | Released |
| CH-028 | Chore | — | Para seguir al día con el método, necesitamos actualizar AES a 2.12.1 con `aes-update.sh` | — | 1 | P2 | REL-001 | — | Released |
| CH-029 | Chore | — | Para que la revisión del arnés vea el formato de la web, necesitamos que `ci/stack.sh` nombre la comprobación de Prettier en lugar de dejarla dentro de `npm run lint` | — | 1 | P3 | REL-002 | — | Draft |
| CH-030 | Chore | — | Para que dos historias no choquen siempre en los mismos archivos, necesitamos dividir `TaskPanel.tsx`, sus pruebas, `test/responses.ts` e `i18n/es/tasks.ts` por funcionalidad | — | 1 | P2 | REL-002 | — | Draft |
| CH-031 | Chore | — | Para seguir al día con el método, necesitamos actualizar AES a 2.12.2 con `aes-update.sh` | — | 1 | P2 | REL-002 | — | Aceptada |

## Epics
| Epic | Lo que el usuario hace |
|---|---|
| Acceder | Crea su única cuenta, entra con su contraseña y cierra la sesión |
| Gestionar tareas | Crea, ve, edita y elimina tareas; recupera o borra lo eliminado desde la papelera |
| Medir el tiempo | Inicia una tarea, la completa y ve cuánto duró (días, horas, minutos, segundos); la reabre si se equivocó |
| Organizar en proyectos | Agrupa subtareas bajo una tarea padre (dos niveles) y ve su avance y su duración |
| Etiquetar | Crea etiquetas de color y se las pone a sus tareas |
| Personalizar | Elige modo oscuro e idioma (español o inglés) |
| Operar | La app corre en internet con respaldo diario |

## Notas
- US-001: solo puede existir una cuenta; después de creada, la pantalla de crear cuenta deja de estar disponible.
- US-002: reemplaza «La cuenta ya está creada.» por el formulario de inicio de sesión; revisar también la prueba de AC-05 de US-001 (D-01, D-12 de US-001).
- US-024: decidida en el refinamiento de US-002 (D-02). Hoy la cuenta no guarda correo ni la app envía mensajes: la historia incluye registrar el correo de la cuenta y elegir un proveedor de envío (integración nueva), y su enlace solo sirve con la app publicada (SP-001).
- BUG-004: lo encontró el verificador de TASK-001 de US-002 (F-3), con dos corridas seguidas: 138 s con 3 fallos y luego 67 s con 1 fallo. En la CI pasa. Probable causa: el verificador y el orquestador corrían pruebas al mismo tiempo en el mismo puerto (FL-017). Se corrige con el control P9 de la retrospectiva de US-002 y se confirma con 10 corridas sin fallo.
- BUG-005: F-4 del verificador de TASK-001 de US-002, en `src/server/src/domain/account.rs:78`. `cargo fmt` no reparte los comentarios en varias líneas.
- BUG-006: F-2 del verificador de TASK-001 de US-003, en `src/server/src/http/session.rs`: `sign_out` y `get_session` comparten `database_unavailable`. Se corrige con un mensaje que diga qué operación falló. Sin efecto para el usuario.
- BUG-007: F-1 del verificador de TASK-001 de US-025 (AC-05), en `src/web/src/SignInForm.tsx`: `waitOver` se vacía al enviar, pero no al llegar la respuesta. Visto leyendo el código, sin reproducir. Solo lo encontraría quien recorra la pantalla con un lector; no se ve ni se vuelve a anunciar. Viene de un hueco de la nota de diseño. Correcto: un rechazo, un bloqueo o un fallo deja vacía la región. Queda para el siguiente lote de estabilización.
- BUG-008: falló en la CI del PR #79 (solo documentación) y pasó al relanzarla. Es `los_segundos_que_faltan_se_redondean_hacia_arriba_y_valen_al_menos_uno`, en `src/server/src/store/login_attempts.rs`: guarda un bloqueo de 0,2 s con el reloj real y, si la consulta siguiente tarda más, recibe `None` en vez de `Some(1)`; la comprobación de 1,5 s tiene el mismo problema, con 500 ms de margen. Causa deducida del código y del registro, sin reproducir. El producto funciona bien; es Media, decidida por el responsable del producto, porque puede bloquear cualquier PR al azar. Propuesta: pasar el redondeo a una función sin reloj y probarla con valores fijos.
- CH-002: `npm audit --audit-level=high` de `src/web` empezó a fallar en toda la CI por avisos nuevos de `cross-spawn` (crítica) y `minimatch` (baja), dependencias de desarrollo de `eslint`. Se corrige solo en el lockfile y en un único PR `qa/CH-002` (D-02).
- CH-003: T0 de mantenimiento (04 §10), el primero del proyecto: un solo PR `chore/CH-003-aes-2.4.0`, sin historia, QA ni verificador; la CI es la comprobación.
- CH-004: T0 de mantenimiento (04 §10), continuación de CH-003: un solo PR `chore/CH-004-cargo-audit`. Cambia `ci/audit.sh`, el perfil y los dos workflows (`aes.yml`, `aes-audit.yml`, que aplica el humano con `aes-workflow.sh`). Depende de que el PR que actualiza `EN-001.verify` y la decisión D-13 de EN-001 se integre antes, porque la CI toma esa comprobación de `dev`.
- CH-005: T0 de mantenimiento (04 §10): un solo PR `chore/CH-005-aes-2.4.1`, abierto con `agent-gh.sh` para que el humano pueda aprobarlo. `ci/audit.sh` adopta el de la semilla de 2.4.1 (sin el ejemplo .NET); `aes-audit.yml` y `aes.yml` no cambian; el `CLAUDE.md.aes-new` solo difería en el idioma y en la versión. Las comprobaciones que lee la actualización (`CH-002.verify`, `EN-001.verify`) se ejecutan sobre el árbol resultante.
- CH-006: T0 de mantenimiento (04 §10): un solo PR `chore/CH-006-aes-2.5.0`, abierto con `agent-gh.sh`. `ci/validate.sh` pasa a `stack_validate`, la auditoría a `npm_audit` y `cargo_audit` (`ci/stack.sh`), y los pasos de Rust y Node de los dos workflows a `.github/actions/aes-stack`; `ci/validate.sh` y `ci/audit.sh` quedan como alias del adaptador. `bash ci/stack-check.sh --tools` en verde: ecosistemas npm y cargo; lenguajes rust, typescript, javascript y sql (las migraciones las aplican las pruebas del servidor). `aes.yml` y `aes-audit.yml` los aplica el humano con `aes-workflow.sh`. Depende de dos PR `spec/` integrados antes: `EN-001.verify` (D-14 de EN-001) y `CH-002.verify`, porque la CI toma esas comprobaciones de `dev`.
- CH-010: T0 de mantenimiento (04 §10). `cargo audit` da dos avisos del 2026-12-06 sobre `serde_json` 1.0.154: RUSTSEC-2026-0650 (leer JSON no confiable puede desbordar la pila) y RUSTSEC-2026-0649 (en ciertos casos se salta la validación). No se ha comprobado si la app es vulnerable. Se corrige en `src/server/Cargo.lock`. No bloquea los PR que no cambian dependencias, pero sí un release.
- CH-015: hoy el puerto 5080 está fijo en `tests/acceptance/fixtures/app.ts` y `tests/acceptance/playwright.config.ts`. Al leer `AES_PORT_5080`, `aes-lock.sh` activa solo las corridas en paralelo. Al hacerlo, revisar también la lista de la migración de AES, `AES_SERVER_ENV` en `.claude/aes.env` y el proxy de `src/web/vite.config.ts`. Ampliado en la auditoría del harness (2026-12-08; `aes-harness`, puntos 1, 4, 6 y 10): varios workers, cada uno con su puerto (`AES_PORT_5080` más el índice del worker); una sola compilación por corrida, porque hoy la repetiría cada worker; espera de arranque corta en vez de 500 ms; `login.rs` y la prueba de AC-05 de US-002 sin esperas con el reloj real, que podrían fallar con la máquina cargada. `CH-001.verify` deja de repetir la suite de US-001 (23 s por corrida) y de exigir la compilación en `app.ts`. Actualiza «Feedback speed» en el perfil. Va después de CH-019, porque Argon2 sin optimizar ocupa la CPU que necesitan los workers.
- CH-016: T0 de mantenimiento (04 §10), todo con Claude; punto 14 de `aes-harness`. `src/web/src/i18n/es.ts` y `src/web/src/styles.css` quedan como índices, así que no cambia ninguna importación. Sin cambio de comportamiento ni de apariencia.
- CH-019: T0 de mantenimiento (04 §10); puntos 1 y 5 de `aes-harness`. `argon2` y `blake2` se optimizan al desarrollar y probar (`.cargo/config.toml`): en local, las pruebas del servidor pasan de 16,5 a 7,2 s. Los picos de 105 y 190 s al preparar Playwright eran `apt` (`--with-deps`) con un espejo lento, no los navegadores: `aes.yml` deja de usarlo (lo aplica el humano con `aes-workflow.sh`). Los navegadores van en caché en `.github/actions/aes-stack`. Fuera: cargo-audit (tarda menos de 1 s) y Semgrep (unos 15 s y solo en las tareas; se instala en `aes.yml` antes que el stack, y conviene proponerlo a AES).
- CH-020: T0 de mantenimiento (04 §10), todo con Claude; puntos 7 y 8 de `aes-harness`, y FL-023. El ancho se mide con `ci/aes-comment-width.sh 100 src`. Capas: `domain` no depende de Axum ni de SQLx. El formato de la web, con Prettier dentro de `npm run lint`: dependencia de desarrollo aprobada por el responsable del producto (2026-12-08). Con 100 columnas, el reformateo quedó en 15 archivos, en su propio commit (`struct:`).
- CH-027: resuelto sin trabajo propio por CH-028 (AES 2.12.1): `bash-guard.sh` ya rechaza al orquestador un `cd`, `pushd` o `Set-Location` cuyo destino lleva `$` o comillas invertidas (FL-BUG-012-1). Comprobado el 2026-12-11 con 15 comandos: los de destino variable y los de ruta a un worktree se bloquean; `cd src/web`, `cd ~` y `git -C "$p"` pasan.
- CH-029: hueco 8 de `aes-harness.sh --gaps` en REL-001. Prettier sí corre (`npm run lint`), pero `ci/stack.sh` no lo nombra, así que la revisión no lo encuentra.
- CH-030: hueco 14 de `aes-harness.sh --gaps` en REL-001: en los últimos 12 PR de tareas, `TaskPanel.tsx` y su prueba los tocaron 6, `test/responses.ts` y `i18n/es/tasks.ts` 5. Como CH-016, sin cambio de comportamiento.
- US-025: pedida por el responsable del producto al aceptar US-002 (2026-11-29). En US-002, el aviso «Demasiados intentos fallidos. Se puede intentar de nuevo en N segundos.» muestra un número fijo. Aquí el número baja cada segundo hasta 0, y entonces el aviso desaparece. Solo cambia el número: no se recarga la página ni se rehace el formulario.
- US-026: salió del refinamiento de US-003 (D-04). La sesión dura hasta cerrarla, aunque se cierre el navegador (ADR-003).
- US-027: salió del refinamiento de US-008 (D-03). La tarea vuelve a quedar sin iniciar.
- US-028: salió del refinamiento de US-009 (D-09). La tarjeta «En curso» de `DESIGN.md` (contador en vivo HH:MM:SS y «Completar») supone una sola tarea en curso, y puede haber varias a la vez (D-02 de US-008): la historia decide su forma, y cambiar `DESIGN.md` es una decisión del humano.
- BUG-010: F-1 de la verificación de US-009/TASK-002. «Duró …» es un `<p className="task-meta">` y `.task-meta` (`src/web/src/styles/tasks.css`) no anula el margen por defecto del `<p>`; las demás líneas son `<time>`, sin margen. Hueco de la nota de diseño. Propuesta: `.task-meta { margin: 0; }`.
- BUG-011: F-3 de la verificación de US-009/TASK-002. En `src/web/src/TaskPanel.tsx`, `showSaved` (desde US-006) y `showCompleted` llaman a `showStarted`, que solo reemplaza la tarea por `id`. Sin efecto para el usuario. Propuesta: renombrarla a `replaceTask` en un commit `struct:`. Corregido en US-027/TASK-002 (`44b7d52`, D-10 de US-027).
- BUG-012: F-2 de la verificación de US-007/TASK-003, visto leyendo el código, sin reproducir. Si se confirma otra eliminación con la petición a «Deshacer» en vuelo (hasta 3 intentos, unos 3 s), el aviso nuevo desmonta el anterior y `DeletedNotice` descarta la respuesta: si el servidor restauró la primera tarea, la pantalla la sigue mostrando eliminada y reaparece al recargar. No se pierde nada. Propuesta: que `TaskPanel` reciba el resultado de `restore` aunque el aviso ya no esté.
- BUG-009: F-2 de la verificación de US-008/TASK-001. `str::parse::<i64>` acepta `+` y ceros a la izquierda: `POST /api/tasks/+2/start` inicia la tarea 2. Sin impacto de seguridad (una sola cuenta, inicio idempotente). Propuesta: el id en forma decimal canónica (`[1-9][0-9]*`); cualquier otra forma → 404.
- EN-003: antes de publicar, limitar los intentos de crear cuenta e iniciar sesión, porque cada intento calcula un hash Argon2id (D-14 de US-001), y agregar `Secure` a la cookie de sesión.
- US-005: cada tarea guarda fecha de creación, de inicio y de fin. Textos de la interfaz preparados para traducción desde aquí (lo usa US-023).
- US-007: desde REL-001 eliminar es un borrado lógico (la tarea va a la papelera); ver y restaurar llega con US-015/US-016. Al eliminar una tarea padre se van sus subtareas, con aviso de cuántas son (se precisa en US-010).
- US-009: la duración va del inicio al fin, sin pausas; se muestra en días, horas, minutos y segundos.
- US-012: si se agrega o reabre una subtarea, la tarea padre vuelve a pendiente; una tarea padre sin subtareas se completa a mano.
- US-013: la duración de una tarea padre va del primer inicio de sus subtareas a la última completada.
- US-014: al reabrir se borra la fecha de fin y se conserva la de inicio.
- US-022: el modo oscuro es una restricción no negociable de la interfaz; la dirección visual (DESIGN.md) debe contemplarlo desde el principio.
