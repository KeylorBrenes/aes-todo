# TASK-001 — La tarea recuperada vuelve a la lista aunque su aviso ya se haya reemplazado

- **Historia/Enabler/Bug/Lote:** BUG-012
- **Track:** T1
- **Estado:** Ready
- **Agente asignado:** programador
- **Nivel de modelo:** claude
- **Datos que ve el rol:** solo código
- **Riesgo:** Low
- **Ciclos FAIL acumulados:** 0 / 3
- **Depends on:** none
- **Production budget:** 20
- **Test budget:** 60

## Objetivo y resultado esperado
Con la tarea A eliminada y su «Deshacer» en curso, si se elimina la tarea B (el aviso pasa a B) y
después el servidor recupera A, A vuelve a su lugar en la lista sin recargar; el aviso de B sigue
montado, con su «Deshacer», su temporizador y el foco donde estaba. Si deshacer A da 401, se avisa de
la sesión perdida como siempre; si falla tras los reintentos, no pasa nada visible.

## Fuera de alcance
- Textos nuevos, anuncios en la región `aria-live` o elementos nuevos (D-03, D-04 del defecto).
- `restoreTask`, `runTaskAction`, los reintentos, `TaskItem` y el servidor.
- El comportamiento con un solo aviso (sin otra eliminación de por medio): no cambia.

## Criterios que deja en verde
Única tarea: sin `.criteria`; la CI ejecuta las pruebas de `@BUG-012` y la regresión (`@US-007`
incluida).

## Superficie de cambio
`specs/BUG-012/TASK-001.scope`. Sin dependencias nuevas.

## Nota de diseño

### Causa
Eliminar B cambia `deleted.key` en `TaskPanel`, así que React desmonta el `DeletedNotice` de A y
monta otro. El de A, al volver `restoreTask`, ve `active.current === false` y descarta el resultado
antes de llamar a `onRestored`: la tarea recuperada nunca entra en `tasks`.

### Piezas
| Pieza | Nueva o existente | Responsabilidad | Producción |
|---|---|---|---|
| `undo` en `src/web/src/DeletedNotice.tsx` | Existente | El resultado `restored` llama a `onRestored` y el `unauthorized` a `onSessionLost` **también desmontado**: son del panel, no del aviso. Solo lo que toca el estado propio del aviso (`setPhase`, `setFailed`, `setRound`, el foco) sigue detrás de `active.current`; un `failed` desmontado no hace nada. El comentario del componente lo dice en una línea | ~6 |
| `showRestored` y el `onRestored` del `DeletedNotice` en `src/web/src/TaskPanel.tsx` | Existente | `onRestored={(task) => showRestored(task, deleted.key)}`: cada aviso lleva su clave. `showRestored(restored, key)` inserta siempre la tarea con `insertById` (sin duplicarla si su `id` ya está en `tasks`), y solo si `key` es la del aviso a la vista (`deletionCount.current === key`) quita el aviso (`setDeleted(null)`) y mueve el foco al «Eliminar» de la recuperada, como hoy. Con otra clave, el aviso y el foco no se tocan | ~10 |

Por qué así y no un estado «en vuelo» en el panel: el resultado ya llega por `onRestored`; basta con
no tirarlo y con que el panel sepa si el aviso que lo envía sigue siendo el de la vista. No hace falta
mover `restoreTask` fuera del aviso.

### Pruebas
| Prueba | Cambio |
|---|---|
| `src/web/src/DeletedNotice.test.tsx`, `desmontado mientras intenta, el resultado no llama a nada` | **Obligada a cambiar**: ahora, desmontado, un `restored` llama a `onRestored` con la tarea de la respuesta. Añadir: desmontado, un 401 llama a `onSessionLost`; desmontado, un `failed` no llama a nada ni lanza |
| `src/web/src/TaskPanel.test.tsx`, `describe('el aviso de la tarea eliminada')` | Añadir: eliminar A, «Deshacer» con la respuesta pendiente, eliminar B, terminar la respuesta → A en su lugar por id, el aviso es el de B (`undoButton('B')`) con el foco en él, y a los 8 s vence como siempre. Añadir: el mismo caso con 401 avisa de la sesión perdida; con `failed`, A sigue fuera y el aviso de B sigue igual |
| Las demás | Sin cambios; `recuperar después de eliminar otra tarea la devuelve a su lugar por id` sigue en verde |

### Patrón (nivel 2)
**Ninguno.** Un parámetro más en un manejador existente.

### Lo que no se hace
- No se cancela la petición de A al eliminar B: el servidor ya puede haberla recuperado.
- No se cambia la clave (`key`) del aviso ni cómo se reemplaza.

### ¿Cambia el catálogo de diseño?
No.

## Plan de commits
1. `fix(BUG-012): la tarea recuperada vuelve a la lista aunque su aviso se haya reemplazado` (los dos
   componentes y sus pruebas)

## Estados que introduce
Ninguno.

## Comandos de validación exactos
```
npm --prefix src/web test -- DeletedNotice TaskPanel
bash .claude/scripts/aes-lock.sh servers -- npm --prefix tests/acceptance test -- --grep "@BUG-012(?![\w-])|@US-007(?![\w-])"
bash ci/validate.sh
```
