# TASK-002 — El dueño edita, guarda o cancela desde la lista

- **Historia:** US-006
- **Track:** T2
- **Estado:** Ready
- **Agente asignado:** programmer
- **Nivel de modelo:** claude:sonnet — solo Claude, por decisión del humano (D-05)
- **Datos que ve el rol:** solo código
- **Riesgo:** Bajo
- **Depende de:** TASK-001 (contract)
- **Ciclos FAIL acumulados:** 0 / 3

## Objetivo y resultado esperado
Cada tarea de la lista tiene «Editar»; el dueño cambia su texto y lo guarda o cancela, sin perder lo escrito si falla o vence la sesión.

## Alcance
El módulo de API, la tarjeta editable, lo escrito en edición guardado en `App`, los textos, los estilos y la normalización del texto compartida con el formulario de agregar.

## Fuera de alcance
- El servidor (TASK-001).
- `NewTaskForm.tsx`: no cambia (usa `checkTaskText`, cuya firma no cambia).
- Marca de «editada», deshacer, eliminar, tocar el texto para editar, atajos.

## Criterios que pone en verde
Es la última tarea: la CI ejecuta el elemento completo (AC-01 a AC-09).

## Contexto técnico
Contrato y decisiones: `specs/US-006/plan.md` (Pantalla) y `specs/US-006/US-006.md`. `DESIGN.md` (tarjeta de tarea, botones). Catálogo: borrador en `App` por encima del componente que se desmonta (US-004), anuncio de éxito en `<p aria-live="polite">` oculto sin `role`, campo `readOnly` mientras se envía, errores por campo como descripción, un módulo por llamada a la API, textos en `i18n/es/tasks.ts`, `.action-button` y `.secondary-button`, foco con ref de origen.

## Superficie de cambio
Publicada en `specs/US-006/TASK-002.scope`.

## Restricciones y permisos
Sin dependencias nuevas.

## Nota de diseño

### Piezas
| Pieza | Nueva o existente | Responsabilidad (una) |
|---|---|---|
| `taskRules.ts`, `normalizeTaskText(text: string): string` | Nueva | La normalización del servidor (`TaskText::parse`): `\r\n` y `\r` → `\n`, sin blancos Unicode (`\p{White_Space}`) en los extremos |
| `taskRules.ts`, `checkTaskText` | Existente | Pasa a medir sobre `normalizeTaskText(text)` en vez de `text.trim()`. Misma firma |
| `api/updateTask.ts`, `updateTask(id: number, text: string): Promise<UpdateTaskResult>` | Nueva | `PATCH /api/tasks/{id}` con `{"text"}` tal como se escribió. 200 con `isTask` → `{kind:'saved', task}`; 401 → `{kind:'unauthorized'}`; cualquier otra cosa (400, 404, 503, red, cuerpo inesperado o no JSON) → `{kind:'failed'}`. Igual que `addTask` |
| `TaskItem.tsx`, `TaskItem` | Existente (US-008) | Una tarjeta de tarea: suma la edición del texto a lo que ya tiene (texto, fechas, «Iniciar»)
| `TaskPanel.tsx` | Existente | Pinta cada tarea con `TaskItem`, reemplaza en la lista la tarea guardada (por `id`, mismo lugar) y tiene la región que anuncia «Tarea guardada» |
| `App.tsx` | Existente | Guarda lo escrito en edición por `id` (`edits`), como `draft`; «Cerrar sesión» lo vacía, un 401 no |
| `i18n/es/tasks.ts` | Existente | Los textos nuevos (abajo) |
| `styles/tasks.css` | Existente | La fila de acciones de la tarjeta y el campo en edición |
| `test/responses.ts` | Existente | `savedTask(id, text, …)`: un 200 con `apiTask(…)` (con `startedAt`, de US-008), como `startedTask` |

**Estado de edición = presencia en `edits`.** `App` tiene `const [edits, setEdits] = useState<ReadonlyMap<number, string>>(new Map())` y lo pasa a `TaskPanel` con `onEditChange(id: number, text: string | null)` (`null` quita la entrada). Una tarea está en edición si y solo si `edits.has(task.id)`; el valor es lo escrito. Así, cuando `TaskPanel` se desmonta por un 401 y vuelve a montarse al entrar, las tareas que estaban en edición se ven en edición con lo escrito (D-02). `signOutDone` hace `setEdits(new Map())` junto a `setDraft('')`. Una entrada cuya tarea ya no está en la lista no se muestra y no molesta.

**`TaskItem`** (de US-008: lo que ya hace, «Iniciar», su aviso y su foco, no cambia). Props nuevas: `edit: string | undefined`, `onEditChange(text: string | null)`, `onSaveStart()`, `onSaved(task: Task)`; `onSessionLost` ya existe. Estado local nuevo: `error: TaskTextError | null`, `saveFailed: boolean`, `sending: boolean`; refs: `fieldRef`, `editButtonRef` y `submitting` (ignora un segundo envío, como `NewTaskForm`). El ref `active` de US-008 (desmontada) vale también para el guardado.
- **Vista** (`edit === undefined`): `.task-body` como hoy (texto y fechas). En la columna de acciones, un `<div className="task-actions">` con el «Iniciar» de US-008 (si la tarea no está iniciada, sin cambios) y `<button type="button" className="secondary-button" ref={editButtonRef}>Editar</button>` (nombre accesible exacto «Editar», el del contrato). Pulsarlo: `flushSync(() => onEditChange(task.text))` y después `fieldRef.current?.focus()`.
- **Edición** (`edit !== undefined`): en lugar de `<p className="task-text">`, dentro de `.task-body`, un `<form noValidate className="task-edit">` con `<label htmlFor="task-edit-{id}" className="visually-hidden">Texto de la tarea</label>`, `<textarea id="task-edit-{id}" rows={3} value={edit} readOnly={sending}>` con `aria-invalid`/`aria-describedby="task-edit-{id}-error"` solo con error, el error en `<p id=… className="field-error">` y un `<div className="task-edit-actions">` con `<button type="submit" className="action-button">Guardar</button>` y `<button type="button" className="secondary-button">Cancelar</button>`. Las fechas siguen debajo, como en la vista. En la columna de acciones queda solo «Iniciar» (si corresponde); «Editar» no se muestra. Si `saveFailed`, `<p role="alert" className="task-alert">No se pudo guardar la tarea. Intentar de nuevo.</p>`, hermano del aviso de US-008 (el `alert` no contiene controles).
- **Guardar** (submit): si `submitting`, nada. Limpiar `error` y `saveFailed`. `checkTaskText(edit)` ≠ `null` → `error`, foco al campo, sin llamada. `normalizeTaskText(edit) === task.text` → cerrar (abajo), sin llamada. Si no: `onSaveStart()`, `sending`, `updateTask(task.id, edit)`; si `!active.current` al volver, nada más. `saved` → `flushSync(() => { onSaved(result.task); onEditChange(null); })` y foco a «Editar»; `unauthorized` → `onSessionLost()` (la entrada de `edits` se queda); `failed` → `saveFailed = true`, el foco no se mueve (sigue en «Guardar»).
- **Cancelar** o **Escape** en el campo (`onKeyDown`, `event.key === 'Escape'`, con `preventDefault`): si `submitting`, nada. Si no, cerrar.
- **Cerrar**: limpiar `error` y `saveFailed`, `flushSync(() => onEditChange(null))` y `editButtonRef.current?.focus()`.
- **Foco**: siempre en el manejador, con `flushSync`, como el «Iniciar» de US-008 (el control nuevo nace en el mismo render que desmonta el anterior). Sin `useEffect` de foco: al cargar la lista o al remontarla tras volver a entrar, nada se mueve.

**`TaskPanel`**: props nuevas `edits` y `onEditChange(id, text | null)`. `showSaved(task)` reemplaza la tarea con el mismo `id` en su posición. Estado `saved: boolean` para `<p aria-live="polite" className="visually-hidden">{saved ? 'Tarea guardada' : ''}</p>`, montado siempre (después de la lista, fuera de ella); `onSaveStart` lo pone en `false` y `onSaved` en `true`, para que dos guardados seguidos se anuncien.

**Textos** (`tasksTexts`, claves que no existen en otros catálogos): `editTask: 'Editar'`, `editTaskLabel: 'Texto de la tarea'`, `saveTask: 'Guardar'`, `cancelEdit: 'Cancelar'`, `saveTaskFailed: 'No se pudo guardar la tarea. Intentar de nuevo.'`, `taskSaved: 'Tarea guardada'`. Los errores de regla reutilizan `taskRequired` y `taskTooLong`.

### Patrón (nivel 2)
- **Ninguno nuevo.** `TaskItem` ya existe (US-008) y es donde el catálogo espera las acciones de la tarjeta; la edición se suma ahí.
- **Lo escrito en edición en `App`**, mismo patrón que `draft` de US-004 (D-02).

### Lo que no se hace
- Sin generalizar `NewTaskForm` y la edición en un componente de formulario común: sus estados, foco y textos difieren.
- Sin `TaskList`, contexto, reductor ni estado global: `App` → `TaskPanel` → `TaskItem` por props basta.
- Sin almacenamiento del navegador para lo escrito.
- Sin cerrar la edición de otras tareas al abrir una (D-03).
- Sin `disabled` en «Guardar» o «Cancelar» mientras se envía (catálogo: pierde el foco); se ignoran con `submitting`.
- Sin volver a pedir la lista tras guardar: la tarea de la respuesta reemplaza a la de la lista.
- Sin `role="status"` nuevo; sin `aria-live` dentro de cada tarjeta.
- Sin botón de cerrar el aviso de fallo: desaparece al volver a guardar o al cancelar.
- Sin cambiar `NewTaskForm.tsx`.

### Estilos
- `.task-actions`: `display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px`, en la columna de acciones de `.task-item` (US-008); a 480 px o menos, `justify-content: flex-start`, como `.task-action`. Su `justify-self` pasa al contenedor.
- `.task-edit-actions`: `display: flex; flex-wrap: wrap; gap: 8px`. Los botones usan las clases existentes; a 360 px se parten en líneas, nunca desplazamiento horizontal.
- `.task-edit`: rejilla de una columna `minmax(0, 1fr)` con `gap: 8px`. El `textarea` toma el estilo de los campos existentes (el mismo que «Nueva tarea»), `width: 100%`, `min-width: 0`, `resize: vertical`.
- Ningún anillo de foco propio (regla global `:focus-visible`).

### Pruebas que la tarea obliga a cambiar
| Prueba | Por qué cambia / por qué no | En la superficie |
|---|---|---|
| `src/web/src/TaskItem.test.tsx` | De US-008: sus `render(<TaskItem …/>)` necesitan las props nuevas (`edit` `undefined`); sus casos de «Iniciar» siguen valiendo sin cambiar lo que comprueban. Los casos nuevos de la edición van aquí | Sí |
| `src/web/src/TaskPanel.test.tsx` | Todos los `render(<TaskPanel …/>)` necesitan `edits` y `onEditChange`; `items()` ya compara `.task-text`. Casos nuevos de reemplazo y anuncio | Sí |
| `src/web/src/App.test.tsx` | Los casos de tareas siguen valiendo; casos nuevos: lo escrito sobrevive al 401 y «Cerrar sesión» lo descarta | Sí |
| `src/web/src/taskRules.test.ts` | Casos de `normalizeTaskText` y de `checkTaskText` con U+FEFF y U+0085 | Sí |
| `src/web/src/NewTaskForm.test.tsx` | No cambia: sus blancos (espacio, tabulador, saltos) siguen siendo `required` | No |
| `src/web/src/i18n/es.test.ts` | No cambia: comprueba que ninguna clave se repita, y las nuevas no se repiten | No |
| `tests/acceptance/tests/us-004.spec.ts`, `us-005.spec.ts`, `us-008.spec.ts` | La tarjeta suma «Editar»: `readItems` ya quita los botones de la lectura; la regresión de esas historias debe seguir verde con la columna de acciones nueva | No (protegidas) |
| `tests/acceptance/support/start.ts`, `startButton` | Buscaba «el único botón» de la tarjeta; con «Editar» eran dos. QA lo dejó neutral (por su nombre accesible) en `spec/US-006-start-helper`, que se integra antes que esta tarea | No (protegida) |

### Nivel 1 donde no es obvio
Solo `updateTask.ts` conoce la URL y la forma de la respuesta. `normalizeTaskText` es la única copia en la web de la normalización de `TaskText::parse`: la comparación «sin cambios» usa **esa** función contra `task.text`, que el servidor guardó con la misma regla. `\p{White_Space}` es la propiedad que usa `char::is_whitespace` de Rust; `String.prototype.trim` no lo es (difiere en U+FEFF y U+0085).

### Comportamiento dinámico de la interfaz
| Transición (qué la causa) | Dónde va el foco | Qué se anuncia y en qué región | Anillo de foco |
|---|---|---|---|
| Carga de la lista, y remontaje tras volver a entrar con tareas en edición | No se mueve (la vuelta a entrar sigue el foco de US-002) | Nada | — |
| «Editar» | Al campo de esa tarea | Nada (el lector lee la etiqueta y el valor del campo) | Solo con teclado (`:focus-visible`) |
| «Guardar» con error de regla | Al campo | El error como descripción del campo, sin región viva | Solo con teclado |
| «Guardar» sin cambios | Al «Editar» de esa tarea | Nada | Solo con teclado |
| «Guardar» con éxito | Al «Editar» de esa tarea | «Tarea guardada» en la región `aria-live="polite"` de `TaskPanel`, montada siempre | Solo con teclado |
| «Guardar» falla | Se queda en «Guardar» | «No se pudo guardar la tarea. Intentar de nuevo.» en el `role="alert"` insertado en la tarjeta | Solo con teclado |
| «Guardar» con 401 | Lo de US-004: «Iniciar sesión» con el foco en «Usuario» | Lo de US-004 | — |
| «Cancelar» o Escape | Al «Editar» de esa tarea | Nada | Solo con teclado |
| Volver a guardar tras un fallo | Según el resultado | El `alert` se quita al empezar el envío | — |

- **Regiones vivas:** la de «Tarea guardada» está montada desde que se monta `TaskPanel`; el `alert` del fallo se inserta. Sigue habiendo un solo `role="status"` (el de `App`).
- **Espacio reservado:** el error y el aviso no reservan espacio vacío.
- **Respuestas que cubren las pruebas técnicas** (`updateTask` y `TaskItem`): 200 con tarea válida; 200 con cuerpo inesperado y con uno que no es JSON; 400; 404; 401; 503; red caída. Y el `PATCH` lleva `Content-Type: application/json`, `credentials: 'same-origin'` y `{"text"}` sin normalizar.

### Casos que cubren las pruebas técnicas
- **`normalizeTaskText`** (propiedades, con muestras generadas o fijas): es idempotente (`n(n(x)) === n(x)`); el resultado no empieza ni termina con un carácter `\p{White_Space}` ni contiene `\r`; para cada punto de código de U+0000 a U+FFFF sin sustitutos, `n(c) === ''` si y solo si `c` es `\p{White_Space}` (la misma propiedad que `para_cada_caracter_de_unicode_vale_si_y_solo_si_no_es_blanco` del servidor). Ejemplos, en notación de escape: `"uno\r\ndos\rtres"` → `"uno\ndos\ntres"`; `" hola\u3000"` → `"hola"`; `"\uFEFF"` no cambia; `"\u0085a"` → `"a"`.
- **`checkTaskText`:** con U+FEFF solo, `null` (el servidor lo acepta); con U+0085 solo, `required`; los casos existentes siguen igual.
- **`TaskItem`:** cada fila de la tabla anterior, con foco y textos; dos guardados seguidos; Escape y «Cancelar» no hacen nada mientras se envía; un segundo «Guardar» durante el envío no repite la llamada; el campo `readOnly` durante el envío; el valor inicial es el texto guardado; «Iniciar» y su aviso funcionan igual en una tarea en edición, y el aviso de guardar y el de iniciar conviven; una tarea iniciada también se edita y conserva su línea «Iniciada el …».
- **`TaskPanel`:** la tarea guardada reemplaza a la de la lista en el mismo lugar y las demás no cambian; dos tareas en edición a la vez son independientes (AC-07); el anuncio.
- **`App`:** con un 401 al guardar, «Iniciar sesión»; al volver a entrar, la tarea sigue en edición con lo escrito; «Cerrar sesión» y volver a entrar → sin edición.

### ¿Cambia el catálogo de diseño?
Sí, al cierre: la columna `.task-actions` de `TaskItem` con varias acciones, el estado de edición como entradas de `edits` en `App`, `normalizeTaskText` como única normalización del texto en la web, y la región de «Tarea guardada» en `TaskPanel`.

## Commit plan
1. `fix:` `normalizeTaskText` y `checkTaskText` sobre ella, con sus pruebas.
2. `feat:` `updateTask` con sus pruebas (y `savedTask` en `test/responses.ts`).
3. `feat:` `TaskItem`, los textos y los estilos, con sus pruebas (AC-01 a AC-05, AC-08, AC-09).
4. `feat:` `TaskPanel` y `App` con `edits`, con sus pruebas (AC-06, AC-07).

## Comandos exactos de validación
```
npm --prefix src/web test -- --run src/taskRules.test.ts
npm --prefix src/web test -- --run src/TaskItem.test.tsx
npm --prefix src/web test -- --run src/TaskPanel.test.tsx
bash .claude/scripts/aes-lock.sh servers -- npm --prefix tests/acceptance test -- --grep "@US-006(?![\w-])"
bash .claude/scripts/aes-lock.sh servers -- npm --prefix tests/acceptance test -- --grep "@US-00[45](?![\w-])"
bash ci/validate.sh
```

## Presupuesto
- **Production budget:** 220
- **Test budget:** 450
