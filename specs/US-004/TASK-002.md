# TASK-002 — El dueño anota y ve sus tareas en la pantalla

- **Historia:** US-004
- **Track:** T2
- **Estado:** Ready
- **Agente asignado:** programmer
- **Nivel de modelo:** claude:sonnet — solo Claude, por decisión del humano (D-05)
- **Datos que ve el rol:** solo código
- **Riesgo:** Medio
- **Depende de:** TASK-001 (contract)
- **Ciclos FAIL acumulados:** 0 / 3

## Objetivo y resultado esperado
Con la sesión iniciada, el dueño escribe en «Nueva tarea», pulsa «Agregar tarea» y la ve en su lista. Un texto que no se pudo agregar no se pierde.

## Alcance
En la web: los dos módulos de API, la regla del texto, el formulario, el panel con la lista, su lugar en `App`, los textos y los estilos.

## Fuera de alcance
- `src/server/`: es TASK-001. Se programa contra el contrato de `specs/US-004/plan.md`.
- `SignInForm.tsx`, `CreateAccountForm.tsx` y `SignOutButton.tsx`: no se tocan.
- Fecha, lista vacía, editar, eliminar, iniciar, completar; barra inferior; atajos; contador de caracteres; guardar el borrador en el navegador (`localStorage`, `sessionStorage`).

## Criterios que pone en verde
Es la última tarea: la CI ejecuta el elemento completo (AC-01 a AC-11).

## Contexto técnico
Contrato y decisiones: `specs/US-004/plan.md` y `specs/US-004/US-004.md`. `DESIGN.md`. Catálogo: un módulo por llamada, textos en `i18n/es.ts`, errores por campo como descripción, `role="alert"` sin controles dentro, sin `disabled` en un envío en curso, conteo por puntos de código.

## Superficie de cambio
Publicada en `specs/US-004/TASK-002.scope`.

## Restricciones y permisos
Sin dependencias nuevas. Supresiones (`eslint-disable`, `nosemgrep`) solo con aprobación humana. Antes de entregar, `aes-security-review`, con su sección en el informe.

## Nota de diseño

### Piezas
| Pieza | Nueva o existente | Responsabilidad (una) |
|---|---|---|
| `src/web/src/api/task.ts`, `Task` e `isTask(value: unknown)` | Nueva | La forma de una tarea en la API: `id` entero y `text` cadena |
| `src/web/src/api/listTasks.ts`, `listTasks()` | Nueva | `GET /api/tasks`: `{ kind: 'ok', tasks }` solo con 200 y todas las tareas válidas; `{ kind: 'unauthorized' }` con 401; `{ kind: 'failed' }` con lo demás |
| `src/web/src/api/addTask.ts`, `addTask(text)` | Nueva | `POST /api/tasks` con `credentials: 'same-origin'`: `{ kind: 'added', task }` solo con 201 y una tarea válida; `unauthorized` con 401; `failed` con lo demás (también 400) |
| `src/web/src/taskRules.ts`, `checkTaskText(text): 'required' \| 'length' \| null` | Nueva | La regla del servidor, sobre `text.trim()`: vacío, o más de 500 puntos de código |
| `src/web/src/NewTaskForm.tsx` | Nueva | El formulario. Props: `draft`, `onDraftChange`, `onAdded(task)`, `onSessionLost` |
| `src/web/src/TaskPanel.tsx` | Nueva | Cargar y mostrar la lista, con el formulario encima. Props: `draft`, `onDraftChange`, `onSessionLost`. Devuelve `<section className="tasks">` |
| `src/web/src/App.tsx` | Existente | Guarda `draft` (estado, `''` al inicio). Con sesión, muestra `TaskPanel` **después** de la `<section className="card">`, dentro de `main`, que en ese caso lleva `className="page page-tasks"` |
| `src/web/src/i18n/es.ts` | Existente | Los textos del contrato, «Tarea agregada» y «Tareas» |
| `src/web/src/styles.css` | Existente | Lo de «Estilos» |

**`App`.** Sesión perdida (`onSessionLost`) → `showSignIn`, y `draft` se conserva. Cerrar sesión (`onSignedOut` de `SignOutButton`) → `setDraft('')` y `showSignIn`. `draft` vive en `App` porque `TaskPanel` se desmonta al mostrar «Iniciar sesión».

**`NewTaskForm`.** `<form className="card form" noValidate>` con un `.field` (etiqueta y `<textarea rows={3}>`, sin `maxLength`), el botón `.action-button` y el aviso después. Una ref `submitting` ignora el segundo envío, y el estado `sending` pone el campo en `readOnly` mientras dura la petición, para que nada de lo escrito entretanto se borre. Al enviar: quitar el error, el aviso y el anuncio; `checkTaskText`; si vale, `addTask(draft)`.

**`TaskPanel`.** Carga en un `useEffect` al montarse y en cada reintento, ignorando la respuesta si se desmontó (el patrón `active` de `App`). Al cargar, **conserva las tareas agregadas entretanto**: las locales cuyo `id` no viene en la respuesta, seguidas de las de la respuesta. Al agregar, pone la tarea primera, salvo que su `id` ya esté.

### Patrón (nivel 2)
- **Ninguno nuevo.** Estado subido a `App` y pasado por props.

### Lo que no se hace
- Sin cliente HTTP genérico, `useFetch`, hook propio, contexto ni estado global. Ya son más de tres llamadas, pero solo una tiene carga y reintento.
- Sin componente `TaskItem` ni `TaskList`: un elemento es un `<li>` con texto; US-005 decide.
- Sin componentes `Field`, `Button` o `Alert`.
- Sin agregar la tarea a la lista antes de que el servidor responda.
- Sin leer `fields` del 400: la regla ya se comprobó en el cliente.
- Sin enviar con Enter ni Ctrl+Enter: Enter en el campo es una línea nueva.
- Sin `dangerouslySetInnerHTML` ni `<br>`: las líneas se ven con CSS.
- Sin segundo `role="status"` ni `<output>`: las suites de otros elementos esperan uno solo.

### Estilos
- `.page-tasks`: `align-content: start`, `gap: 16px` y `place-items: start center`, para que el campo no se mueva al crecer la lista. `.tasks`: columna de `gap: 16px`, ancho 100 %, máximo 640 px. Ningún hijo de rejilla puede ensanchar la página: `grid-template-columns: minmax(0, 1fr)` en `.page-tasks`, `.tasks` y la lista.
- `textarea` comparte los estilos de `.field input` (también `aria-invalid`), con relleno vertical de 12 px y `resize: vertical`.
- Lista sin viñetas, `gap: 12px`; con `role="list"` explícito, porque Safari le quita el papel de lista al quitarle las viñetas. Cada tarea: tarjeta `--surface`, radio 20 px, relleno 16 px 20 px, 16 px y peso 600, `white-space: pre-wrap` y `overflow-wrap: anywhere`.
- El anuncio oculto usa las reglas de `.status-empty` (agregar `.visually-hidden` al mismo selector).
- Solo los tokens que ya existen. `--action` solo en el botón.

### Pruebas que la tarea obliga a cambiar
| Prueba | Por qué cambia / por qué no | En la superficie |
|---|---|---|
| `src/web/src/App.test.tsx` | `stubServer` no conoce `/api/tasks` y rechaza la ruta: agregarle `tasks` (por defecto, 200 sin tareas) y `addTask`, y los casos nuevos. Las aserciones existentes no cambian | Sí |
| `src/web/src/test/responses.ts` | Puede recibir helpers que usen dos archivos | Sí |
| Las demás pruebas de la web y la aceptación de otros elementos | No cambian: `TaskPanel` va después de «Cerrar sesión», así que el orden del foco anterior es el mismo | No |

### Nivel 1 donde no es obvio
La web no llama a `fetch` fuera de `api/`. Envía el texto tal como se escribió; el servidor lo normaliza y la lista muestra lo que el servidor devolvió.

### Comportamiento dinámico de la interfaz
El anillo sigue siempre la regla global `:focus-visible`.

| Transición | A dónde va el foco | Qué se anuncia |
|---|---|---|
| Carga con sesión; iniciar sesión o crear la cuenta | Como hoy (no se mueve; «Sesión iniciada como …») | Lo de hoy; la carga de la lista no se anuncia |
| Agregar, en curso | Se queda donde está | Nada |
| Agregada | Al campo, ya vacío | «Tarea agregada», en un `<p aria-live="polite" className="visually-hidden">` **sin** `role`, montado siempre con el formulario y vaciado al volver a enviar |
| Error del campo | Al campo | El error, como descripción del campo (`aria-describedby` solo si hay error) |
| Fallo al agregar | Se queda en el botón | El `role="alert"`, que se desmonta al volver a enviar |
| 401 al agregar o al cargar | «Usuario» (`showSignIn`) | La etiqueta del campo |
| Fallo al cargar | No se mueve | El `role="alert"` |
| «Reintentar», en curso | Se queda en «Reintentar», que sigue montado; el texto del aviso se desmonta | Nada |
| «Reintentar» falla | Se queda en «Reintentar» | El `alert`, que se vuelve a montar |
| «Reintentar» funciona | Al encabezado «Tareas» (`h2`, `tabIndex={-1}`), solo porque vino de «Reintentar»; con ratón no dibuja anillo (`:focus:not(:focus-visible)`) | El encabezado enfocado |

- Los avisos no reservan espacio. El `h2` «Tareas» está siempre; la lista, solo si hay tareas. «Reintentar» usa `.secondary-button` y va fuera del `alert`.
- Pulsar «Reintentar» dos veces seguidas hace una sola petición.

### Casos que cubren las pruebas técnicas
- **API:** `listTasks` y `addTask`: éxito; 401; 400, 500, 200 o 201 cruzados, cuerpo inesperado, no JSON y red caída → `failed`; método, cabeceras, cuerpo y `credentials`.
- **`taskRules`:** vacío, blancos, 500, 501, emoji, blancos en los extremos que no cuentan.
- **`NewTaskForm`:** éxito (anuncio, foco); Enter no envía; error vacío y de largo, con `aria-invalid`, descripción y foco; fallo con el texto conservado y reintento; 401 llama a `onSessionLost` sin borrar el texto; doble clic → una llamada; `readOnly` en curso.
- **`TaskPanel`:** orden; sin tareas no hay lista; agregar pone primero; fallo al cargar, agregar con el fallo a la vista, reintentar con fallo y con éxito (foco y todas las tareas); una tarea agregada antes de que termine la carga no se pierde ni se duplica; 401.
- **`App`:** con sesión perdida, el texto vuelve al entrar; con «Cerrar sesión», no; sin sesión no hay campo ni lista; un solo `role="status"`.

### ¿Cambia el catálogo de diseño?
Sí, al cierre: el borrador en `App`, el anuncio sin `role`, el estilo de tarjeta de tarea.

## Estados que introduce
| Estado | Lo crea | Lo quita |
|---|---|---|
| Error del campo | Enviar vacío o con más de 500 | Volver a enviar |
| Aviso de fallo al agregar | Un resultado `failed` | Volver a enviar |
| Borrador (`draft`) | Escribir | Agregar con éxito o «Cerrar sesión» |
| Fallo al cargar | Un resultado `failed` de la carga | Una carga que funciona; el texto del aviso, también al pulsar «Reintentar» |

## Comandos exactos de validación
```
npm --prefix src/web test -- --run src/TaskPanel.test.tsx
bash .claude/scripts/aes-lock.sh servers -- npm --prefix tests/acceptance test -- --grep "@US-004(?![\w-])"
bash ci/validate.sh
```
La aceptación necesita el servidor de TASK-001. Si `dev` aún no lo tiene, se entrega con las pruebas técnicas y `ci/validate.sh` en verde, y se dice en el informe.

## Presupuesto
- **Production budget:** 300
- **Test budget:** 480

Estimación de producción: API 70, regla 12, formulario 85, panel 75, `App` y textos 25, estilos 45.

## Plan de commits
1. `feat(US-004): llamadas a la API de tareas y regla del texto` — `api/` y `taskRules.ts`, con sus pruebas
2. `feat(US-004): formulario «Nueva tarea»` — `NewTaskForm`, textos y estilos, con sus pruebas
3. `feat(US-004): lista de tareas en la pantalla` — `TaskPanel`, `App` y estilos, con sus pruebas

## Condición de finalización
Los once criterios en verde (con TASK-001 en `dev`), `bash ci/validate.sh` en verde, el guardián sin alertas y el informe con la sección de revisión de seguridad.
