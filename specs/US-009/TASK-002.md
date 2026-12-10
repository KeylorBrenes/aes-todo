# TASK-002 — El dueño completa una tarea y la ve en «Completadas» con su fin y su duración; si falla, la app reintenta y avisa

- **Historia:** US-009
- **Track:** T2
- **Estado:** Ready
- **Agente asignado:** programmer
- **Nivel de modelo:** claude:sonnet — solo Claude, por decisión del humano (D-01)
- **Datos que ve el rol:** solo código
- **Riesgo:** Bajo
- **Depende de:** TASK-001 (contract)
- **Presupuesto de producción:** 200 líneas
- **Test budget:** 420
- **Ciclos FAIL acumulados:** 0 / 3

## Objetivo y resultado esperado
Cada tarea pendiente tiene «Completar». Al pulsarlo, la tarea pasa a «Completadas», tachada, con «Completada el 9 dic 2026, 10:15» y, si se había iniciado, «Duró 1 h 17 min 5 s», y el foco queda en su línea de fin; si falla, la app reintenta dos veces y, si no lo logra, dice «No se pudo completar la tarea. Intentar de nuevo.».

## Alcance
`completedAt` en la tarea de la web, el reintento común de las acciones por tarea, `completeTask`, `formatDuration`, los textos, el botón, las dos listas, la línea de fin, la duración, el aviso, el foco y los estilos.

## Fuera de alcance
- El servidor: TASK-001 (aquí solo se usa su contrato).
- Contador en vivo y tarjeta «En curso» (US-028), reabrir (US-014), deshacer el inicio (US-027), eliminar (US-007).
- El hueco del catálogo de `mergeLoaded` (una acción local hecha mientras la lista cargaba puede volver atrás): sigue como está, también para completar; lo cierra quien lo aborde para las tres acciones.
- `NewTaskForm.tsx`, `App.tsx`, `listTasks.ts`, `addTask.ts`, `updateTask.ts`: no cambian (validan con `isTask`).

## Criterios que pone en verde
Es la última tarea: la CI ejecuta el elemento completo (AC-01 a AC-09).

## Contexto técnico
Contrato y decisiones: `specs/US-009/plan.md` y `specs/US-009/US-009.md`. `DESIGN.md` (tarjeta de la tarea: título completado tachado en `--ink-muted`; botones). Catálogo: textos por pantalla en `i18n/es/`, `formatDateTime` como único formato de fecha, `TaskItem` con su estado de acción local, acción por tarea con reintentos en la función de la API («la segunda acción con reintentos decide si se extrae»: esta lo extrae), `aria-disabled` y una ref contra el segundo clic, foco cuando el control se desmonta, columna `.task-actions` donde cada historia suma su botón.

## Superficie de cambio
Publicada en `specs/US-009/TASK-002.scope`.

## Restricciones y permisos
Sin dependencias nuevas.

## Nota de diseño

### Piezas
| Pieza | Nueva o existente | Responsabilidad (una) |
|---|---|---|
| `api/task.ts`, `Task` e `isTask` | Existente | Suma `completedAt: string \| null`; `isTask` exige `null` o una cadena que se lee como fecha, como `startedAt` |
| `api/taskAction.ts`, `runTaskAction(id: number, action: 'start' \| 'complete', accept: (task: Task) => boolean): Promise<TaskActionResult>` | Nueva (sale de `startTask.ts`) | `TaskActionResult = { kind: 'done'; task: Task } \| { kind: 'unauthorized' } \| { kind: 'failed' }`. `POST /api/tasks/${id}/${action}` con `credentials: 'same-origin'`, y los reintentos de hoy sin cambio: `TASK_ACTION_RETRY_DELAYS = [1000, 2000]`, cada espera un `setTimeout` global llamado en ese momento; reintenta solo tras red o 5xx; 401 → `unauthorized`; otro estado, o un 200 cuyo cuerpo no cumple `isTask` y `accept` → `failed` |
| `api/startTask.ts`, `startTask(id)` | Existente | Llama a `runTaskAction(id, 'start', (task) => task.startedAt !== null)` y traduce `done` → `{ kind: 'started', task }`. Su tipo `StartTaskResult` y su comportamiento no cambian |
| `api/completeTask.ts`, `completeTask(id): Promise<CompleteTaskResult>` | Nueva | `runTaskAction(id, 'complete', (task) => task.completedAt !== null)`; `done` → `{ kind: 'completed', task }` |
| `i18n/es/duration.ts`, `formatDuration(milliseconds: number): string` | Nueva | El contrato de «Duración» del plan: segundos enteros hacia abajo (`Math.floor(ms / 1000)`), `d`, `h`, `min`, `s` de mayor a menor separados por un espacio, sin las que valen 0; `'0 s'` si no queda ninguna o si `ms` es negativo o no finito |
| `i18n/es/tasks.ts` | Existente | `completedHeading: 'Completadas'`, `completeTask: 'Completar'`, `completingTask: 'Completando…'`, `completeTaskLabel(text)` → `Completar: ${text}`, `completingTaskLabel(text)` → `Completando…: ${text}`, `completeTaskFailed: 'No se pudo completar la tarea. Intentar de nuevo.'`, `taskCompleted(completedAt)` → `Completada el ${formatDateTime(new Date(completedAt))}`, `taskDuration(startedAt, completedAt)` → `Duró ${formatDuration(Date.parse(completedAt) - Date.parse(startedAt))}` |
| `TaskItem.tsx` | Existente | Suma la acción de completar, con su propio estado (`completePhase`: `idle`, `completing`, `failed`, y su ref `completing`), independiente del de iniciar; la vista completada |
| `TaskPanel.tsx` | Existente | Parte `tasks` en pendientes y completadas, pinta la sección «Completadas» y lleva el foco a la línea de fin de la tarea completada |
| `styles/tasks.css` | Existente | Lo de «Estilos» |

**`TaskItem`.** Prop nueva `onCompleted: (task: Task) => void`. `complete()` sigue a `start()`: con la ref `completing` en `true` no hace nada; si no, la pone, `completePhase = 'completing'` (el aviso de completar se quita), `await completeTask(task.id)`; si el componente se desmontó, nada más. `completed` → `onCompleted(result.task)` (el componente se desmonta: no toca su estado después). `unauthorized` → `onSessionLost()`. `failed` → `completePhase = 'failed'`, la ref en `false`; el foco se queda en el botón.

Vista, con `done = task.completedAt !== null`:
- `<p className={done ? 'task-text task-text--done' : 'task-text'}>`.
- Bajo «Iniciada el …» (si la hay): con `done`, `<time className="task-meta" id={`task-${task.id}-completed`} dateTime={task.completedAt} tabIndex={-1}>{texts.taskCompleted(…)}</time>` y, si además hay `startedAt`, `<p className="task-meta">{texts.taskDuration(task.startedAt, task.completedAt)}</p>`.
- En `.task-actions`: «Iniciar» solo si `!task.startedAt && !done` (y como hoy respecto a la edición); «Completar» solo si `!done && !editing`, después de «Iniciar» y antes de «Editar»; «Editar» como hoy, también con `done` (D-08). El contenedor `.task-actions` solo se pinta si tiene algún botón.
- Aviso: `completePhase === 'failed'` → `<p role="alert" className="task-alert">{texts.completeTaskFailed}</p>`, después del de iniciar.

**`TaskPanel`.** `pending = tasks.filter((task) => task.completedAt === null)` en el orden de `tasks`; `completed = tasks.filter(…!== null)` ordenada por `completedAt` descendente (comparando `Date.parse`) y, con empate, `id` descendente; las dos con `useMemo` o calculadas en el render (sin estado nuevo). La lista de hoy recorre `pending`; «No hay tareas pendientes.» cuando `loadState === 'loaded' && pending.length === 0`; la `ul` de pendientes solo si `pending.length > 0`. Debajo, si `completed.length > 0`: `<h2 className="section-title" id="completed-heading">{texts.completedHeading}</h2>` y `<ul className="task-list" role="list" aria-labelledby="completed-heading">` con un `TaskItem` por tarea (las mismas props). `showCompleted(task)`: `flushSync(() => setTasks(reemplazar por id))` y en seguida `document.getElementById(`task-${task.id}-completed`)?.focus()`, en el mismo manejador (catálogo: foco cuando lo que reemplaza al control nace en el mismo render; aquí la tarjeta vuelve a nacer en la otra lista, así que el foco lo pone quien la mueve). La región viva y «Tarea guardada» no cambian.

### Patrón (nivel 2)
- **Extracción de `runTaskAction`**: razón presente, la segunda acción con los mismos reintentos (el catálogo lo dejó a esta historia). Nada más genérico: ni política de reintentos configurable ni acción por parámetro libre (`action` es la unión de dos rutas).

### Lo que no se hace
- Sin `retry(fn, opts)` genérico ni biblioteca de reintentos; `runTaskAction` no recibe esperas ni número de intentos.
- `startTask.test.ts` no cambia en el commit `struct:`: es la prueba de que la extracción no cambió nada.
- Sin `disabled` en «Completar» mientras se intenta; `aria-disabled` y la ref.
- Sin leer la hora en la web: la de fin es la del 200; la duración, una resta de dos fechas del servidor.
- Sin `Intl.DurationFormat` ni `Intl.RelativeTimeFormat`: el formato es fijo en el contrato, y `formatDuration` es el único lugar que lo arma.
- Sin meses ni años en la duración: los días crecen sin tope.
- Sin región viva nueva: el éxito se anuncia al recibir el foco la línea de fin; el fallo, con su `role="alert"`.
- Sin estado nuevo en `TaskPanel` para las listas: se derivan de `tasks`.
- Sin componente nuevo para la sección: dos `ul` en `TaskPanel`.
- Sin tocar `mergeLoaded` (fuera de alcance).
- Sin `flushSync` en `TaskItem` para completar: el foco lo pone `TaskPanel`.

### Estilos
- `.task-text--done`: `text-decoration: line-through; color: var(--ink-muted);` (`DESIGN.md`; `--ink-muted` sobre la tarjeta ya cumple AA en `.task-meta`).
- El `h2` de «Completadas» usa `.section-title` y su separación respecto de la lista de pendientes es la que hay hoy entre el formulario y «Tareas» (la misma regla o un `margin-top` igual).
- La línea de fin enfocada usa el anillo global (`:focus-visible`); ninguna regla propia.
- Nada más: «Completar» es un `secondary-button` dentro de `.task-actions`, que ya se parte en líneas y se alinea a la izquierda a 480 px o menos.

### Comportamiento dinámico de la interfaz
| Estado | «Completar» | Fin y duración | Aviso | Foco |
|---|---|---|---|---|
| Pendiente (iniciada o no) | «Completar», nombre «Completar: <texto>» | No | No | — |
| Completando (intentos 1 a 3) | «Completando…», `aria-disabled="true"`; otro clic no pide nada | No | No | En el botón |
| Completada (200) | No; la tarea está en «Completadas» | «Completada el …» y, si tenía inicio, «Duró …» | No | En «Completada el …» (anillo con teclado; con ratón, el que dé `:focus-visible` en un `time` enfocado por script) |
| Falló tras 3 intentos (red o 5xx) | «Completar» | No | Sí | En el botón |
| Falló sin reintentar (404, 400, cuerpo inesperado o `completedAt` nulo) | «Completar» | No | Sí, tras 1 intento | En el botón |
| Se vuelve a pulsar tras el fallo | «Completando…» | No | Desaparece | En el botón |
| 401 | — | — | — | La pantalla de entrar (`onSessionLost`) |
| Iniciando y completando a la vez la misma tarea | Cada acción con su estado | Según la que responda | Cada aviso el suyo | — |
| En edición | No se ve | — | — | — |
| Completada y en edición | No se ve | Sí | — | Como en US-006 |
| Se completa la última pendiente | — | — | — | Lista de pendientes sustituida por «No hay tareas pendientes.» |

### Pruebas que la tarea obliga a cambiar
| Prueba | Por qué cambia | En la superficie |
|---|---|---|
| `src/web/src/test/responses.ts` | `apiTask` suma `completedAt` (parámetro final, por defecto `null`); un constructor `completedTask(id, text, completedAt = COMPLETE_DATE, startedAt = null)` y la constante `COMPLETE_DATE` | Sí |
| `api/task.test.ts`, `addTask.test.ts`, `listTasks.test.ts`, `updateTask.test.ts`, `startTask.test.ts` | Los objetos armados a mano que deben ser válidos suman `completedAt: null`; casos nuevos de `completedAt` inválido en `task.test.ts` (y la propiedad de `isTask` lo incluye). `startTask.test.ts` solo en sus datos, si alguno lo necesita, y en un commit aparte del `struct:` | Sí |
| `TaskItem.test.tsx`, `TaskPanel.test.tsx` | Casos nuevos; los de hoy no comparan el número de botones ni de listas, y `items()` lee `.task-text` de todos los `listitem` | Sí |
| `NewTaskForm.test.tsx`, `App.test.tsx` | Solo si arman tareas a mano sin `apiTask` | Sí |
| `tests/acceptance/**` | QA las dejó neutrales en el PR de la historia | No (protegidas) |

### Casos que cubren las pruebas técnicas
- **`isTask`:** `completedAt` `null` y una fecha ISO valen; ausente, número, `''`, `'ayer'` no; la propiedad de hoy suma `completedAt`.
- **`formatDuration`:** 0, 999 → `'0 s'`; 1 000 → `'1 s'`; 59 999 → `'59 s'`; 60 000 → `'1 min'`; 3 605 000 → `'1 h 5 s'`; 86 405 000 → `'1 d 5 s'`; 93 784 000 → `'1 d 2 h 3 min 4 s'`; −1, `NaN` → `'0 s'`. **Propiedad** (bucle sobre unos cientos de valores, como la de `isTask`): sumando cada unidad del texto por su valor en segundos se obtiene `Math.floor(ms / 1000)`; ninguna unidad aparece con 0 salvo `'0 s'`; las unidades salen en orden d, h, min, s.
- **`taskDuration`:** con dos fechas ISO de zonas distintas en el texto (`Z` y `+02:00`) da la resta correcta.
- **`runTaskAction`** queda cubierto por `startTask.test.ts` sin cambios. **`completeTask`** (con `vi.useFakeTimers()`): método `POST` y ruta `/api/tasks/<id>/complete`; 200 con `completedAt` → `completed`; 200 con `completedAt` nulo o cuerpo inesperado → `failed` con 1 petición; 503 y luego 200 → `completed` con 2 peticiones, tras 1000 ms; 401 → `unauthorized` con 1 petición; tres fallos de red → `failed` con 3.
- **`TaskItem`:** cada fila de la tabla de comportamiento con `completeTask` simulado; el nombre accesible en los dos estados; una tarea completada sin inicio no muestra «Duró» ni «Iniciar»; una completada muestra «Editar» y no «Completar».
- **`TaskPanel`:** completar mueve la tarea a «Completadas» (lista con nombre «Completadas») y el foco queda en su «Completada el …»; orden de completadas por `completedAt` descendente con desempate por `id`; las pendientes no cambian de orden; sin completadas no hay segundo `heading` ni segunda lista; todas completadas → «No hay tareas pendientes.».

### Nivel 1 donde no es obvio
`runTaskAction` es lo único que conoce los reintentos; `startTask` y `completeTask` solo dicen qué ruta y qué cuerpo aceptan. `TaskItem` solo ve el resultado final. Qué lista le toca a cada tarea lo decide `TaskPanel` a partir de `completedAt`; `TaskItem` no sabe en qué lista está. El tiempo: la duración no depende de "ahora", solo de las dos fechas del servidor (sin reloj que inyectar).

### Plan de commits
1. `struct(US-009): extract the task action retries from startTask` — `taskAction.ts`; `startTask.ts` lo usa; `startTask.test.ts` sin tocar y verde.
2. `feat(US-009): tasks carry completedAt in the web` — `task.ts`, `responses.ts` y los datos de las pruebas de la API.
3. `feat(US-009): format a duration` — `duration.ts` con sus pruebas, `taskDuration` y `taskCompleted` en `tasks.ts`.
4. `feat(US-009): complete a task with retries` — `completeTask.ts` y sus pruebas.
5. `feat(US-009): complete a task from its card` — `TaskItem`, `TaskPanel` (que pasa `onCompleted`), los textos que faltan, los estilos y sus pruebas (en el mismo commit, para que compile).

### ¿Cambia el catálogo de diseño?
Sí, al cierre: `runTaskAction` (reintento común de las acciones por tarea), la lista partida en pendientes y completadas derivada de `tasks`, `formatDuration` como único formato de duración, el foco que pone `TaskPanel` cuando la tarjeta cambia de lista.

## Comandos exactos de validación
```
npm --prefix src/web test -- --run src/api/startTask.test.ts src/api/completeTask.test.ts src/api/task.test.ts
npm --prefix src/web test -- --run src/i18n/es/duration.test.ts
npm --prefix src/web test -- --run src/TaskItem.test.tsx src/TaskPanel.test.tsx
bash .claude/scripts/aes-lock.sh servers -- npm --prefix tests/acceptance test -- --grep "@US-009(?![\w-])"
bash .claude/scripts/aes-lock.sh servers -- npm --prefix tests/acceptance test -- --grep "@US-00[4568](?![\w-])"
bash ci/validate.sh
```
