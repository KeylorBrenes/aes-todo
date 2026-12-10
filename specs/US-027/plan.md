# Plan técnico — US-027

[Para los agentes (03 §1.2). Se elimina en el cierre.]

- **Historia:** [US-027](US-027.md)
- **Resumen estructural usado:** lectura de `src/server/src/` y `src/web/src/` en `a890195`

## Contrato de interfaz

### API
| Ruta | Definición |
|---|---|
| `POST /api/tasks/{id}/unstart` | Sin cuerpo (si trae uno, se ignora). Con la tarea sin completar: pone `started_at` en `NULL` y responde **200** con la tarea (`{"id":7,"text":"…","createdAt":"…","startedAt":null,"completedAt":null}`). Si ya estaba sin iniciar, **200** con la tarea como está: no cambia nada. Con la tarea completada (`completedAt` no nulo): **409** `{"error":{"code":"task_completed","message":"La tarea está completada"}}` y la tarea no cambia (D-03). **404** `not_found` si no hay tarea con ese `id`, también si `id` no tiene la forma `[1-9][0-9]*` (la `task_id` de hoy). **401** sin sesión. **503** `database_unavailable` si la base no responde. Otro método → **405** uniforme |
| `POST /api/tasks/{id}/start` | Sin cambios: tras deshacer, guarda la hora nueva (AC-02) |

La comprobación de «completada» y el borrado van en **una sola sentencia** (como `start` y `complete`): un completado que llega a la vez no puede quedar con el inicio borrado.

### Pantalla
| Elemento | Definición |
|---|---|
| Botón «Deshacer inicio» | En cada tarea con `startedAt` y sin `completedAt`, en `.task-actions`, en el lugar de «Iniciar» (antes de «Completar» y «Editar», D-07): `button` `type="button"` `secondary-button`, texto «Deshacer inicio», `aria-label` «Deshacer inicio: <texto>». Mientras se intenta, «Deshaciendo…» (`aria-label` «Deshaciendo…: <texto>»), `aria-disabled="true"`; un segundo clic no hace nada. Se oculta mientras la tarea está en edición, como «Completar» |
| Diálogo de confirmación | `<dialog>` nativo abierto con `showModal()` (modal: Escape lo cierra y el resto de la página queda inerte), `aria-labelledby` a su título. Título (`h2`): «¿Deshacer el inicio?»; texto: «Se perderá la hora de inicio.»; botones, en este orden: «Cancelar» (`secondary-button`) y «Deshacer inicio» (`action-button`; no `--danger`, que `DESIGN.md` reserva a la papelera). Al abrir, el foco en «Cancelar» (D-08). «Cancelar» o Escape: se cierra sin petición, el foco vuelve al botón «Deshacer inicio» de la tarea. «Deshacer inicio»: se cierra y empieza el intento. Un solo diálogo a la vez. Accesible por nombre: `getByRole('dialog', { name: '¿Deshacer el inicio?' })` |
| Tarea tras deshacer | Sin la línea «Iniciada el …» ni «Deshacer inicio»; vuelve «Iniciar». La tarjeta no cambia de lista ni de lugar |
| Fallo | Tras el tercer intento fallido, o con un 409 u otra respuesta que no se reintenta, dentro del `listitem`: `<p role="alert" className="task-alert">` «No se pudo deshacer el inicio. Intentar de nuevo.»; la tarea sigue con su «Iniciada el …» y el botón vuelve a «Deshacer inicio». El aviso se quita al volver a pulsarlo |
| Foco | Al deshacer bien, el foco pasa al botón «Iniciar» de la tarea. Si falla, al botón «Deshacer inicio» |

Reintentos (D-05): los de `runTaskAction` (`src/web/src/api/taskAction.ts`): hasta 3 intentos, esperas de 1000 y 2000 ms con `setTimeout`, solo tras red o 5xx; 401 → la sesión se perdió, sin reintentar; otra respuesta, o un 200 cuyo cuerpo no es una tarea con `startedAt === null` → el aviso, sin reintentar.

### Restricciones para las pruebas
- Reloj: el del navegador con `page.clock` para las esperas de 1 s y 2 s (perfil, «Reloj»). Las horas de inicio se ponen iniciando la tarea por la API o moviendo `task.started_at` en la base de la prueba (`tests/acceptance/support/database.ts`), sin simular respuestas del servidor.
- AC-02: la hora nueva debe ser distinta de la anterior: la prueba fija `task.started_at` a una hora antigua antes de deshacer, o avanza el reloj de la base, y compara con `task.started_at` tras volver a iniciar.
- AC-04: la tarea se inicia y se completa por la API; la petición directa a `POST /api/tasks/{id}/unstart` espera 409 `task_completed`, y la base conserva `started_at` y `completed_at`.
- AC-05 y AC-06: se hace fallar `POST /api/tasks/*/unstart` con `page.route` (abortar o 503) en los intentos que toque, y se cuentan las peticiones.
- AC-07: el primer intento llega al servidor (`route.fetch()`) y su respuesta se aborta; la base queda con `started_at` nulo y la pantalla y la recarga sin iniciar.
- AC-08: se vence la sesión en la base (como en US-008 y US-009) y se comprueba que hubo un solo intento.
- AC-10: ninguna petición a `unstart` tras cancelar (se cuentan).
- Cada ausencia («Deshacer inicio», «Iniciada el …», el diálogo), tras un ancla positiva.
- **Pruebas de otras historias** (US-008, US-009 y las que localizan botones de la tarjeta): un ayudante que busca «el único botón» o el texto completo de un `listitem` de una tarea iniciada fallaría con «Deshacer inicio» (FL-US-006-1). QA lo deja neutral **en este PR**: verde hoy y después. Nada de lo nuevo se comprueba en sus suites.

## Corte vertical
- **Migración:** ninguna (`task.started_at` ya admite `NULL`).
- **Servidor:** la ruta `unstart`, su función en `store/task.rs` y el error `task_completed`.
- **Web:** `unstartTask` sobre `runTaskAction`, el botón, el diálogo, el aviso, el foco, los textos y los estilos.

## Tareas (3 como máximo, 04 §3)
| ID | Resultado | Criterios que pone en verde | Depende de (04 §5) | Presupuesto de producción | Superficie | Agente | Nivel de modelo |
|---|---|---|---|---|---|---|---|
| TASK-001 | El servidor deshace el inicio de una tarea sin completar y rechaza el de una completada | ninguno (pruebas del servidor de su nota) | none | 70 | `TASK-001.scope` | programmer | `claude:sonnet` (D-04) |
| TASK-002 | El dueño deshace el inicio con «Deshacer inicio» y su confirmación; si falla, la app reintenta y avisa | Elemento completo (AC-01 a AC-10) | TASK-001 (contract) | 190 | `TASK-002.scope` | programmer | `claude:sonnet` (D-04) |

**Criterios que verifican el harness:** ninguno.

## Riesgos técnicos y preguntas abiertas
- `<dialog>` con `showModal()` en jsdom (Vitest) no está implementado: las pruebas unitarias de la web lo simulan o se apoyan en la aceptación (lo fija la nota de TASK-002).

## Para consolidar en el cierre
- Catálogo de diseño: el patrón de diálogo de confirmación (primero de la app; lo usará US-017), la tercera acción sobre `runTaskAction`, la sentencia única que condiciona `unstart` a `completed_at IS NULL`, y cerrar el hueco de `mergeLoaded` (D-09).
- `docs/feature-map.md`: fila «Deshacer el inicio de una tarea».
- ADR: ninguno nuevo.
