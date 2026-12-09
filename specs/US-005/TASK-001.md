# TASK-001 — Las tareas se ven con su fecha de creación, y la lista vacía lo dice

- **Historia:** US-005
- **Track:** T2
- **Estado:** Ready
- **Agente asignado:** programmer
- **Nivel de modelo:** claude:sonnet — solo Claude, por decisión del humano (D-04)
- **Datos que ve el rol:** solo código
- **Riesgo:** Bajo
- **Depende de:** none
- **Ciclos FAIL acumulados:** 0 / 3

## Objetivo y resultado esperado
Cada tarea de la lista muestra «Creada el 8 dic 2026, 19:44», y sin tareas se lee «No hay tareas pendientes.».

## Alcance
El servidor entrega `createdAt`; la web lo exige, le da formato y lo muestra; y el texto de lista vacía.

## Fuera de alcance
- Migraciones: `task.created_at` ya existe.
- `NewTaskForm.tsx`, `App.tsx`, `listTasks.ts` y `addTask.ts`: no cambian.
- Fechas de inicio y de fin, «hoy» o «ayer», un texto de carga, ordenar o contar, el círculo y las etiquetas de la tarjeta de `DESIGN.md`.

## Criterios que pone en verde
Es la única tarea: la CI ejecuta el elemento completo (AC-01 a AC-06).

## Contexto técnico
Contrato y decisiones: `specs/US-005/plan.md` y `specs/US-005/US-005.md`. `DESIGN.md` (línea de datos de la tarjeta). Catálogo: textos por pantalla en `i18n/es/`, carga que conserva lo agregado, región viva única.

## Superficie de cambio
Publicada en `specs/US-005/TASK-001.scope`.

## Restricciones y permisos
Sin dependencias nuevas, ni en Rust ni en la web.

## Nota de diseño

### Piezas
| Pieza | Nueva o existente | Responsabilidad (una) |
|---|---|---|
| `domain/task.rs`, `Task` | Existente | Suma `created_at: String`: el instante en ISO 8601 UTC, tal como lo guarda SQLite |
| `store/task.rs`, `create` y `list` | Existente | Leen también `created_at`. El orden sigue siendo `id DESC` |
| `http/tasks.rs`, `TaskBody` | Existente | Suma la fecha como `createdAt` (`#[serde(rename_all = "camelCase")]`) |
| `web/src/api/task.ts`, `Task` e `isTask` | Existente | Suma `createdAt: string`; `isTask` exige una cadena cuya `Date.parse` no sea `NaN` |
| `web/src/i18n/es/dateTime.ts`, `formatDateTime(date: Date, timeZone?: string): string` | Nueva | Fecha y hora en español: «8 dic 2026, 19:44». Sin `timeZone`, la del equipo |
| `web/src/i18n/es/tasks.ts` | Existente | `taskCreated(createdAt: string)` → `Creada el ${formatDateTime(new Date(createdAt))}`, y `noTasks` |
| `web/src/TaskPanel.tsx` | Existente | La línea de fecha en cada tarea y el texto de lista vacía |
| `styles/tasks.css`, `styles/text.css` | Existente | Lo de «Estilos» |

**`formatDateTime`.** `Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone })`. No se usan `dateStyle`/`timeStyle`: en español dan la hora sin cero («9:05»). El idioma es fijo (`'es'`), no el del navegador.

**`TaskPanel`.** Cada `<li className="task-item">` contiene `<p className="task-text">{task.text}</p>` y `<time className="task-meta" dateTime={task.createdAt}>{texts.taskCreated(task.createdAt)}</time>`. Con `loadState === 'loaded'` y sin tareas, `<p className="empty-text">{texts.noTasks}</p>` donde iría la lista.

### Patrón (nivel 2)
- **Ninguno.** Un dato más por las piezas que ya existen.

### Lo que no se hace
- Sin `chrono`, `time`, `date-fns` ni biblioteca de i18n (D-05). El servidor no interpreta la fecha: la pasa tal cual.
- Sin tipo propio para la fecha, ni `Date` en `Task`: la cadena va también en `dateTime`.
- Sin componentes `TaskItem`, `TaskList` ni `EmptyState`: un solo uso. US-006 decide, cuando la tarjeta tenga acciones.
- Sin calcular la hora en la web: la fecha de una tarea recién agregada es la que devuelve el servidor.
- Sin ordenar por fecha, ni actualizar las fechas con un temporizador.
- Sin `role="status"` ni `aria-live` en la lista vacía.

### Estilos
- `.task-item` pasa a rejilla de una columna `minmax(0, 1fr)` con `gap: 4px`; conserva fondo, radio y relleno.
- `.task-text`: `margin: 0` y lo que hoy es del texto en `.task-item` (16 px, 600, `line-height`, `pre-wrap`, `overflow-wrap: anywhere`).
- `.task-meta`: 13 px (`0.8125rem`), 400, `--ink-muted`, `line-height: 1.5`, `font-variant-numeric: tabular-nums`. `pre-wrap` no la alcanza.
- `.empty-text`, en `styles/tasks.css`: `margin: 0`, 16 px, `--ink-muted`, `line-height: 1.5`. `text.css` solo si hace falta compartir una regla.

### Pruebas que la tarea obliga a cambiar
| Prueba | Por qué cambia / por qué no | En la superficie |
|---|---|---|
| `src/server/tests/tasks.rs` | `creating_returns_201_…` y `listing_returns_the_most_recent_first_…` comparan el cuerpo completo: comparar `id` y `text`, y la fecha por su forma. Los demás no cambian | Sí |
| `src/web/src/api/listTasks.test.ts`, `addTask.test.ts` | Una tarea sin `createdAt` deja de ser válida: agregarlo a los datos, y los casos sin fecha o con una inválida → `failed` | Sí |
| `src/web/src/test/responses.ts` | `createdTask(id, text)` debe devolver `createdAt`. Puede exportar un constructor de tareas de prueba con fecha por defecto | Sí |
| `src/web/src/TaskPanel.test.tsx` | Los datos necesitan `createdAt`, e `items()` compara el `textContent` de todo el `li`: pasa a comparar el de `.task-text`. «sin tareas no hay lista» sigue valiendo | Sí |
| `src/web/src/NewTaskForm.test.tsx`, `App.test.tsx` | Solo los datos: agregar `createdAt` | Sí |
| `tests/acceptance/tests/us-004.spec.ts` | QA ya la dejó neutral en el PR de la historia | No (protegida) |

### Nivel 1 donde no es obvio
SQLite fija la fecha (`DEFAULT` de la columna) y `RETURNING` la devuelve: nunca hay dos relojes. Solo `formatDateTime` conoce `Intl` y la zona horaria; `TaskPanel` recibe el texto ya hecho.

### Bordes de la API
Sin rutas nuevas. Un `createdAt` en el cuerpo del `POST` se ignora, como cualquier campo desconocido (hoy ya es así): una prueba lo fija.

### Comportamiento dinámico de la interfaz
Nada mueve el foco ni se anuncia distinto de US-004.

| Estado | Lista | «No hay tareas pendientes.» |
|---|---|---|
| Cargando (`loading`) | Solo lo agregado entretanto | No |
| Cargó (`loaded`), sin tareas | No | Sí |
| Cargó, con tareas | Sí | No |
| Falló o reintentando (`failed`, `retrying`) | Solo lo agregado | No |
| Cargó sin tareas y se agrega la primera | Sí | Desaparece en el mismo render; se anuncia «Tarea agregada», como hoy |
| Cargó sin tareas y falla agregar | No | Sigue, junto al aviso de US-004 (D-06) |
| «Reintentar» carga una lista vacía | No | Sí; el foco va al encabezado «Tareas», como hoy |

### Casos que cubren las pruebas técnicas
- **Servidor:** el 201 y la lista traen `createdAt`, igual al guardado en la base y con forma `9999-99-99T99:99:99.999Z`; el de la lista es el mismo que devolvió el 201; una fecha antigua puesta en la base se entrega tal cual; un `createdAt` enviado por el cliente se ignora.
- **`isTask`** (propiedad): con `id` y `text` válidos, vale si y solo si `createdAt` es una cadena que se lee como fecha. Muestras: ISO con `Z`; ausente, `null`, número, `''`, `'ayer'`, `'2026-13-40T00:00:00.000Z'`.
- **`formatDateTime`:** siempre con `timeZone` explícita, sin depender del equipo. Los doce meses; día de una cifra; 00:04, 09:05 y 23:59; los segundos se cortan (`…:59.999`); el mismo instante en `UTC`, `America/Costa_Rica` y `Asia/Tokyo` cuando cambia el día y el año. Propiedad: para muchos instantes, el resultado sigue `/^\d{1,2} [a-z]{3,4} \d{4}, ([01]\d|2[0-3]):[0-5]\d$/`.
- **`TaskPanel`:** cada tarea con su `<time>` (`datetime` y texto); la agregada, con la fecha del 201; cada fila de la tabla de estados.

### ¿Cambia el catálogo de diseño?
Sí, al cierre: `formatDateTime` como único lugar del formato de fechas, la línea de datos de la tarjeta, la lista vacía y «sin biblioteca de i18n».

## Comandos exactos de validación
```
cargo test --manifest-path src/server/Cargo.toml --test tasks
npm --prefix src/web test -- --run src/TaskPanel.test.tsx
bash .claude/scripts/aes-lock.sh servers -- npm --prefix tests/acceptance test -- --grep "@US-005(?![\w-])"
bash .claude/scripts/aes-lock.sh servers -- npm --prefix tests/acceptance test -- --grep "@US-004(?![\w-])"
bash ci/validate.sh
```

## Presupuesto
- **Production budget:** 90
- **Test budget:** 260

Estimación de producción: servidor 20, `task.ts` 8, `dateTime.ts` y textos 20, `TaskPanel` 12, estilos 30.

## Plan de commits
1. `feat(US-005): el servidor entrega la fecha de creación` — `domain`, `store` y `http`, con sus pruebas
2. `feat(US-005): formato de fecha y hora en español` — `dateTime.ts` y sus pruebas
3. `feat(US-005): fecha de creación en cada tarea` — `api/task.ts`, textos, `TaskPanel` y estilos, con sus pruebas y los datos de prueba que cambian
4. `feat(US-005): mensaje de lista vacía` — `TaskPanel`, textos y estilos, con sus pruebas

## Condición de finalización
Los seis criterios y la regresión de US-004 en verde, `bash ci/validate.sh` en verde y el guardián sin alertas.
