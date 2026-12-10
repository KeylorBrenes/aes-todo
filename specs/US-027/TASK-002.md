# TASK-002 — El dueño deshace el inicio con «Deshacer inicio» y su confirmación; si falla, la app reintenta y avisa

- **Historia:** US-027
- **Track:** T2
- **Estado:** Ready
- **Agente asignado:** programmer
- **Nivel de modelo:** claude:sonnet — solo Claude, por decisión del humano (D-04)
- **Datos que ve el rol:** solo código
- **Riesgo:** Bajo
- **Depende de:** TASK-001 (contract)
- **Presupuesto de producción:** 190 líneas
- **Test budget:** 380
- **Ciclos FAIL acumulados:** 0 / 3

## Objetivo y resultado esperado
En cada tarea iniciada y sin completar, «Deshacer inicio» abre un diálogo de confirmación; al confirmar, la app pide `POST /api/tasks/{id}/unstart` con los reintentos de siempre y la tarea vuelve a «Iniciar», o avisa si no lo logra.

## Alcance
`unstartTask`, el diálogo, el botón y su estado en `TaskItem`, el reemplazo en `TaskPanel`, los textos, los estilos y sus pruebas Vitest.

## Fuera de alcance
- El servidor: TASK-001 (aquí solo su contrato, `specs/US-027/plan.md`).
- Un componente de diálogo genérico para otras historias (US-017 decide cuando llegue).
- Cambiar `mergeLoaded` (D-09).
- Cambiar «Iniciar», «Completar» o «Editar», salvo el orden en que conviven (abajo).

## Criterios que pone en verde
El elemento completo: AC-01 a AC-10 (última tarea, sin `.criteria`).

## Contexto técnico
Contrato: `specs/US-027/plan.md` (API y Pantalla). Catálogo: «Acción por tarea con reintentos fijos: `runTaskAction`» (US-008, US-009), «`TaskItem` con una columna de acciones» (US-006), foco puesto con `flushSync` y una ref (US-008). `DESIGN.md`: botones de píldora, tarjetas de 20 px, `--surface`, `--ink`, sin `--danger` fuera de la papelera.

## Superficie de cambio
Publicada en `specs/US-027/TASK-002.scope`.

## Restricciones y permisos
Sin dependencias nuevas (ni polyfill de `<dialog>`).

## Nota de diseño

### Piezas
| Pieza | Nueva o existente | Responsabilidad (una) |
|---|---|---|
| `api/taskAction.ts` | Existente | La unión de `action` pasa a `'start' \| 'complete' \| 'unstart'` (las dos firmas). Nada más |
| `api/unstartTask.ts`, `unstartTask(id): Promise<UnstartTaskResult>` | Nueva | Como `startTask`: `runTaskAction(id, 'unstart', (task) => task.startedAt === null)`; `done` → `{ kind: 'unstarted', task }`. Un 409 es `failed` (lo hace ya `runTaskAction`: estado < 500 distinto de 200) |
| `UndoStartDialog.tsx`, `UndoStartDialog({ onConfirm, onCancel })` | Nueva | El diálogo modal de confirmación y nada más: un `<dialog>` con `aria-labelledby` a su `h2`, el texto y los dos botones (abajo). Al montarse, `showModal()` y foco en «Cancelar» (ref). «Cancelar» → `onCancel()`. El evento `cancel` (Escape) → `preventDefault()` y `onCancel()`. «Deshacer inicio» → `onConfirm()`. No pide nada ni conoce la tarea |
| `TaskItem.tsx` | Existente | Suma la fase `UndoPhase = 'idle' \| 'confirming' \| 'undoing' \| 'failed'`, el botón «Deshacer inicio», el `UndoStartDialog` montado solo en `confirming`, `undoStart()` y su aviso. Prop nueva `onUnstarted: (task: Task) => void` |
| `TaskPanel.tsx` | Existente | Pasa `onUnstarted={replaceTask}`. Primero, en un commit `struct:`, `showStarted` pasa a llamarse `replaceTask` (BUG-011, D-10) |
| `i18n/es/tasks.ts` | Existente | `undoStart: 'Deshacer inicio'`, `undoingStart: 'Deshaciendo…'`, `undoStartLabel: (text) => \`Deshacer inicio: ${text}\``, `undoingStartLabel: (text) => \`Deshaciendo…: ${text}\``, `undoStartFailed: 'No se pudo deshacer el inicio. Intentar de nuevo.'`, `undoStartTitle: '¿Deshacer el inicio?'`, `undoStartWarning: 'Se perderá la hora de inicio.'`, `undoStartConfirm: 'Deshacer inicio'`, `undoStartCancel: 'Cancelar'` |
| `styles/dialog.css` (+ su `@import` en `styles.css`) | Nueva | `.confirm-dialog`: fondo `--surface`, texto `--ink`, sin borde, radio 20 px, `padding: 24px`, `max-width: min(400px, calc(100vw - 32px))`; `::backdrop` con `--ink` al 40 %; título 20 px 800 sin margen superior; botones en fila que se parte (`flex-wrap`, `gap: 8px`, `justify-content: flex-end`). Sin animación |
| `test/dialog.ts`, `stubDialog()` | Nueva | Para Vitest: jsdom no implementa `showModal`/`close`. Define en `HTMLDialogElement.prototype` `showModal` (pone `open`) y `close` (quita `open` y emite `close`) si no existen, y devuelve una función que los restaura. Lo usan `UndoStartDialog.test.tsx`, `TaskItem.test.tsx` y `TaskPanel.test.tsx` (US-017 lo reutilizará) |

### Botones de la tarjeta
- `canUndoStart = task.startedAt !== null && !done && !editing`; `canStart` no cambia.
- En `.task-actions`, «Deshacer inicio» va en el lugar de «Iniciar» (nunca se ven los dos): orden «Iniciar» o «Deshacer inicio», «Completar», «Editar». `type="button"`, `secondary-button`, `aria-label` `undoStartLabel(text)` (o `undoingStartLabel` en `undoing`), `aria-disabled="true"` en `undoing`, ref `undoButtonRef`. «Iniciar» recibe una ref `startButtonRef`.
- La condición que monta `.task-actions` suma `canUndoStart`.

### Comportamiento dinámico
| Transición | Foco | Se anuncia | Anillo de foco |
|---|---|---|---|
| Clic o Intro en «Deshacer inicio» (`idle` o `failed`) → `confirming` | «Cancelar» del diálogo | El diálogo, por su nombre («¿Deshacer el inicio?») al recibir el foco | Lo decide `:focus-visible` (`base.css`), como hoy |
| En `confirming`, «Cancelar» o Escape → `idle` (o `failed` si venía de ahí, con su aviso) | `undoButtonRef` (`flushSync` del cambio de fase y luego `focus()`) | Nada | Igual |
| En `confirming`, «Deshacer inicio» del diálogo → `undoing` | `undoButtonRef` (ya «Deshaciendo…»), con `flushSync` | Nada | Igual |
| Clic en «Deshaciendo…» | No cambia | Nada | — |
| `unstarted` → la tarea sin inicio | `flushSync(() => onUnstarted(task))`, fase `idle`, luego `startButtonRef.current?.focus()` | Nada (el foco nombra «Iniciar: …») | Igual |
| `failed` (3 intentos, 409, otro estado, cuerpo inesperado) | `undoButtonRef` (no se mueve) | `<p role="alert" className="task-alert">` `undoStartFailed`, montado al fallar como los otros avisos | — |
| De `failed`, pulsar otra vez | Como `idle` → `confirming`; el aviso se quita al confirmar (fase `undoing`), no al abrir el diálogo | — | — |
| `unauthorized` | Fase `idle`, `onSessionLost()` | Lo de la pantalla de entrar | — |
| El componente se desmonta durante el intento | Nada (`active.current`, como `start`) | — | — |

Un intento a la vez con una ref `undoing` como `starting`. El diálogo no se reabre mientras `undoing`.

### Patrón (nivel 2)
- **Ninguno.** `UndoStartDialog` es concreto (textos fijos, dos callbacks): el único diálogo de la app. Generalizarlo («título, texto, botón») tiene razón futura (US-017), no presente, y cuesta poco hacerlo entonces.

### Lo que no se hace
- Sin componente `ConfirmDialog` genérico ni props de texto.
- Sin librería de diálogos ni `role="dialog"` hecho a mano: `<dialog>` nativo con `showModal()` (foco atrapado, Escape y página inerte los da el navegador).
- Sin bloquear «Completar» o «Editar» mientras se deshace (como «Iniciar» hoy).
- Sin anunciar el éxito en una región viva: el foco en «Iniciar» basta, como al iniciar.
- Sin tocar `mergeLoaded` (D-09) ni la forma de `Task`.
- Sin reintentos propios: los de `runTaskAction`.
- Sin `--danger` ni rojo en el botón de confirmar (`action-button`).

### Nivel 1 donde no es obvio
`unstartTask` solo dice ruta y cuerpo aceptado; `UndoStartDialog` no sabe de red; `TaskItem` orquesta fase, diálogo y foco; `TaskPanel` solo reemplaza la tarea por `id`.

### Pruebas que la tarea obliga a cambiar
| Prueba | Por qué cambia | En la superficie |
|---|---|---|
| `TaskItem.test.tsx` | Suma `onUnstarted` a sus `renderItem` y `vi.mock('./api/unstartTask')`; sus pruebas de hoy no cambian (la lista exacta de botones de la línea 340 es de una tarea sin iniciar). Casos nuevos abajo | Sí |
| `TaskPanel.test.tsx` | Casos nuevos de deshacer; `stubDialog()` | Sí |
| `api/startTask.test.ts`, `api/completeTask.test.ts` | No cambian: `runTaskAction` solo amplía su unión | No |
| `test/responses.ts` | Suma `unstartedTask(id, text)` (tarea con `startedAt: null`) | Sí |
| `tests/acceptance/**` | Las escribió QA | No (protegidas) |

### Casos que cubren las pruebas técnicas
- **`api/unstartTask.test.ts`:** POST a `/api/tasks/{id}/unstart`; 200 con `startedAt: null` → `unstarted`; 200 con `startedAt` no nulo → `failed`; 409 → `failed` con una sola petición; 401 → `unauthorized` sin reintentar; red, 503 → reintenta a 1000 y 2000 ms y acaba en `failed` al tercero; 200 tras un 503 → `unstarted`.
- **`UndoStartDialog.test.tsx`:** se abre modal con su nombre, texto y los dos botones en orden; foco en «Cancelar»; «Cancelar» y el evento `cancel` llaman a `onCancel` (y no a `onConfirm`); «Deshacer inicio» llama a `onConfirm`.
- **`TaskItem.test.tsx`:** iniciada y sin completar muestra «Deshacer inicio» (con su `aria-label`) y no «Iniciar»; sin iniciar, o completada, no lo muestra; en edición no lo muestra; cada fila de «Comportamiento dinámico» (foco, aviso, `aria-disabled`, un solo intento con doble clic, cancelar sin llamar a `unstartTask`, `unauthorized` llama a `onSessionLost`).
- **`TaskPanel.test.tsx`:** deshacer una de dos tareas iniciadas deja la otra con su hora y el orden igual; tras deshacer, la tarea muestra «Iniciar».
- Sin pruebas de propiedades: nada se normaliza ni se interpreta de nuevo.

### Presupuesto por pieza (producción)
`taskAction.ts` 2 · `unstartTask.ts` 16 · `UndoStartDialog.tsx` 55 · `TaskItem.tsx` 55 · `TaskPanel.tsx` 8 (renombre incluido) · textos 10 · `dialog.css` 35 · `test/dialog.ts` cuenta como prueba. Total ≈ 181.

### Plan de commits
1. `struct(US-027): rename showStarted to replaceTask` (BUG-011) — `TaskPanel.tsx` solo.
2. `feat(US-027): unstartTask` — `taskAction.ts`, `unstartTask.ts` y su prueba.
3. `feat(US-027): undo-start confirmation dialog` — `UndoStartDialog.tsx`, `test/dialog.ts`, `dialog.css` con su `@import`, los textos del diálogo y sus pruebas.
4. `feat(US-027): undo the start of a task` — `TaskItem.tsx`, `TaskPanel.tsx` (`onUnstarted`, en el mismo commit que la prop), los demás textos, `responses.ts` y las pruebas de `TaskItem` y `TaskPanel`.

### ¿Cambia el catálogo de diseño?
Sí, al cierre: el diálogo de confirmación nativo (`showModal`, foco en «Cancelar», `stubDialog` para jsdom) y la tercera acción sobre `runTaskAction`.

## Comandos exactos de validación
```
npm --prefix src/web test -- --run src/api/unstartTask.test.ts src/UndoStartDialog.test.tsx src/TaskItem.test.tsx src/TaskPanel.test.tsx
bash .claude/scripts/aes-lock.sh servers -- npm --prefix tests/acceptance test -- --grep "@US-027(?![\w-])"
bash ci/validate.sh
```
