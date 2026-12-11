# TASK-003 — El dueño recupera la última tarea eliminada con «Deshacer», y el foco sigue al aviso

- **Historia:** US-007
- **Track:** T2
- **Estado:** Ready
- **Agente asignado:** programmer
- **Nivel de modelo:** `claude:sonnet` (D-05 de US-007)
- **Datos que ve el rol:** solo código
- **Depende de:** TASK-002
- **Riesgo:** Medio (un temporizador y el foco)
- **Ciclos FAIL acumulados:** 2 / 3 (1: una regla de CSS que dejaba sin caja la región `aria-live`; 2: F-1, el lugar al deshacer)

## Objetivo y resultado esperado
Tras eliminar, abajo se ve «Tarea eliminada.» con «Deshacer» durante 8 s; «Deshacer» devuelve la tarea a su lugar, y el foco sigue D-04 y D-10. Es la última tarea: pone en verde el elemento completo.

## Fuera de alcance
- La papelera (US-015) y restaurar desde ella (US-016), aunque usen la misma ruta.
- Deshacer otra que no sea la última; una pila de avisos; pausar el aviso al pasar el ratón o con el foco (D-09 fija cuándo vuelve a contar).
- Un sistema genérico de avisos (`Toast`, un proveedor de contexto, una cola): hay un solo aviso en la app.
- Animaciones de entrada o salida.

## Criterios que pone en verde
Elemento completo (última tarea: sin `.criteria`).

## Nota de diseño

### Piezas
| Pieza | Nueva o existente | Responsabilidad |
|---|---|---|
| `api/taskAction.ts` | existente | `action` admite `'restore'` |
| `api/restoreTask.ts` | nueva | `restoreTask(id)` → `{ kind: 'restored'; task } \| { kind: 'unauthorized' } \| { kind: 'failed' }`, `accept = (task) => task.deletedAt === null` |
| `DeletedNotice.tsx` | nueva | El aviso de una tarea eliminada: su texto, «Deshacer», su intento y su temporizador |
| `TaskPanel.tsx` | existente | Guarda la última eliminación, monta el aviso, devuelve la tarea a su lugar y mueve el foco |
| `styles/deletedNotice.css` (importado en `styles.css`) | nueva | El aviso fijo abajo y el espacio que deja la página |
| `i18n/es/tasks.ts` | existente | Los textos nuevos |

**Patrón:** ninguno nuevo. El tiempo con `setTimeout` (perfil, «Reloj»: `page.clock` en aceptación, `vi.useFakeTimers` en Vitest), como las esperas de `runTaskAction`.

### Contrato
- `TaskPanel` guarda `deleted: { task: Task; neighbourId: number | null; key: number } \| null` (sin `index`: una posición guardada deja de valer si se agrega una tarea con el aviso a la vista, F-1 del ciclo 2). `neighbourId`, la vecina de D-10 que ya calcula `showDeleted` (TASK-002); `key` crece en cada eliminación y es la `key` del aviso, para que uno nuevo lo vuelva a montar y a contar.
- `showDeleted` (de TASK-002) también pone `deleted` y ya **no** mueve el foco a la vecina: el foco va a «Deshacer» (D-04), que el aviso enfoca al montarse.
- `<DeletedNotice key={deleted.key} task={deleted.task} onRestored={…} onExpired={…} onSessionLost={onSessionLost} />` se dibuja dentro de `section.tasks`, después de las listas y antes de la región `aria-live`. Mientras hay aviso, la sección lleva además la clase `tasks--with-notice`.
- `DeletedNotice`: `<div className="deleted-notice">` con `<p className="deleted-notice-text">Tarea eliminada.</p>`, el botón «Deshacer» (`secondary-button`, `id="deleted-notice-undo"`, `aria-label` `texts.undoDeleteLabel(text)` = «Deshacer eliminación: <texto>») y, si falló, `<p role="alert" className="task-alert">No se pudo deshacer. Intentar de nuevo.</p>`. No lleva `role="status"` ni `aria-live` propios: el anuncio es el de `TaskPanel` (catálogo, US-025: el único `status` es la línea de conexión).
- Estado del aviso: `phase: 'idle' \| 'restoring'`, `failed: boolean`, `round: number`. Un efecto que depende de `phase` y `round` programa, con `setTimeout`, la llamada a `onExpired` a los 8000 ms solo con `phase === 'idle'`, y lo limpia al cambiar o al desmontarse.
- Al montarse, el aviso enfoca «Deshacer».
- «Deshacer»: con una ref ignora el segundo clic; `phase = 'restoring'` (el texto pasa a «Deshaciendo…» con `aria-disabled="true"` y la etiqueta a «Deshaciendo eliminación: <texto>»), `failed = false`. Resultado `restored` → `onRestored(task)`. `unauthorized` → `onSessionLost()`. `failed` → `phase = 'idle'`, `failed = true`, `round + 1` (otros 8 s, D-09), foco en «Deshacer».
- `onRestored(task)` en `TaskPanel`: con `flushSync`, inserta la tarea de la respuesta en el `tasks` **actual** antes de la primera tarea con `id` menor, o al final si no hay ninguna, y pone `deleted = null`. `tasks` va siempre por `id` descendente: la lista del servidor viene así (`ORDER BY id DESC`), y una tarea agregada tiene un `id` mayor que todas y va primero (`showAdded`, `mergeLoaded`). Así la recuperada vuelve a su lugar aunque entretanto se haya agregado o eliminado otra; las completadas se siguen ordenando por `completedAt` al dibujarse; después, foco en `task-<id>-delete`.
- `onExpired()` en `TaskPanel`: antes de quitar el aviso mira si `document.activeElement` está dentro de `.deleted-notice`; con `flushSync`, `deleted = null`; si el foco estaba dentro, va a `task-<neighbourId>-delete` si existe, o a `#new-task`. Si estaba fuera, no se toca.
- Eliminar otra tarea con el aviso a la vista: `showDeleted` pone un `deleted` nuevo (otra `key`); el aviso nuevo enfoca su «Deshacer». La primera tarea sigue eliminada.

### Comportamiento dinámico
| Transición | Foco | Anuncio | Anillo de foco |
|---|---|---|---|
| Eliminada bien | «Deshacer» del aviso | «Tarea eliminada.» (región de `TaskPanel`, TASK-002) | Sí: llega por una acción del teclado o del ratón en el diálogo; `:focus-visible` decide |
| «Deshacer» | Se queda en el botón, «Deshaciendo…» | — | Igual |
| Recuperada | «Eliminar» de la tarea recuperada; el aviso desaparece | — | `:focus-visible` |
| Deshacer falla | «Deshacer» | `role="alert"` «No se pudo deshacer. Intentar de nuevo.» dentro del aviso | — |
| Vence con el foco en el aviso | «Eliminar» de la vecina (D-10) o `#new-task` | — | `:focus-visible` |
| Vence con el foco fuera | No se mueve | — | — |
| Otra eliminación | «Deshacer» del aviso nuevo | «Tarea eliminada.» otra vez (TASK-002 vacía la región al empezar) | — |
| 401 al deshacer | `onSessionLost()`; la tarea sigue eliminada | — | — |

### Estilos (`deletedNotice.css`)
- `.deleted-notice`: `position: fixed`; abajo a 16 px más `env(safe-area-inset-bottom, 0px)`; centrado, `width: calc(100% - 32px)`, `max-width: 608px` (la columna de 640 px menos sus márgenes); fondo `--surface`, borde de 1 px `--line` y la sombra de la barra inferior de `DESIGN.md` (`0 8px 24px` de tinta al 12 %); radio 20 px; `display: flex`, `flex-wrap: wrap`, `gap` 12 px, `align-items: center`, `justify-content: space-between`; relleno 12 px 16 px. Sin `--danger`.
- `.tasks--with-notice`: `padding-bottom: 7rem`, para que el aviso no tape la última tarea.
- Con `prefers-reduced-motion` no hay nada que quitar: no hay transición.

### Pruebas técnicas
| Archivo | Casos |
|---|---|
| `api/restoreTask.test.ts` (nuevo) | 200 con `deletedAt: null` → `restored`; 200 con `deletedAt` → `failed`; 401; 404 sin reintentar; red y 503 con los dos reintentos; ruta y método |
| `DeletedNotice.test.tsx` (nuevo, `vi.useFakeTimers`) | Al montarse, foco en «Deshacer» y su nombre; a los 7999 ms no llama a `onExpired`, a los 8000 sí; «Deshaciendo…», `aria-disabled` y segundo clic ignorado; mientras se intenta no vence aunque pasen 8 s; éxito → `onRestored`; fallo → alerta, foco y otros 8000 ms; 401 → `onSessionLost`; desmontado, el temporizador no llama a nada |
| `TaskPanel.test.tsx` | Tras eliminar se ve el aviso y el foco está en «Deshacer»; recuperar una pendiente y una completada (vuelven a su lugar, foco en su «Eliminar»); vencer con el foco dentro (vecina siguiente, anterior y `#new-task`) y con el foco fuera (no se mueve); una segunda eliminación reemplaza el aviso y la primera no vuelve; recuperar después de agregar una tarea con el aviso a la vista (la recuperada vuelve entre sus vecinas de antes, no en su posición numérica), y después de eliminar otra; `tasks--with-notice` solo con aviso |

## Mapa de pruebas afectadas
| Archivo | ¿Cambia? | Por qué |
|---|---|---|
| `TaskPanel.test.tsx` | Sí | El foco tras eliminar pasa de la vecina (TASK-002) a «Deshacer»: esos casos de TASK-002 cambian a «al vencer el aviso» |
| `test/responses.ts` | Puede | Una respuesta de `restore`, si hace falta un ayudante |
| `TaskItem.test.tsx` | No | `TaskItem` no cambia |

## Presupuesto
- **Presupuesto de producción:** 170 (`restoreTask.ts` 12, `taskAction.ts` 1, `DeletedNotice` 85, `TaskPanel` 40, textos 6, CSS 26)
- **Presupuesto de pruebas:** 380 (`restoreTask` 60, `DeletedNotice` 170, `TaskPanel` 150)

## Plan de commits
1. `feat(US-007): restoreTask` — `taskAction.ts`, `restoreTask.ts` y su prueba.
2. `feat(US-007): el aviso de la tarea eliminada` — `DeletedNotice`, sus textos, su CSS y sus pruebas.
3. `feat(US-007): deshacer la eliminación y el foco del aviso` — `TaskPanel` y sus pruebas.

## Comandos de validación
```
npm --prefix src/web test -- --run src/DeletedNotice.test.tsx src/TaskPanel.test.tsx src/api/restoreTask.test.ts
bash .claude/scripts/aes-lock.sh servers -- npm --prefix tests/acceptance test -- --grep "@US-007(?![\w-])"
bash ci/validate.sh
```

## Condición de terminado
`bash ci/validate.sh` en verde, todos los criterios de US-007 en verde y el guardián sin hallazgos.

## Informe de ejecución
