# TASK-002 — El dueño elimina una tarea con «Eliminar» y su confirmación; si falla, la app reintenta y avisa

- **Historia:** US-007
- **Track:** T2
- **Estado:** Ready
- **Agente asignado:** programmer
- **Nivel de modelo:** `claude:sonnet` (D-05 de US-007)
- **Datos que ve el rol:** solo código
- **Depende de:** TASK-001 (contract)
- **Riesgo:** Medio
- **Ciclos FAIL acumulados:** 0 / 3

## Objetivo y resultado esperado
Cada tarjeta tiene «Eliminar»; con la confirmación, la tarea sale de la lista y se anuncia «Tarea eliminada.». Si falla, la app reintenta y avisa; si la sesión venció, vuelve a entrar. Todavía sin el aviso con «Deshacer» (TASK-003).

## Fuera de alcance
- El aviso «Tarea eliminada.» con «Deshacer», `restoreTask` y la acción `'restore'` (TASK-003).
- La papelera, eliminar varias, un atajo de teclado.
- `--danger` en cualquier botón (D-03).
- Cambiar «Deshacer inicio» más allá de pasar su diálogo a `ConfirmDialog`.

## Criterios que pone en verde
AC-01, AC-02, AC-05, AC-06, AC-07, AC-09, AC-11.

## Nota de diseño

### Piezas
| Pieza | Nueva o existente | Responsabilidad |
|---|---|---|
| `api/task.ts` — `Task.deletedAt: string \| null` e `isTask` | existente | `deletedAt` es `null` o una cadena que se lee como fecha; sin él, no es una tarea |
| `api/taskAction.ts` | existente | `action` admite `'delete'` (solo la unión de tipos y la ruta: nada más cambia) |
| `api/deleteTask.ts` | nueva | `deleteTask(id)` → `{ kind: 'deleted'; task } \| { kind: 'unauthorized' } \| { kind: 'failed' }`, con `accept = (task) => task.deletedAt !== null` (como `unstartTask`) |
| `ConfirmDialog.tsx` | nueva, sale de `UndoStartDialog.tsx` | El diálogo modal de confirmación del catálogo (US-027), con props: `titleId`, `title`, `text`, `cancelText`, `confirmText`, `busyText`, `busy: boolean`, `onConfirm`, `onCancel`. Con `busy`, el botón de confirmar muestra `busyText` y los dos botones llevan `aria-disabled="true"` y no llaman a nada; Escape tampoco (el `cancel` hace `preventDefault` y no llama a `onCancel`) |
| `TaskItem.tsx` | existente | «Eliminar», su diálogo y su fallo |
| `TaskPanel.tsx` | existente | Quita la tarea eliminada, descarta lo que estaba en edición, anuncia y mueve el foco |
| `i18n/es/tasks.ts` | existente | Los textos nuevos |

**Patrón:** `ConfirmDialog` se extrae ahora porque hay dos usos (el catálogo lo había pospuesto «hasta el segundo diálogo»). Fase de tres valores más un booleano de fallo (catálogo, US-027): `DeletePhase = 'idle' \| 'confirming' \| 'deleting'` y `deleteFailed: boolean`.

### Lo que no se hace
- `ConfirmDialog` no conoce tareas ni pide nada; no lleva variantes de estilo ni `--danger`.
- No se crea un contexto, un reducer ni un hook `useTaskAction`: el estado sigue en `TaskItem`, como las otras acciones.
- `TaskPanel` no vuelve a pedir la lista tras eliminar: usa la respuesta.
- No se filtra `deletedAt` en la web: el servidor ya no entrega las eliminadas.
- La región `aria-live` no se duplica: la que ya anuncia «Tarea guardada» pasa a anunciar los dos textos.

### Contrato de los componentes
- `TaskItem` recibe dos props nuevas: `onDeleteStart: () => void` y `onDeleted: (task: Task) => void`.
- «Eliminar»: `button` `type="button"` `secondary-button`, `id="task-<id>-delete"`, texto `texts.deleteTask` («Eliminar»), `aria-label` `texts.deleteTaskLabel(text)` («Eliminar: <texto>»). Va **siempre**, también en edición y en una tarea completada: el bloque `.task-actions` se dibuja siempre, y «Eliminar» es su último botón.
- El diálogo: `ConfirmDialog` con `titleId="task-<id>-delete-title"`, título «¿Eliminar la tarea?», texto «La tarea irá a la papelera.», «Cancelar», «Eliminar», `busyText` «Eliminando…».
- `TaskPanel` reemplaza `saved: boolean` por `announcement: string` (`''`, `texts.taskSaved` o `texts.taskDeleted`); `onSaveStart` y `onDeleteStart` lo vacían.
- `showDeleted(task)` en `TaskPanel`: antes de quitarla, busca en su sección (`pending` o `completed`, tal como se dibujan) la tarea que la sigue, o la anterior si era la última; con `flushSync` la quita de `tasks`, llama a `onEditChange(task.id, null)` y pone `announcement`; después, foco en `task-<vecina>-delete` o, sin vecina, en `#new-task`.

### Comportamiento dinámico
| Transición | Foco | Anuncio | Anillo de foco |
|---|---|---|---|
| Clic en «Eliminar» | «Cancelar» del diálogo (D-08) | El diálogo por su nombre | Con teclado, sí; con ratón, según `:focus-visible` |
| «Cancelar» o Escape (sin `busy`) | «Eliminar» de la tarea | — | `:focus-visible` |
| «Eliminar» del diálogo | Se queda en ese botón, que dice «Eliminando…» con `aria-disabled` | — | Igual |
| Segundo clic, «Cancelar» o Escape con `busy` | No cambia | — | — |
| Eliminada bien | Diálogo cerrado; «Eliminar» de la tarea vecina, o `#new-task` | «Tarea eliminada.» en la región `polite` de `TaskPanel` (montada desde el principio) | `:focus-visible` |
| Falla (3 intentos, o una respuesta que no se reintenta, o un 200 sin `deletedAt`) | Diálogo cerrado; «Eliminar» de la tarea | `role="alert"` «No se pudo eliminar la tarea. Intentar de nuevo.» en el `listitem` | `:focus-visible` |
| Confirmar otra vez tras un fallo | Como «Eliminar» del diálogo | El aviso de fallo se quita al confirmar, no al abrir el diálogo (catálogo, US-027) | — |
| 401 | `onSessionLost()` sin reintentar; lo escrito en edición se conserva | — | — |

El aviso de fallo no reserva espacio: aparece debajo de la tarjeta como los demás `.task-alert`.

### Pruebas técnicas
| Archivo | Casos |
|---|---|
| `api/deleteTask.test.ts` (nuevo) | 200 con `deletedAt` → `deleted`; 200 con `deletedAt: null` → `failed` sin reintentar; 401 → `unauthorized`; 404 y 409 → `failed` sin reintentar; red caída y 503 → reintenta a 1 s y 2 s y, al tercero, `failed`; el segundo intento bien → `deleted`; ruta y método |
| `api/task.test.ts` | `deletedAt` ausente, número o fecha ilegible → no es tarea; `null` o fecha → sí |
| `ConfirmDialog.test.tsx` (de `UndoStartDialog.test.tsx`, con `git mv`) | Lo que ya comprobaba, con sus props; con `busy`: texto, `aria-disabled` en los dos, ni clic ni Escape llaman a nada |
| `TaskItem.test.tsx` | «Eliminar» en pendiente, iniciada, completada y en edición; abrir, cancelar y Escape (foco); confirmar con éxito llama a `onDeleteStart` y `onDeleted`; «Eliminando…» y segundo clic ignorado; fallo (alerta, foco, se quita al confirmar otra vez); 401 |
| `TaskPanel.test.tsx` | La tarea sale de pendientes o de completadas sin mover las demás; foco a la siguiente, a la anterior (última de la sección) y a `#new-task` (lista vacía); «No hay tareas pendientes.» y la sección «Completadas» que desaparece; se anuncia «Tarea eliminada.» también dos veces seguidas; lo que estaba en edición se descarta (`onEditChange(id, null)`) |

## Mapa de pruebas afectadas
| Archivo | ¿Cambia? | Por qué |
|---|---|---|
| `src/web/src/test/responses.ts` | Sí | `apiTask` con `deletedAt = null` |
| `api/addTask.test.ts`, `listTasks.test.ts`, `updateTask.test.ts`, `completeTask.test.ts`, `task.test.ts` | Sí | Sus tareas literales llevan `deletedAt: null` |
| `TaskItem.test.tsx` | Sí | Las dos listas completas de botones (líneas ~353 y ~1016) incluyen «Eliminar»; las props nuevas |
| `UndoStartDialog.test.tsx` | Sí | Pasa a `ConfirmDialog.test.tsx` |
| `TaskPanel.test.tsx` | Sí | `announcement` en lugar de `saved` (mismo comportamiento) y los casos nuevos |
| `App.test.tsx`, `NewTaskForm.test.tsx` | No | No construyen tareas ni cuentan botones de la tarjeta |

## Presupuesto
- **Presupuesto de producción:** 170 (`task.ts` 4, `taskAction.ts` 2, `deleteTask.ts` 12, `ConfirmDialog` neto 20, `TaskItem` 75, `TaskPanel` 40, textos 10, CSS 0)
- **Presupuesto de pruebas:** 400 (`deleteTask` 70, `task` 20, literales 20, `ConfirmDialog` 40, `TaskItem` 140, `TaskPanel` 110)

## Plan de commits
1. `struct(US-007): ConfirmDialog sale de UndoStartDialog` — `git mv` de los dos archivos, las props, el uso en `TaskItem`. Sin `busy` todavía; las pruebas, verdes.
2. `feat(US-007): deletedAt en la tarea de la web` — `task.ts` con su prueba y los literales y `responses.ts`.
3. `feat(US-007): deleteTask` — `taskAction.ts`, `deleteTask.ts` y su prueba.
4. `feat(US-007): confirmación con busy` — `busy` en `ConfirmDialog` y sus pruebas.
5. `feat(US-007): eliminar desde la tarjeta` — `TaskItem`, `TaskPanel` (sus props pasan en el mismo commit), los textos y las pruebas.

## Comandos de validación
```
npm --prefix src/web test -- --run src/TaskItem.test.tsx src/TaskPanel.test.tsx src/ConfirmDialog.test.tsx src/api/deleteTask.test.ts
bash .claude/scripts/aes-lock.sh servers -- npm --prefix tests/acceptance test -- --grep "@US-007-AC-0[125679](?![\w-])|@US-007-AC-11(?![\w-])"
bash ci/validate.sh
```

## Condición de terminado
`bash ci/validate.sh` en verde, los criterios de `TASK-002.criteria` en verde contra el servidor con TASK-001 integrado, y el guardián sin hallazgos.

## Informe de ejecución
