# Plan de pruebas de aceptación — US-009

[Para los agentes (03 §1.2). Se elimina en el cierre.]

- **Historia:** [US-009](US-009.md) · **Contrato:** [plan.md](plan.md)
- **Suite:** `tests/acceptance/tests/us-009.spec.ts` (31 pruebas, etiquetas `@US-009` y `@US-009-AC-NN`).
- **Apoyo nuevo:** `support/complete.ts` (selectores y ruta de «Completar»), `support/task-action.ts` (interceptor con reintentos compartido con US-008), `support/seed.ts` (`seed`, `seedWithClock`, `expectInsideViewport` y `VIEWPORTS`, movidos de `us-008.spec.ts`); además `setTaskCompletedAt` y `taskCompletedAt` en `support/database.ts`, `completedLabel` en `support/dates.ts` y `completedAt` en el tipo `Task`.
- **Vocabulario** (`docs/feature-map.md`): «Anotar una tarea y verla en la lista», «Iniciar una tarea», «Editar el texto de una tarea» (la fila nueva «Completar una tarea y ver cuánto duró» la agrega el cierre).

## Pruebas por criterio

| Criterio | Pruebas |
|---|---|
| AC-01 | Pantalla: completar una tarea iniciada (tachada, «Completada el …», «Duró …», sin «Completar», debajo de las fechas, al recargar y desde otro navegador). API: `completedAt` null y luego 200 con la tarea completa, hora del servidor (ignora el cuerpo), `startedAt` intacto, lista en el mismo orden. API: 404 (ids inexistentes o que no son enteros positivos) y 405. |
| AC-02 | Pantalla: completar una tarea sin iniciar (sin «Iniciada el …», sin «Duró …», sin «Iniciar» ni «Completar»). API: `startedAt` null, e iniciar una completada responde 200 sin cambiar nada. Pantalla: una completada se sigue editando (D-08) y conserva su hora de fin. |
| AC-03 | Seis zonas (UTC, Costa Rica, Tokio, Kiritimati, Kolkata, Nueva York) con fines cerca de la medianoche (día y año distintos) y duraciones «1 d 2 h 3 min 4 s» y «1 h 5 s», iguales en todas. Una tabla de 14 duraciones (unidades en 0, segundos cortados hacia abajo, «0 s»). |
| AC-04 | Completar dos tareas, una tras otra: la última arriba, pendientes en su orden, sección ausente sin completadas, debajo de las pendientes, «No hay tareas pendientes.» con todas completadas. Orden por hora de fin (no de creación) y empate por id mayor. |
| AC-05 | «Completando…» (nombre accesible, `aria-disabled`), segundo clic sin efecto, reintento a 1 s exactos, sin aviso; con corte de red y con 503. |
| AC-06 | Tres fallos (red, 503, mezcla): aviso a 1 s y 2 s, tarea pendiente, «Completar» disponible y con el foco, sin cuarto intento, aviso fuera al pulsar y tarea completada. Un 404 y un 200 que no es una tarea: aviso sin reintentar. |
| AC-07 | Respuesta perdida: la hora del primer intento, igual al recargar. Fin guardado de antes del reintento (con inicio fijado: «Duró 1 h 15 min 30 s»). API: completar otra vez conserva la hora. |
| AC-08 | Sesión vencida: vuelve a entrar, un solo intento, sin esperas; la tarea sigue pendiente. API: 401 sin cookie, con cookie desconocida y con sesión cerrada. |
| AC-09 | Escritorio y 360 px: lista con pendientes, completadas, palabra de 500 letras y aviso de fallo, sin desplazamiento horizontal ni incumplimientos de axe (WCAG 2.2 AA). Solo con el teclado (Enter y Espacio): el foco queda en «Completada el …» de la tarea completada. |

## Pruebas de caracterización

Ninguna. Todo lo de esta historia es nuevo y falla hoy. «Las tareas anotadas antes de esta historia aparecen pendientes» no se puede comprobar con aceptación (cada prueba parte de una base nueva): lo cubren la migración (`completed_at NULL`) y las pruebas del servidor de TASK-001; la lista de AC-01 ve las tareas con `completedAt: null`.

## Casos negativos y de borde

- Ids que no son enteros positivos, inexistentes y métodos no permitidos (AC-01); sin sesión (AC-08).
- Completar dos veces (AC-07); iniciar una completada (AC-02); editar una completada (AC-02).
- Duraciones de 0 ms, 999 ms, 59 999 ms, exactas (1 d, 1 h, 1 min) y con el fin guardado antes del inicio (AC-03).
- Empate de hora de fin (AC-04); respuesta 404 o 200 sin tarea, sin reintentos (AC-06).

## Pruebas de otras historias

Con `completedAt` y el botón «Completar» cambia la forma exacta de una tarea que dos suites comparaban. Quedaron **neutrales en este PR** (verdes hoy y después, sin comprobar nada nuevo):

- `us-006.spec.ts`, AC-01 (respuesta del PATCH) y AC-01 (forma completa de la tarea): se comparan solo `id`, `text`, `createdAt` y `startedAt` (y, en el segundo, «trae al menos» las cuatro claves) en vez de la forma exacta.
- `us-008.spec.ts`, AC-01 (respuesta de `/start`): se comparan solo los cuatro campos de US-008.
- `us-008.spec.ts`: `seed`, `seedWithClock`, `expectInsideViewport` y `VIEWPORTS` se movieron a `support/seed.ts` (sin cambio de comportamiento) para no copiarlos en `us-009.spec.ts`. El interceptor de `routeStart` ahora es `routeTaskAction` (`support/task-action.ts`), que comparte con `routeComplete`; `routeStart` conserva su firma.
- Las suites de US-004, US-005, US-006 y US-008 corridas con estos cambios (`--grep "@US-00[4-8](?![\w-])"`): 101 pruebas, todas verdes.

## Confirmed RED

Contra el código actual (`AES_RED=1 AES_EXPECT_TIMEOUT=3000 … --grep "@US-009(?![\w-])"`, y después `node ci/red-check.mjs "$TEMP/red.json" US-009 0 specs/US-009/US-009.md`), salida textual:

```
Item: @US-009 | tests found: 31 | run: 31
  - [failed] AC-01 al pulsar «Completar» en una tarea iniciada pasa a «Completadas» tachada, con «Completada el …» (la hora en que se guardó) y «Duró …», ya no tiene «Completar», y se ve igual al recargar y desde otro navegador  →  Error: expect(locator).toHaveText(expected) failed
  - [failed] AC-01 la API entrega cada tarea con completedAt null hasta completarla; POST /api/tasks/{id}/complete responde 200 con la tarea completa y la hora que fija el servidor (ignora el cuerpo), sin tocar startedAt, y la lista la entrega igual y en el mismo orden  →  Error: expect(received).toBeNull()
  - [failed] AC-01 completar una tarea que no existe, o con un id que no es un entero positivo, responde 404 not_found sin cambiar nada; otro método responde 405  →  Error: GET /complete
  - [failed] AC-02 al pulsar «Completar» en una tarea sin iniciar pasa a «Completadas» tachada, con «Completada el …», sin «Iniciada el …» ni «Duró …» y sin «Iniciar» ni «Completar»; se ve igual al recargar  →  Error: expect(locator).toHaveText(expected) failed
  - [failed] AC-02 completar una tarea sin iniciar por la API la deja con startedAt null, e iniciar una tarea completada responde 200 con la tarea como está  →  Error: expect(received).toBeNull()
  - [failed] AC-02 una tarea completada se puede seguir editando: «Editar» sigue, el texto nuevo se guarda y la tarea sigue en «Completadas» con la misma hora de fin  →  Error: expect(locator).toHaveCount(expected) failed
  - [failed] AC-03 una tarea completada cerca de la medianoche se ve con la fecha y la hora de fin locales de un equipo en UTC (UTC+0) y con la misma duración que en cualquier otra zona  →  Error: no such column: completed_at
  - [failed] AC-03 una tarea completada cerca de la medianoche se ve con la fecha y la hora de fin locales de un equipo en America/Costa_Rica (UTC−6, el día anterior) y con la misma duración que en cualquier otra zona  →  Error: no such column: completed_at
  - [failed] AC-03 una tarea completada cerca de la medianoche se ve con la fecha y la hora de fin locales de un equipo en Asia/Tokyo (UTC+9, el día y el año siguientes) y con la misma duración que en cualquier otra zona  →  Error: no such column: completed_at
  - [failed] AC-03 una tarea completada cerca de la medianoche se ve con la fecha y la hora de fin locales de un equipo en Pacific/Kiritimati (UTC+14) y con la misma duración que en cualquier otra zona  →  Error: no such column: completed_at
  - [failed] AC-03 una tarea completada cerca de la medianoche se ve con la fecha y la hora de fin locales de un equipo en Asia/Kolkata (UTC+5:30, media hora) y con la misma duración que en cualquier otra zona  →  Error: no such column: completed_at
  - [failed] AC-03 una tarea completada cerca de la medianoche se ve con la fecha y la hora de fin locales de un equipo en America/New_York (con horario de verano (UTC−5 y UTC−4)) y con la misma duración que en cualquier otra zona  →  Error: no such column: completed_at
  - [failed] AC-03 la duración se lee en días, horas, minutos y segundos, sin las unidades que valen 0, con los segundos cortados hacia abajo y «Duró 0 s» si duró menos de un segundo  →  Error: no such column: completed_at
  - [failed] AC-04 al completar dos tareas, una después de otra, la última completada queda arriba en «Completadas», las pendientes conservan su orden y, con todas completadas, se lee «No hay tareas pendientes.»  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-04 «Completadas» se ordena por la hora de fin, no por la de creación, y con la misma hora de fin queda arriba la tarea con el id mayor; las pendientes siguen con la más reciente arriba  →  Error: no such column: completed_at
  - [failed] AC-05 si el primer intento falla (no hay conexión) y el siguiente funciona, se ve «Completando…» sin aceptar un segundo clic, y después la tarea completada, sin ningún aviso  →  Error: expect(locator).toHaveText(expected) failed
  - [failed] AC-05 si el primer intento falla (el servidor responde 503) y el siguiente funciona, se ve «Completando…» sin aceptar un segundo clic, y después la tarea completada, sin ningún aviso  →  Error: expect(locator).toHaveText(expected) failed
  - [failed] AC-06 si los tres intentos de completar fallan (sin conexión en los tres), a 1 s y a 2 s, se lee «No se pudo completar la tarea. Intentar de nuevo.» con la tarea pendiente y «Completar» disponible; al pulsarlo otra vez el aviso desaparece y la tarea queda completada  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-06 si los tres intentos de completar fallan (503 en los tres), a 1 s y a 2 s, se lee «No se pudo completar la tarea. Intentar de nuevo.» con la tarea pendiente y «Completar» disponible; al pulsarlo otra vez el aviso desaparece y la tarea queda completada  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-06 si los tres intentos de completar fallan (503, sin conexión y 503), a 1 s y a 2 s, se lee «No se pudo completar la tarea. Intentar de nuevo.» con la tarea pendiente y «Completar» disponible; al pulsarlo otra vez el aviso desaparece y la tarea queda completada  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-06 una respuesta 404 muestra el aviso sin reintentar (D-06), con la tarea pendiente y «Completar» disponible  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-06 un 200 cuyo cuerpo no es una tarea muestra el aviso sin reintentar (D-06), con la tarea pendiente y «Completar» disponible  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-07 si el servidor guardó el fin pero la respuesta no llegó, la tarea muestra la hora del primer intento, la misma que se ve al recargar  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-07 con el fin ya guardado desde antes del reintento, la tarea muestra esa hora guardada (y la duración hasta ella) y no la del momento del reintento  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-07 completar una tarea ya completada responde 200 con su hora de siempre y no la cambia  →  Error: expect(received).toBe(expected) // Object.is equality
  - [failed] AC-08 si la sesión venció, al pulsar «Completar» se vuelve a la pantalla de entrar, sin reintentos, y al entrar de nuevo la tarea sigue pendiente  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-08 completar una tarea sin sesión, con una cookie desconocida o con una sesión cerrada responde 401 unauthorized y no la completa  →  Error: POST /complete sin cookie
  - [failed] AC-09 en escritorio la lista con tareas pendientes y completadas, también con una palabra de 500 letras y con el aviso de fallo, se ve completa sin desplazamiento horizontal y sin incumplimientos WCAG 2.2 AA  →  Error: no such column: completed_at
  - [failed] AC-09 en escritorio se completa una tarea solo con el teclado (Enter y Espacio) y el foco queda en la tarea completada  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-09 en un celular de 360 px la lista con tareas pendientes y completadas, también con una palabra de 500 letras y con el aviso de fallo, se ve completa sin desplazamiento horizontal y sin incumplimientos WCAG 2.2 AA  →  Error: no such column: completed_at
  - [failed] AC-09 en un celular de 360 px se completa una tarea solo con el teclado (Enter y Espacio) y el foco queda en la tarea completada  →  Error: expect(locator).toBeVisible() failed

| Criterion | Test | Result against the base | First line of the failure |
|---|---|---|---|
| AC-01 | AC-01 al pulsar «Completar» en una tarea iniciada pasa a «Completadas» tachada, con «Completada el …» (la hora en que se guardó) y «Duró …», ya no tiene «Completar», y se ve igual al recargar y desde otro navegador | failed | Error: expect(locator).toHaveText(expected) failed |
| AC-01 | AC-01 la API entrega cada tarea con completedAt null hasta completarla; POST /api/tasks/{id}/complete responde 200 con la tarea completa y la hora que fija el servidor (ignora el cuerpo), sin tocar startedAt, y la lista la entrega igual y en el mismo orden | failed | Error: expect(received).toBeNull() |
| AC-01 | AC-01 completar una tarea que no existe, o con un id que no es un entero positivo, responde 404 not_found sin cambiar nada; otro método responde 405 | failed | Error: GET /complete |
| AC-02 | AC-02 al pulsar «Completar» en una tarea sin iniciar pasa a «Completadas» tachada, con «Completada el …», sin «Iniciada el …» ni «Duró …» y sin «Iniciar» ni «Completar»; se ve igual al recargar | failed | Error: expect(locator).toHaveText(expected) failed |
| AC-02 | AC-02 completar una tarea sin iniciar por la API la deja con startedAt null, e iniciar una tarea completada responde 200 con la tarea como está | failed | Error: expect(received).toBeNull() |
| AC-02 | AC-02 una tarea completada se puede seguir editando: «Editar» sigue, el texto nuevo se guarda y la tarea sigue en «Completadas» con la misma hora de fin | failed | Error: expect(locator).toHaveCount(expected) failed |
| AC-03 | AC-03 una tarea completada cerca de la medianoche se ve con la fecha y la hora de fin locales de un equipo en UTC (UTC+0) y con la misma duración que en cualquier otra zona | failed | Error: no such column: completed_at |
| AC-03 | AC-03 una tarea completada cerca de la medianoche se ve con la fecha y la hora de fin locales de un equipo en America/Costa_Rica (UTC−6, el día anterior) y con la misma duración que en cualquier otra zona | failed | Error: no such column: completed_at |
| AC-03 | AC-03 una tarea completada cerca de la medianoche se ve con la fecha y la hora de fin locales de un equipo en Asia/Tokyo (UTC+9, el día y el año siguientes) y con la misma duración que en cualquier otra zona | failed | Error: no such column: completed_at |
| AC-03 | AC-03 una tarea completada cerca de la medianoche se ve con la fecha y la hora de fin locales de un equipo en Pacific/Kiritimati (UTC+14) y con la misma duración que en cualquier otra zona | failed | Error: no such column: completed_at |
| AC-03 | AC-03 una tarea completada cerca de la medianoche se ve con la fecha y la hora de fin locales de un equipo en Asia/Kolkata (UTC+5:30, media hora) y con la misma duración que en cualquier otra zona | failed | Error: no such column: completed_at |
| AC-03 | AC-03 una tarea completada cerca de la medianoche se ve con la fecha y la hora de fin locales de un equipo en America/New_York (con horario de verano (UTC−5 y UTC−4)) y con la misma duración que en cualquier otra zona | failed | Error: no such column: completed_at |
| AC-03 | AC-03 la duración se lee en días, horas, minutos y segundos, sin las unidades que valen 0, con los segundos cortados hacia abajo y «Duró 0 s» si duró menos de un segundo | failed | Error: no such column: completed_at |
| AC-04 | AC-04 al completar dos tareas, una después de otra, la última completada queda arriba en «Completadas», las pendientes conservan su orden y, con todas completadas, se lee «No hay tareas pendientes.» | failed | Error: expect(locator).toBeVisible() failed |
| AC-04 | AC-04 «Completadas» se ordena por la hora de fin, no por la de creación, y con la misma hora de fin queda arriba la tarea con el id mayor; las pendientes siguen con la más reciente arriba | failed | Error: no such column: completed_at |
| AC-05 | AC-05 si el primer intento falla (no hay conexión) y el siguiente funciona, se ve «Completando…» sin aceptar un segundo clic, y después la tarea completada, sin ningún aviso | failed | Error: expect(locator).toHaveText(expected) failed |
| AC-05 | AC-05 si el primer intento falla (el servidor responde 503) y el siguiente funciona, se ve «Completando…» sin aceptar un segundo clic, y después la tarea completada, sin ningún aviso | failed | Error: expect(locator).toHaveText(expected) failed |
| AC-06 | AC-06 si los tres intentos de completar fallan (sin conexión en los tres), a 1 s y a 2 s, se lee «No se pudo completar la tarea. Intentar de nuevo.» con la tarea pendiente y «Completar» disponible; al pulsarlo otra vez el aviso desaparece y la tarea queda completada | failed | Error: expect(locator).toBeVisible() failed |
| AC-06 | AC-06 si los tres intentos de completar fallan (503 en los tres), a 1 s y a 2 s, se lee «No se pudo completar la tarea. Intentar de nuevo.» con la tarea pendiente y «Completar» disponible; al pulsarlo otra vez el aviso desaparece y la tarea queda completada | failed | Error: expect(locator).toBeVisible() failed |
| AC-06 | AC-06 si los tres intentos de completar fallan (503, sin conexión y 503), a 1 s y a 2 s, se lee «No se pudo completar la tarea. Intentar de nuevo.» con la tarea pendiente y «Completar» disponible; al pulsarlo otra vez el aviso desaparece y la tarea queda completada | failed | Error: expect(locator).toBeVisible() failed |
| AC-06 | AC-06 una respuesta 404 muestra el aviso sin reintentar (D-06), con la tarea pendiente y «Completar» disponible | failed | Error: expect(locator).toBeVisible() failed |
| AC-06 | AC-06 un 200 cuyo cuerpo no es una tarea muestra el aviso sin reintentar (D-06), con la tarea pendiente y «Completar» disponible | failed | Error: expect(locator).toBeVisible() failed |
| AC-07 | AC-07 si el servidor guardó el fin pero la respuesta no llegó, la tarea muestra la hora del primer intento, la misma que se ve al recargar | failed | Error: expect(locator).toBeVisible() failed |
| AC-07 | AC-07 con el fin ya guardado desde antes del reintento, la tarea muestra esa hora guardada (y la duración hasta ella) y no la del momento del reintento | failed | Error: expect(locator).toBeVisible() failed |
| AC-07 | AC-07 completar una tarea ya completada responde 200 con su hora de siempre y no la cambia | failed | Error: expect(received).toBe(expected) // Object.is equality |
| AC-08 | AC-08 si la sesión venció, al pulsar «Completar» se vuelve a la pantalla de entrar, sin reintentos, y al entrar de nuevo la tarea sigue pendiente | failed | Error: expect(locator).toBeVisible() failed |
| AC-08 | AC-08 completar una tarea sin sesión, con una cookie desconocida o con una sesión cerrada responde 401 unauthorized y no la completa | failed | Error: POST /complete sin cookie |
| AC-09 | AC-09 en escritorio la lista con tareas pendientes y completadas, también con una palabra de 500 letras y con el aviso de fallo, se ve completa sin desplazamiento horizontal y sin incumplimientos WCAG 2.2 AA | failed | Error: no such column: completed_at |
| AC-09 | AC-09 en escritorio se completa una tarea solo con el teclado (Enter y Espacio) y el foco queda en la tarea completada | failed | Error: expect(locator).toBeVisible() failed |
| AC-09 | AC-09 en un celular de 360 px la lista con tareas pendientes y completadas, también con una palabra de 500 letras y con el aviso de fallo, se ve completa sin desplazamiento horizontal y sin incumplimientos WCAG 2.2 AA | failed | Error: no such column: completed_at |
| AC-09 | AC-09 en un celular de 360 px se completa una tarea solo con el teclado (Enter y Espacio) y el foco queda en la tarea completada | failed | Error: expect(locator).toBeVisible() failed |

Traceability OK: 31 tests, all with a criterion from specs/US-009/US-009.md.
RED confirmed: the 31 tests of @US-009 ran and failed. Check above that each one fails for the expected reason.
```

Motivos esperados: la ruta `POST /api/tasks/{id}/complete` y el campo `completedAt` no existen (404/405, `undefined`), no hay botón «Completar» ni sección «Completadas» (elemento ausente), y las pruebas que fijan horas en la base fallan con `no such column: completed_at` (la migración `task.completed_at` aún no existe). Ninguna falla por un error de la propia prueba: las de la base fallan en su primer paso con ese mensaje, y las de pantalla en el primer ancla positivo que depende de la historia.

## Supuestos que necesitan una decisión

| # | Supuesto | Tipo | Propuesta |
|---|---|---|---|
| S-01 | Las pruebas que fijan horas con `UPDATE task SET completed_at` (AC-03, AC-04 orden, AC-09 y parte de AC-07) fallan hoy en ese paso, no en la pantalla; después de TASK-001 pasan a comprobar la pantalla. | interno | Aceptar: el contrato pide fijar las horas en la base (`plan.md`, restricciones para las pruebas). |
| S-02 | Selectores tomados del contrato: texto con `.task-text` / `.task-text--done`, encabezado «Completadas» y lista con nombre accesible «Completadas», «Duró …» como texto que empieza por «Duró » dentro del elemento, aviso con `role="alert"` dentro del `listitem`. | interno | Aceptar. |
| S-03 | «Tachado» se comprueba con la clase `task-text--done` y `text-decoration-line: line-through` calculado en ese mismo elemento. Si el estilo estuviera en un ancestro, la prueba fallaría. | interno | Aceptar: el contrato dice que el elemento con esa clase es el tachado. |
| S-04 | Una tarea con `completed_at` anterior a `started_at` (duración negativa) se lee «Duró 0 s» (el contrato lo dice en «Duración»; la historia no lo menciona). Está en la tabla de 14 duraciones de AC-03. | interno (borde del contrato) | Aceptar; si se prefiere no fijarlo, se quita esa fila. |
| S-05 | Un 200 cuyo cuerpo no es una tarea con `completedAt` no nulo muestra el aviso sin reintentar (contrato, «Reintentos»). Se prueba bajo AC-06 con una respuesta simulada `{"ok":true}`. | interno | Aceptar. |
| S-06 | Con la misma hora de fin queda arriba la tarea de `id` mayor (contrato, D-05). Se prueba bajo AC-04 con dos tareas con la misma hora en la base. | interno | Aceptar. |
| S-07 | Iniciar una tarea completada responde 200 con la tarea como está (contrato de la API); no es un criterio propio y se prueba bajo AC-02 («sin Iniciar»). Editar una completada (D-08) se prueba bajo AC-02 (el plan asigna D-08 a AC-01 y AC-02). | interno | Aceptar. |
| S-08 | El foco tras completar se comprueba solo con el teclado (AC-09), en el `<time>` «Completada el …» de la tarea ya en «Completadas»; con el ratón no se comprueba. Tras fallar, el foco sigue en «Completar» (AC-06). | visible (accesibilidad) | Aceptar: es lo que dice la historia («el foco no se pierde cuando la tarea cambia de sección»). |
| S-09 | La duración de la tarea completada por la pantalla (AC-01) se compara con los segundos de `completedAt − startedAt` de la respuesta, cortados hacia abajo, y exige que sean menos de 60 (la prueba inicia y completa en segundos); el formato largo lo cubren las pruebas con horas fijas de AC-03. | interno | Aceptar. |
| S-10 | En AC-09 con el teclado, la segunda tarea se completa tras recargar la pantalla: «Completadas» queda debajo de las pendientes y `Tab` solo va hacia adelante. | interno | Aceptar. |
| S-11 | Con todas las tareas completadas no se afirma si la lista de pendientes («Tareas») se dibuja vacía o no: solo el mensaje «No hay tareas pendientes.» y que no hay `listitem` pendientes. | interno | Aceptar. |
