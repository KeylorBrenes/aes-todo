# Plan de pruebas de aceptación — US-005

[Para los agentes (03 §1.2). Se elimina en el cierre.]

- **Historia:** [US-005](US-005.md) · **Contrato:** [plan.md](plan.md)
- **Pruebas:** `tests/acceptance/tests/us-005.spec.ts` (24 pruebas, etiqueta `@US-005` y la del criterio)
- **Apoyos nuevos:** `tests/acceptance/support/dates.ts` (formato esperado de la fecha, `ISO_UTC_MS`), `setTaskCreatedAt` en `support/database.ts`, y en `support/tasks.ts` `emptyMessage`, `createdTime`, `holdTasksLoad`, `taskTextOf`, `expectTaskTexts`, `expectItemText` y `visibleLines(item, withDate)`.

## Cómo se prueba
- Cada prueba arranca su servidor con una base propia, crea su cuenta y encuentra sus tareas por un texto único. Nunca se comparan totales.
- Fechas fijas (AC-01, AC-03, AC-05, AC-06): las tareas se crean por la API y se mueve `task.created_at` en la base de la prueba (`setTaskCreatedAt`), sin simular la respuesta. La zona es el `timezoneId` del contexto (Costa Rica por defecto en el archivo; cada prueba de AC-03 abre su propio contexto).
- AC-02: la fecha esperada se calcula del `createdAt` de la respuesta 201 (`createdLabel`), no del reloj de la prueba.
- AC-05: «cargando» se prueba reteniendo `GET /api/tasks` (`holdTasksLoad`), con el ancla positiva de que la petición ya salió y la sesión está a la vista; «fallo» con `interceptTasks` (500 y conexión cortada). Cada ausencia del mensaje va después de un ancla y se completa con el paso siguiente (cargan o «Reintentar»), donde el mensaje o las tareas sí aparecen.
- Sin esperas de tiempo real, sin puertos fijos, sin pruebas en serie.

## Criterio → pruebas
| Criterio | Pruebas |
|---|---|
| AC-01 | Los tres ejemplos de la historia (3 ene 2025 09:05, 31 may 2026 00:04 con 59,999 s cortados, 8 dic 2026 19:44), `datetime`, su propia línea después del texto, orden con la más reciente arriba, sin mensaje de lista vacía · los doce meses (con «sept»), día sin cero, 00:00, 12:00 y 23:59 · la API entrega `{id, text, createdAt}` con la fecha guardada y formato ISO UTC con ms |
| AC-02 | Aparece de inmediato con la fecha del 201, igual al recargar y desde otro navegador, y la de la anterior no cambia · la fecha de la primera no cambia al agregar una segunda · el 201 y la lista traen `createdAt`; el servidor ignora el del cuerpo |
| AC-03 | Una prueba por zona (UTC, Costa Rica, Tokio, Kiritimati, Calcuta con media hora, Nueva York con horario de verano), con cuatro tareas cerca de la medianoche y del fin de año; las horas esperadas están calculadas a mano |
| AC-04 | Sin tareas: mensaje exacto después del encabezado «Tareas», fuera de toda región viva, sin lista; recargar; al agregar la primera desaparece y aparece la tarea con fecha; con una segunda sigue ausente · cerrar sesión y volver a entrar sin tareas |
| AC-05 | Cargando (retenido) sin tareas: ausente y después aparece · cargando con tareas: ausente y después las tareas con fecha · fallo (500 y sin conexión) sin tareas: ausente con el aviso y presente tras «Reintentar» · fallo con tareas: ausente y tras «Reintentar» las tareas con fecha · fallo, se agrega una tarea: sigue ausente y tras «Reintentar» se ve con su fecha |
| AC-06 | Escritorio y 360 px, con tareas y fechas (texto de dos líneas, palabra de 500 letras) y sin tareas: axe WCAG 2.2 AA, sin desplazamiento horizontal, cada fecha o el mensaje dentro de la pantalla |

## Pruebas de caracterización
Ninguna. Todo lo que pide la historia es nuevo (fecha en la API y en la pantalla, y lista vacía).

## Casos negativos y de frontera
- Segundos cortados y no redondeados (59,999 s → «00:04»); la medianoche «00:00» y el mediodía «12:00» (no 12 h); «sept» frente al resto de los meses.
- Día y año distintos del UTC en ambos sentidos (Costa Rica, Tokio, Kiritimati); media hora de desfase; cambio de horario de verano (Nueva York, 8 de marzo de 2026).
- `createdAt` enviado en el cuerpo del POST: se ignora.
- El mensaje de lista vacía: ausente cargando, ausente con el aviso de fallo (incluso después de agregar una tarea), ausente con tareas.

## Pruebas de US-004 que se dejaron neutrales (acuerdo del plan técnico)
`us-004.spec.ts` esperaba que el texto de un `listitem` fuera exactamente el de la tarea y que la API entregara solo `id` y `text`. Con US-005 eso dejaría de ser cierto, así que se reescribieron neutrales, sin cambiar lo que comprueban (texto, orden, cantidad). Siguen verdes hoy (25 de 25, corrida antes de este informe) y deben seguir verdes con la fecha.
- Los `toHaveText` sobre la lista y sobre un elemento pasan a `expectTaskTexts` y `expectItemText` (`support/tasks.ts`), que leen el texto del elemento **sin su `<time>`**, con reintentos hasta el plazo.
- AC-03 (API): compara `id` y `text` de cada tarea, no el objeto entero.
- AC-04 (dos líneas): el texto visible y sus blancos se leen sin el `<time>` (`taskTextOf`, `visibleLines`).
- Los demás `toHaveCount`, `hasText` y las ausencias no se tocaron.
- Nada de lo nuevo se comprueba en `us-004.spec.ts`. Las pruebas de AC-11 de US-004 (axe y 360 px) ya recorrerán las fechas porque sus tareas las tendrán.

## Verificaciones (`*.verify`)
Ninguna: todos los criterios se comprueban con pruebas de aceptación.

## Confirmed RED
Contra el código de `3ce0fbd` (sin implementación). Comando: `AES_RED=1 AES_EXPECT_TIMEOUT=3000 PLAYWRIGHT_JSON_OUTPUT_NAME="$TEMP/red.json" npm --prefix tests/acceptance test -- --grep "@US-005(?![\w-])" --reporter=list,json` y después `node ci/red-check.mjs "$TEMP/red.json" US-005 0 specs/US-005/US-005.md`.

```
Item: @US-005 | tests found: 24 | run: 24
  - [failed] AC-01 bajo el texto de cada tarea se lee «Creada el 8 dic 2026, 19:44», también de otro año, de madrugada y con los segundos cortados, y la más reciente arriba  →  Error: expect(locator).toHaveCount(expected) failed
  - [failed] AC-01 los doce meses se leen abreviados en español (con «sept»), el día sin cero y la hora de 24 h con dos cifras, también la medianoche y el mediodía  →  Error: expect(locator).toHaveCount(expected) failed
  - [failed] AC-01 la API entrega cada tarea con id, texto y createdAt (la fecha guardada, en UTC con milisegundos y Z), la más reciente primero  →  Error: expect(received).toEqual(expected) // deep equality
  - [failed] AC-02 al agregar una tarea aparece de inmediato con la fecha y la hora en que se guardó, y se ve la misma al recargar y desde otro navegador  →  Error: createdAt de la respuesta 201
  - [failed] AC-02 al agregar una segunda tarea la fecha de la primera no cambia  →  Error: createdAt de la respuesta 201
  - [failed] AC-02 el servidor responde 201 con id, texto y createdAt que fija él (ignora el que traiga el cuerpo) y la lista entrega la misma fecha  →  Error: expect(received).toEqual(expected) // deep equality
  - [failed] AC-03 una tarea guardada cerca de la medianoche se ve con la fecha y la hora locales de un equipo en UTC (UTC+0)  →  Error: expect(locator).toHaveCount(expected) failed
  - [failed] AC-03 una tarea guardada cerca de la medianoche se ve con la fecha y la hora locales de un equipo en America/Costa_Rica (UTC−6, el día anterior)  →  Error: expect(locator).toHaveCount(expected) failed
  - [failed] AC-03 una tarea guardada cerca de la medianoche se ve con la fecha y la hora locales de un equipo en Asia/Tokyo (UTC+9, el día y el año siguientes)  →  Error: expect(locator).toHaveCount(expected) failed
  - [failed] AC-03 una tarea guardada cerca de la medianoche se ve con la fecha y la hora locales de un equipo en Pacific/Kiritimati (UTC+14)  →  Error: expect(locator).toHaveCount(expected) failed
  - [failed] AC-03 una tarea guardada cerca de la medianoche se ve con la fecha y la hora locales de un equipo en Asia/Kolkata (UTC+5:30, media hora)  →  Error: expect(locator).toHaveCount(expected) failed
  - [failed] AC-03 una tarea guardada cerca de la medianoche se ve con la fecha y la hora locales de un equipo en America/New_York (con horario de verano (UTC−5 y UTC−4))  →  Error: expect(locator).toHaveCount(expected) failed
  - [failed] AC-04 sin tareas se lee «No hay tareas pendientes.» después del encabezado «Tareas», y al agregar la primera el mensaje desaparece y se ve la tarea con su fecha  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-04 al cerrar sesión y volver a entrar sin tareas se lee de nuevo «No hay tareas pendientes.»  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-05 mientras las tareas cargan no se lee «No hay tareas pendientes.»; al cargar, sin tareas, se lee  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-05 mientras las tareas cargan no se lee «No hay tareas pendientes.»; al cargar, con tareas, se ven con su fecha y el mensaje no aparece  →  Error: expect(locator).toHaveCount(expected) failed
  - [failed] AC-05 si el servidor responde con un error al cargar, con el aviso de fallo no se lee «No hay tareas pendientes.»; con «Reintentar», sin tareas, se lee y el aviso desaparece  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-05 si no hay conexión al cargar, con el aviso de fallo no se lee «No hay tareas pendientes.»; con «Reintentar», sin tareas, se lee y el aviso desaparece  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-05 con el aviso de fallo al cargar y tareas guardadas no se lee «No hay tareas pendientes.»; con «Reintentar» se ven las tareas con su fecha  →  Error: expect(locator).toHaveCount(expected) failed
  - [failed] AC-05 si no se pudieron cargar y se agrega una tarea, sigue sin leerse «No hay tareas pendientes.»; al reintentar se ve la tarea con su fecha  →  Error: createdAt de la respuesta 201
  - [failed] AC-06 en escritorio la pantalla con tareas y fechas no tiene incumplimientos WCAG 2.2 AA ni desplazamiento horizontal  →  Error: expect(locator).toHaveCount(expected) failed
  - [failed] AC-06 en un celular de 360 px la pantalla con tareas y fechas, también con una palabra de 500 letras, se ve completa sin desplazamiento horizontal y sin incumplimientos WCAG 2.2 AA  →  Error: expect(locator).toHaveCount(expected) failed
  - [failed] AC-06 en escritorio la pantalla sin tareas, con «No hay tareas pendientes.», no tiene incumplimientos WCAG 2.2 AA ni desplazamiento horizontal  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-06 en un celular de 360 px la pantalla sin tareas, con «No hay tareas pendientes.», se ve completa sin desplazamiento horizontal y sin incumplimientos WCAG 2.2 AA  →  Error: expect(locator).toBeVisible() failed

| Criterion | Test | Result against the base | First line of the failure |
|---|---|---|---|
| AC-01 | AC-01 bajo el texto de cada tarea se lee «Creada el 8 dic 2026, 19:44», también de otro año, de madrugada y con los segundos cortados, y la más reciente arriba | failed | Error: expect(locator).toHaveCount(expected) failed |
| AC-01 | AC-01 los doce meses se leen abreviados en español (con «sept»), el día sin cero y la hora de 24 h con dos cifras, también la medianoche y el mediodía | failed | Error: expect(locator).toHaveCount(expected) failed |
| AC-01 | AC-01 la API entrega cada tarea con id, texto y createdAt (la fecha guardada, en UTC con milisegundos y Z), la más reciente primero | failed | Error: expect(received).toEqual(expected) // deep equality |
| AC-02 | AC-02 al agregar una tarea aparece de inmediato con la fecha y la hora en que se guardó, y se ve la misma al recargar y desde otro navegador | failed | Error: createdAt de la respuesta 201 |
| AC-02 | AC-02 al agregar una segunda tarea la fecha de la primera no cambia | failed | Error: createdAt de la respuesta 201 |
| AC-02 | AC-02 el servidor responde 201 con id, texto y createdAt que fija él (ignora el que traiga el cuerpo) y la lista entrega la misma fecha | failed | Error: expect(received).toEqual(expected) // deep equality |
| AC-03 | AC-03 una tarea guardada cerca de la medianoche se ve con la fecha y la hora locales de un equipo en UTC (UTC+0) | failed | Error: expect(locator).toHaveCount(expected) failed |
| AC-03 | AC-03 una tarea guardada cerca de la medianoche se ve con la fecha y la hora locales de un equipo en America/Costa_Rica (UTC−6, el día anterior) | failed | Error: expect(locator).toHaveCount(expected) failed |
| AC-03 | AC-03 una tarea guardada cerca de la medianoche se ve con la fecha y la hora locales de un equipo en Asia/Tokyo (UTC+9, el día y el año siguientes) | failed | Error: expect(locator).toHaveCount(expected) failed |
| AC-03 | AC-03 una tarea guardada cerca de la medianoche se ve con la fecha y la hora locales de un equipo en Pacific/Kiritimati (UTC+14) | failed | Error: expect(locator).toHaveCount(expected) failed |
| AC-03 | AC-03 una tarea guardada cerca de la medianoche se ve con la fecha y la hora locales de un equipo en Asia/Kolkata (UTC+5:30, media hora) | failed | Error: expect(locator).toHaveCount(expected) failed |
| AC-03 | AC-03 una tarea guardada cerca de la medianoche se ve con la fecha y la hora locales de un equipo en America/New_York (con horario de verano (UTC−5 y UTC−4)) | failed | Error: expect(locator).toHaveCount(expected) failed |
| AC-04 | AC-04 sin tareas se lee «No hay tareas pendientes.» después del encabezado «Tareas», y al agregar la primera el mensaje desaparece y se ve la tarea con su fecha | failed | Error: expect(locator).toBeVisible() failed |
| AC-04 | AC-04 al cerrar sesión y volver a entrar sin tareas se lee de nuevo «No hay tareas pendientes.» | failed | Error: expect(locator).toBeVisible() failed |
| AC-05 | AC-05 mientras las tareas cargan no se lee «No hay tareas pendientes.»; al cargar, sin tareas, se lee | failed | Error: expect(locator).toBeVisible() failed |
| AC-05 | AC-05 mientras las tareas cargan no se lee «No hay tareas pendientes.»; al cargar, con tareas, se ven con su fecha y el mensaje no aparece | failed | Error: expect(locator).toHaveCount(expected) failed |
| AC-05 | AC-05 si el servidor responde con un error al cargar, con el aviso de fallo no se lee «No hay tareas pendientes.»; con «Reintentar», sin tareas, se lee y el aviso desaparece | failed | Error: expect(locator).toBeVisible() failed |
| AC-05 | AC-05 si no hay conexión al cargar, con el aviso de fallo no se lee «No hay tareas pendientes.»; con «Reintentar», sin tareas, se lee y el aviso desaparece | failed | Error: expect(locator).toBeVisible() failed |
| AC-05 | AC-05 con el aviso de fallo al cargar y tareas guardadas no se lee «No hay tareas pendientes.»; con «Reintentar» se ven las tareas con su fecha | failed | Error: expect(locator).toHaveCount(expected) failed |
| AC-05 | AC-05 si no se pudieron cargar y se agrega una tarea, sigue sin leerse «No hay tareas pendientes.»; al reintentar se ve la tarea con su fecha | failed | Error: createdAt de la respuesta 201 |
| AC-06 | AC-06 en escritorio la pantalla con tareas y fechas no tiene incumplimientos WCAG 2.2 AA ni desplazamiento horizontal | failed | Error: expect(locator).toHaveCount(expected) failed |
| AC-06 | AC-06 en un celular de 360 px la pantalla con tareas y fechas, también con una palabra de 500 letras, se ve completa sin desplazamiento horizontal y sin incumplimientos WCAG 2.2 AA | failed | Error: expect(locator).toHaveCount(expected) failed |
| AC-06 | AC-06 en escritorio la pantalla sin tareas, con «No hay tareas pendientes.», no tiene incumplimientos WCAG 2.2 AA ni desplazamiento horizontal | failed | Error: expect(locator).toBeVisible() failed |
| AC-06 | AC-06 en un celular de 360 px la pantalla sin tareas, con «No hay tareas pendientes.», se ve completa sin desplazamiento horizontal y sin incumplimientos WCAG 2.2 AA | failed | Error: expect(locator).toBeVisible() failed |

Traceability OK: 24 tests, all with a criterion from specs/US-005/US-005.md.
RED confirmed: the 24 tests of @US-005 ran and failed. Check above that each one fails for the expected reason.
```

Motivo de cada fallo, todo esperado:
- `toHaveCount … Received: 0` sobre `<time>`: la tarea no tiene elemento de fecha (AC-01, AC-03, AC-05, AC-06 con tareas).
- `toBeVisible … element(s) not found` sobre «No hay tareas pendientes.»: la lista vacía no dice nada (AC-04, AC-05, AC-06 sin tareas).
- `createdAt de la respuesta 201` y `toEqual` de la API: el servidor entrega solo `id` y `text` (AC-01 API, AC-02, AC-05).

Regresión: `npm --prefix tests/acceptance test -- --grep "@US-004(?![\w-])"` → 25 passed, con las pruebas de US-004 ya neutrales y sin la implementación.

## Supuestos que necesitan una decisión
| # | Supuesto | Tipo | Opción propuesta |
|---|---|---|---|
| S-01 | La lista vacía y la fecha no dicen nada de qué pasa si falla **agregar** con la lista vacía: el mensaje podría quedarse o irse. No se prueba. | visible | No probarlo (no es un criterio); si el humano quiere una regla, agregar un criterio |
| S-02 | Con la carga fallida y una tarea agregada con éxito, la pantalla puede o no mostrar esa tarea antes de «Reintentar». Solo se afirma que el mensaje de lista vacía no aparece y que, tras «Reintentar», la tarea se ve con su fecha | visible | Dejarlo así: US-004 no fija qué lista se ve con el aviso |
| S-03 | El navegador de las pruebas usa su idioma por defecto (en-US), no es-CR, para mostrar que el formato («dic», «sept», 24 h) no depende del idioma del navegador | internal | Mantenerlo: el contrato fija meses y 24 h propios, sin `Intl` del navegador |
| S-04 | Las zonas con horario de verano se prueban con Nueva York y fechas de 2026 (cambio el 8 de marzo). Depende de la base de zonas horarias del Chromium de Playwright | internal | Mantenerlo |
| S-05 | «Su propia línea» se comprueba con `innerText` del `listitem`: texto de la tarea y después la línea de la fecha, sin otra cosa (tareas de una línea) | internal | Mantenerlo |
| S-06 | La más reciente arriba se comprueba con fechas que crecen en el orden de creación (id y fecha coinciden). No se prueba un orden distinto del de creación | internal | Mantenerlo: el contrato no dice si se ordena por id o por fecha |
| S-07 | El texto de una tarea para las pruebas neutrales de US-004 se lee de una copia del `listitem` sin el `<time>` puesta fuera de pantalla (`taskTextOf`). Supone que la fecha es un `<time>` dentro del `listitem` (contrato) y que no hay otro texto en el elemento | internal | Mantenerlo |
| S-08 | `expect.poll` (en `expectTaskTexts`) usa `AES_EXPECT_TIMEOUT` leído en `support/tasks.ts`, igual que `playwright.config.ts` | internal | Mantenerlo |
| S-09 | «No es una región viva» se comprueba mirando que el mensaje no esté dentro de `aria-live`, `role=status`, `alert` o `log` | internal | Mantenerlo |
