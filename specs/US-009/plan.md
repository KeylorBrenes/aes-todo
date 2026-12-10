# Plan técnico — US-009

[Para los agentes (03 §1.2). Se elimina en el cierre.]

- **Historia:** [US-009](US-009.md)
- **Resumen estructural usado:** lectura de `src/server/src/` y `src/web/src/` en `5f690a9`

## Contrato de interfaz

### API
| Ruta | Definición |
|---|---|
| `GET /api/tasks` | Cada tarea suma `completedAt`: `{"id":7,"text":"…","createdAt":"…","startedAt":null,"completedAt":null}`; con la tarea completada, `"completedAt":"2026-12-09T16:15:02.789Z"`. El orden de la respuesta no cambia (`id` descendente): la web separa y ordena |
| `POST /api/tasks`, `PATCH /api/tasks/{id}`, `POST /api/tasks/{id}/start` | Devuelven la misma forma, con `completedAt`. Iniciar una tarea completada no cambia nada: **200** con la tarea como está |
| `POST /api/tasks/{id}/complete` | Sin cuerpo (si trae uno, se ignora). **200** con la tarea completa. Sirve con la tarea iniciada o sin iniciar (D-02); no toca `startedAt`. Si ya estaba completada, **200** con su `completedAt` de siempre: no cambia (D-07). **404** `{"error":{"code":"not_found",…}}` si no hay tarea con ese `id`, también si `id` no es un entero positivo (la misma `task_id` de hoy; BUG-009 queda aparte). **401** sin sesión. **503** `database_unavailable` si la base no responde. Otro método → **405** uniforme |

`completedAt` es ISO 8601 en UTC con milisegundos y `Z`, fijado por SQLite (el formato de `createdAt` y `startedAt`), o `null`.

### Pantalla
| Elemento | Definición |
|---|---|
| Lista de pendientes | La de hoy (`aria-labelledby="tasks-heading"`, «Tareas»), solo con las tareas con `completedAt === null`, la más reciente creada arriba. «No hay tareas pendientes.» si, cargada la lista, no queda ninguna pendiente |
| Sección «Completadas» | Debajo de la lista de pendientes: `<h2 className="section-title" id="completed-heading">Completadas</h2>` y `<ul className="task-list" role="list" aria-labelledby="completed-heading">`, con las tareas con `completedAt`, la de `completedAt` más reciente arriba (D-05; empate → `id` mayor arriba). No se renderiza si no hay ninguna |
| Botón «Completar» | En cada tarea pendiente, en `.task-actions`, después de «Iniciar» (si está) y antes de «Editar»: `button` `type="button"` `secondary-button`, texto «Completar», `aria-label` «Completar: <texto>». Mientras se intenta, «Completando…» (`aria-label` «Completando…: <texto>»), `aria-disabled="true"`; un segundo clic no hace nada. Se oculta mientras la tarea está en edición |
| Tarea completada | En su `listitem`: el texto con la clase `task-text task-text--done` (tachado, `--ink-muted`, `DESIGN.md`). Bajo «Creada el …» y «Iniciada el …» (si la hay): `<time className="task-meta" dateTime={completedAt}>` «Completada el 9 dic 2026, 10:15» (`formatDateTime`), y si tiene `startedAt`, un `<p className="task-meta">` «Duró 1 h 17 min 5 s». Sin «Iniciar» ni «Completar»; «Editar» sigue (D-08) |
| Duración | `completedAt − startedAt` en milisegundos, cortada hacia abajo a segundos enteros; unidades d (86 400 s), h, min, s de mayor a menor, omitiendo las que valen 0; si todas valen 0 (o la resta es negativa), «0 s». Ej.: 93 784 s → «1 d 2 h 3 min 4 s»; 3 605 s → «1 h 5 s»; 86 405 s → «1 d 5 s». No depende de la zona horaria |
| Fallo | Tras el tercer intento fallido, dentro del `listitem`, `<p role="alert" className="task-alert">` «No se pudo completar la tarea. Intentar de nuevo.»; el botón vuelve a «Completar». El aviso se quita al volver a pulsarlo |
| Foco | Al completar bien, el foco pasa al `<time>` «Completada el …» de la tarea, ya en «Completadas» (`tabIndex={-1}`). Si falla, se queda en «Completar» |

Reintentos (D-06): los de `startTask` (US-008): hasta 3 intentos, esperas de 1000 y 2000 ms con `setTimeout`, solo tras red o 5xx; 401 → la sesión se perdió, sin reintentar; otra respuesta, o un 200 cuyo cuerpo no es una tarea con `completedAt` no nulo → el aviso, sin reintentar.

Una tarea cuyo `completedAt` no es `null` ni una cadena que se lee como fecha es un cuerpo inesperado: fallo al cargar o al agregar, como con `startedAt`.

### Restricciones para las pruebas
- Reloj: el del navegador con `page.clock` para las esperas de 1 s y 2 s (perfil, «Reloj»). Las horas fijas (AC-03) se ponen moviendo `task.started_at` y `task.completed_at` en la base de la prueba (`tests/acceptance/support/database.ts`), sin simular la respuesta del servidor.
- AC-05 y AC-06: se hace fallar `POST /api/tasks/*/complete` con `page.route` (abortar o 503) en los intentos que toque, y se cuentan las peticiones.
- AC-07: el primer intento llega al servidor (`route.fetch()`) y su respuesta se aborta; se compara la hora mostrada con `task.completed_at` de la base y con la de la recarga.
- AC-08: se vence la sesión en la base (como en US-008) y se comprueba que hubo un solo intento.
- Cada ausencia («Completar», «Duró …», la sección), tras un ancla positiva.
- **Pruebas de otras historias** (US-004, US-005, US-006, US-008): si alguna compara la forma exacta de una tarea de la API o el texto completo de un `listitem`, con esta historia fallaría (`completedAt` y el botón «Completar»). QA la deja neutral **en este PR**: verde hoy y después. Nada de lo nuevo se comprueba en sus suites.

## Corte vertical
- **Migración:** `task.completed_at TEXT NULL`.
- **Servidor:** la ruta de completar y `completedAt` en la tarea.
- **Web:** la forma de la tarea, `completeTask` con sus reintentos, el botón, las dos listas, la línea de fin, la duración, el aviso, el foco y los estilos.

## Tareas (3 como máximo, 04 §3)
| ID | Resultado | Criterios que pone en verde | Depende de (04 §5) | Presupuesto de producción | Superficie | Agente | Nivel de modelo |
|---|---|---|---|---|---|---|---|
| TASK-001 | El servidor completa una tarea y la entrega con `completedAt` | ninguno (pruebas del servidor de su nota) | none | 90 | `TASK-001.scope` | programmer | `claude:sonnet` (D-01) |
| TASK-002 | El dueño completa una tarea y la ve en «Completadas» con su fin y su duración; si falla, la app reintenta y avisa | Elemento completo (AC-01 a AC-09) | TASK-001 (contract) | 260 | `TASK-002.scope` | programmer | `claude:sonnet` (D-01) |

**Criterios que verifican el harness:** ninguno.

## Para consolidar en el cierre
- Catálogo de diseño: la segunda acción con reintentos (extracción o no del reintento común), la lista partida en pendientes y completadas, `formatDuration`, foco a una tarea que cambia de lista.
- `docs/feature-map.md`: fila «Completar una tarea y ver cuánto duró».
- Backlog: US-028 (contador en vivo), D-09.
- ADR: ninguno nuevo.
