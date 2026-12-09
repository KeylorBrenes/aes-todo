# TASK-001 — El dueño inicia una tarea y ve su hora de inicio; si falla, la app reintenta y avisa

- **Historia:** US-008
- **Track:** T2
- **Estado:** Ready
- **Agente asignado:** programmer
- **Nivel de modelo:** claude:sonnet — solo Claude, por decisión del humano (D-07)
- **Datos que ve el rol:** solo código
- **Riesgo:** Bajo
- **Depende de:** none
- **Ciclos FAIL acumulados:** 0 / 3

## Objetivo y resultado esperado
Cada tarea sin iniciar tiene «Iniciar». Al pulsarlo, la tarea muestra «Iniciada el 9 dic 2026, 08:57» y el foco queda en esa línea; si falla, la app reintenta dos veces y, si no lo logra, dice «No se pudo iniciar la tarea. Intentar de nuevo.».

## Alcance
La columna `started_at`, la ruta `POST /api/tasks/{id}/start`, `startedAt` en la tarea, y en la web: `startTask` con reintentos, el botón, la línea de inicio, el aviso, el foco y los estilos.

## Fuera de alcance
- Deshacer el inicio (US-027), completar (US-009), un contador en vivo y la tarjeta «En curso» (D-01).
- Ordenar o mover las tareas iniciadas.
- `NewTaskForm.tsx`, `App.tsx`, `listTasks.ts` y `addTask.ts`: no cambian.

## Criterios que pone en verde
Es la única tarea: la CI ejecuta el elemento completo (AC-01 a AC-08).

## Contexto técnico
Contrato y decisiones: `specs/US-008/plan.md` y `specs/US-008/US-008.md`. `DESIGN.md` (tarjeta de la tarea, botones). Catálogo: textos por pantalla en `i18n/es/`, `formatDateTime` como único formato de fechas, la carga que conserva lo agregado, la gestión del foco cuando una acción desmonta su control, `disabled` en un envío en curso (evitado).

## Superficie de cambio
Publicada en `specs/US-008/TASK-001.scope`.

## Restricciones y permisos
Sin dependencias nuevas, ni en Rust ni en la web.

## Nota de diseño

### Piezas
| Pieza | Nueva o existente | Responsabilidad (una) |
|---|---|---|
| `migrations/20261209150349_task_started_at.sql` | Nueva | `ALTER TABLE task ADD COLUMN started_at TEXT;` (nula: las tareas de antes quedan sin iniciar) |
| `domain/task.rs`, `Task` | Existente | Suma `started_at: Option<String>`: el instante en ISO 8601 UTC tal como lo guarda SQLite, o `None` |
| `store/task.rs`, `create` y `list` | Existente | Leen también `started_at` |
| `store/task.rs`, `start(pool, id: i64) -> Result<Option<Task>, sqlx::Error>` | Nueva | Una sola sentencia: `UPDATE task SET started_at = COALESCE(started_at, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) WHERE id = ? RETURNING id, text, created_at, started_at` con `fetch_optional`. `None` si no existe |
| `http/tasks.rs`, `TaskBody` | Existente | Suma `started_at: Option<String>` → `startedAt`, que sale `null` (sin `skip_serializing_if`) |
| `http/tasks.rs`, `start_task(_: SignedIn, State, Path(raw): Path<String>)` | Nueva | `raw` que no es un `i64` mayor que 0 → 404; `start` → `None` → 404 `not_found` («La tarea no existe»); error de la base → 503 como `list_tasks`; si no, 200 con `TaskBody` |
| `http/mod.rs` | Existente | `.route("/tasks/{id}/start", post(tasks::start_task))`, y la ruta en el comentario del router |
| `web/src/api/task.ts`, `Task` e `isTask` | Existente | Suma `startedAt: string \| null`; `isTask` exige `null` o una cadena cuya `Date.parse` no sea `NaN` |
| `web/src/api/startTask.ts`, `startTask(id: number): Promise<StartTaskResult>` | Nueva | `{ kind: 'started'; task } \| { kind: 'unauthorized' } \| { kind: 'failed' }`. Hasta 3 intentos (`START_RETRY_DELAYS = [1000, 2000]`, cada espera con un `setTimeout` global llamado en ese momento, y ninguna otra espera de 1000 o 2000 ms: las pruebas de aceptación cuentan esos `setTimeout`, D-10); reintenta solo tras un fallo de red o un 5xx. 401 → `unauthorized` sin reintentar; otro estado, o un 200 cuyo cuerpo no es una tarea con `startedAt` no nulo → `failed` sin reintentar |
| `web/src/i18n/es/tasks.ts` | Existente | `startTask: 'Iniciar'`, `startingTask: 'Iniciando…'`, `startTaskLabel(text)` → `Iniciar: ${text}`, `startingTaskLabel(text)` → `Iniciando…: ${text}`, `startTaskFailed: 'No se pudo iniciar la tarea. Intentar de nuevo.'`, `taskStarted(startedAt)` → `Iniciada el ${formatDateTime(new Date(startedAt))}` |
| `web/src/TaskItem.tsx`, `TaskItem({ task, onStarted, onSessionLost })` | Nueva | Una tarjeta: texto, fechas, «Iniciar» con su estado (`idle`, `starting`, `failed`), el aviso y el foco |
| `web/src/TaskPanel.tsx` | Existente | Pinta un `TaskItem` por tarea; `showStarted(task)` reemplaza la tarea por `id` sin cambiar el orden |
| `styles/tasks.css` | Existente | Lo de «Estilos» |

**`TaskItem`.** Hoy la tarjeta tiene una acción con estado propio, la razón que el catálogo esperaba para extraerla (US-005: «US-006 decide, cuando la tarjeta tenga acciones»). El estado de cada tarea es local: varias pueden estar iniciándose a la vez (D-02).

```
<li className="task-item">
  <div className="task-body">
    <p className="task-text">{task.text}</p>
    <time className="task-meta" dateTime={task.createdAt}>{texts.taskCreated(…)}</time>
    {task.startedAt && <time className="task-meta" dateTime={task.startedAt} tabIndex={-1}
       ref={startedRef}>{texts.taskStarted(task.startedAt)}</time>}
  </div>
  {!task.startedAt && <button type="button" className="secondary-button task-action"
     aria-label={…} aria-disabled={phase === 'starting' ? 'true' : undefined}
     onClick={() => void start()}>{phase === 'starting' ? texts.startingTask : texts.startTask}</button>}
  {phase === 'failed' && <p role="alert" className="task-alert">{texts.startTaskFailed}</p>}
</li>
```

`start()`: con una ref `starting` ya en `true` no hace nada; si no, la pone, `phase = 'starting'` (el aviso se quita), `await startTask(task.id)`. Si el componente se desmontó entretanto (ref `active` de un `useEffect`), no hace nada más. `started` → `flushSync(() => onStarted(result.task))` y en seguida `startedRef.current?.focus()`, dentro del mismo manejador: el botón se desmonta y el foco pasa a la línea de inicio sin esperar a un efecto (catálogo, EN-001 y ST-001). `unauthorized` → `onSessionLost()`. `failed` → `phase = 'failed'`; el foco se queda en el botón, que sigue montado.

### Patrón (nivel 2)
- **Ninguno.** Una función con reintentos fijos, sin política genérica.

### Lo que no se hace
- Sin biblioteca de reintentos, ni `retry(fn, opts)` genérico: un solo uso. La segunda acción con reintentos (US-027 o US-009) decide si se extrae.
- Sin `disabled` en el botón mientras se intenta (catálogo: pierde el foco); `aria-disabled` y la ref.
- Sin leer la hora en la web: la de inicio es la del 200.
- Sin dos sentencias (leer y después escribir) en `start`: `COALESCE` en un solo `UPDATE … RETURNING` hace que el segundo inicio no cambie la hora, también con dos peticiones a la vez.
- Sin región viva nueva: el éxito se anuncia al recibir el foco la línea de inicio; el fallo, con su `role="alert"`.
- Sin mover la tarea iniciada arriba ni ordenar por `startedAt`.

### Estilos
- `.task-item`: `grid-template-columns: minmax(0, 1fr) auto`, `align-items: start`, `gap: 4px 12px`.
- `.task-body`: rejilla de una columna `minmax(0, 1fr)` con `gap: 4px` (lo que hoy hace `.task-item` con sus hijos).
- `.task-action`: `justify-self: end`; en `@media (max-width: 480px)` el `.task-item` pasa a una columna y el botón a `justify-self: start`.
- `.task-alert`: `grid-column: 1 / -1`, `margin: 0`, 13 px, el color de error que ya usan los avisos (`.notice-text` o `.field-error`, el que exista con contraste AA).
- La línea de inicio enfocada usa el anillo global (`:focus-visible`); ninguna regla propia.

### Pruebas que la tarea obliga a cambiar
| Prueba | Por qué cambia / por qué no | En la superficie |
|---|---|---|
| `src/server/tests/tasks.rs` | El 201 y la lista traen `startedAt: null`: los casos que comparan el cuerpo lo comprueban; los demás no cambian | Sí |
| `src/web/src/test/responses.ts` | `apiTask` suma `startedAt` (por defecto `null`); un constructor de la respuesta de inicio (`startedTask`) | Sí |
| `src/web/src/api/task.test.ts`, `listTasks.test.ts`, `addTask.test.ts` | Una tarea sin `startedAt` deja de ser válida: los datos con `apiTask`; los casos con `startedAt` inválido → `failed` | Sí |
| `src/web/src/TaskPanel.test.tsx` | Los datos; `items()` sigue comparando `.task-text`. La lista ahora tiene un botón por tarea sin iniciar | Sí |
| `src/web/src/NewTaskForm.test.tsx`, `App.test.tsx` | Solo los datos, si arman tareas a mano | Sí |
| `src/server/tests/common/mod.rs` | Enmienda (D-12): `shape` y `error_code`, que hoy son de `tests/tasks.rs`, pasan aquí para que `tests/task_start.rs` los use sin duplicarlos; un commit `struct:` antes del de las pruebas que los usan | Sí |
| `tests/acceptance/tests/us-004.spec.ts`, `us-005.spec.ts` | QA las deja neutrales en el PR de la historia | No (protegidas) |

### Nivel 1 donde no es obvio
SQLite fija la hora de inicio, como la de creación: nunca hay dos relojes. La idempotencia vive en la sentencia, no en el manejador. `startTask` es el único que conoce los reintentos; `TaskItem` solo ve el resultado final.

### Bordes de la API
| Petición | Respuesta |
|---|---|
| Sin cookie o con sesión vencida, a una tarea que existe o no | 401, y la tarea no cambia |
| `id` que existe, sin iniciar | 200, `startedAt` con forma `9999-99-99T99:99:99.999Z`, igual al de la base |
| El mismo `id` otra vez (ya iniciada, también después de mover `started_at` en la base) | 200 con el `startedAt` guardado, sin cambiarlo |
| `id` que no existe; `0`, `-1`, `abc`, `1.5`, `99999999999999999999` | 404 `not_found`, sin cambiar nada |
| Con cuerpo JSON (`{"startedAt":"2000-01-01T00:00:00.000Z"}`) | Se ignora: 200 con la hora del servidor |
| `GET`, `PUT` o `DELETE` a `/api/tasks/{id}/start` | 405 uniforme |
| Base cerrada o sin la tabla | 503 `database_unavailable` |
| `GET /api/tasks` tras iniciar | La tarea con el mismo `startedAt`; las demás con `null` |

### Comportamiento dinámico de la interfaz
| Estado | Botón | Línea de inicio | Aviso | Foco |
|---|---|---|---|---|
| Sin iniciar | «Iniciar», nombre «Iniciar: <texto>» | No | No | — |
| Iniciando (intentos 1 a 3) | «Iniciando…», `aria-disabled="true"`; otro clic no pide nada | No | No | En el botón |
| Iniciada (200) | No | «Iniciada el …» | No | En la línea de inicio |
| Falló tras 3 intentos (red o 5xx) | «Iniciar» | No | Sí | En el botón |
| Falló sin reintentar (404, 400, cuerpo inesperado) | «Iniciar» | No | Sí, tras 1 intento | En el botón |
| Se vuelve a pulsar tras el fallo | «Iniciando…» | No | Desaparece | En el botón |
| 401 | — | — | — | La pantalla de entrar (`onSessionLost`) |
| Dos tareas iniciándose a la vez | Cada una con su estado | Cada una con su hora | Cada uno el suyo | En la última que terminó |
| Llega la carga de la lista mientras una se inicia | La tarea no pierde su estado (`key={task.id}`) | — | — | — |

### Casos que cubren las pruebas técnicas
- **Servidor** (`src/server/tests/task_start.rs`): cada fila de «Bordes de la API»; dos inicios seguidos devuelven el mismo `startedAt`; las tareas de antes de la migración salen con `null`.
- **`isTask`:** `startedAt` `null` y una fecha ISO valen; ausente, número, `''`, `'ayer'` no.
- **`startTask`** (con `vi.useFakeTimers()`): 200 al primer intento (1 petición); red, 500 y 503 seguidos de 200 (2 y 3 peticiones, esperas de 1000 y 2000 ms: antes de cumplirse no hay petición nueva); 3 fallos → `failed` con 3 peticiones; 401 al primero o al segundo intento → `unauthorized` sin más peticiones; 404 y 400 → `failed` con 1 petición; 200 con cuerpo inesperado o `startedAt` nulo → `failed`; método `POST` y ruta `/api/tasks/<id>/start`.
- **`TaskItem`:** cada fila de la tabla de comportamiento, con `startTask` simulado; el nombre accesible del botón en los dos estados; el foco en la línea de inicio.
- **`TaskPanel`:** iniciar una tarea la reemplaza en su lugar; las demás no cambian.

### ¿Cambia el catálogo de diseño?
Sí, al cierre: `TaskItem` como tarjeta, acción por tarea con reintentos en la función de la API, `aria-disabled` mientras se intenta, `flushSync` + foco cuando el control se desmonta y lo que lo reemplaza nace en el mismo render, inicio idempotente con `COALESCE`.

## Comandos exactos de validación
```
cargo test --manifest-path src/server/Cargo.toml --test task_start
cargo test --manifest-path src/server/Cargo.toml --test tasks
npm --prefix src/web test -- --run src/api/startTask.test.ts
npm --prefix src/web test -- --run src/TaskItem.test.tsx
bash .claude/scripts/aes-lock.sh servers -- npm --prefix tests/acceptance test -- --grep "@US-008(?![\w-])"
bash .claude/scripts/aes-lock.sh servers -- npm --prefix tests/acceptance test -- --grep "@US-00[45](?![\w-])"
bash ci/validate.sh
```

## Commits
1. `feat(US-008): the server starts a task once and returns startedAt` — migración, dominio, store, ruta y sus pruebas.
2. `feat(US-008): start a task from the list, with retries and a notice` — la web y sus pruebas.

## Presupuesto
- **Production budget:** 230
- **Test budget:** 460
