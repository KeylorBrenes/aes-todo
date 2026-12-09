# Plan de pruebas de aceptación — US-008

[Para los agentes (03 §1.2). Se elimina en el cierre.]

- **Historia:** [US-008](US-008.md) · **Contrato:** [plan.md](plan.md)
- **Pruebas:** `tests/acceptance/tests/us-008.spec.ts` (25 pruebas, todas con `@US-008` y su `@US-008-AC-NN`)
- **Apoyo nuevo o ampliado** (`tests/acceptance/support/`): `start.ts` (botón, línea de inicio, aviso, interceptor de `POST /api/tasks/{id}/start` con pasos por intento y sondeo), `clock.ts` (reloj simulado y registro de las esperas que programa la pantalla), `database.ts` (`setTaskStartedAt`, `taskStartedAt`, `expireSessions`), `dates.ts` (`startedLabel`), `tasks.ts` (`Task.startedAt`, `itemOf`, `apiTaskList`).

## Pruebas por criterio

| Criterio | Pruebas |
|---|---|
| AC-01 | Pantalla: «Iniciar» → «Iniciada el …» bajo «Creada el …», sin botón; igual al recargar y desde otro navegador. API: `startedAt` `null` en el 201 y en la lista; `POST /start` 200 con la tarea completa, hora fijada por el servidor (ignora el cuerpo). Negativos: 404 `not_found` (id inexistente, `0`, `-1`, `abc`, `1.5`, desbordado) y 405 (GET, PUT, PATCH, DELETE) |
| AC-02 | Tres tareas; se inician la del medio y la más antigua: cada una con su hora, la reciente sigue con «Iniciar», mismo orden, también al recargar |
| AC-03 | Seis zonas (UTC, Costa Rica, Tokio, Kiritimati, Calcuta, Nueva York) × dos instantes cerca de la medianoche (`2026-12-31T23:30Z`, `2026-03-01T00:30Z`); el cambio de día y de año; la hora se fija en `task.started_at` |
| AC-04 | Primer intento falla (sin conexión / 503) y el segundo pasa: «Iniciando…» con `aria-disabled`, un segundo clic no manda otra petición, el reintento no llega a 999 ms y llega a 1000 ms; después iniciada y sin aviso |
| AC-05 | Tres fallos (sin conexión ×3, 503 ×3, mezcla), esperas de 1 s y 2 s; aviso dentro del `listitem`, «Iniciar» disponible, foco en el botón, tarea sin iniciar en la API, sin cuarto intento; al pulsar otra vez el aviso desaparece (con la respuesta retenida) y queda iniciada. Más: una respuesta 404 da el aviso sin reintentar (D-09) |
| AC-06 | Respuesta perdida (el servidor guarda y se corta la respuesta): muestra la hora de `task.started_at` del primer intento, también tras recargar; con la hora de la base movida a un instante pasado, el reintento muestra esa; API: iniciar dos veces da 200 con la misma hora |
| AC-07 | Sesión vencida (se borra `session` en la base): vuelve a «Iniciar sesión», un solo intento y ninguna espera aunque pase el tiempo; al entrar de nuevo la tarea sigue sin iniciar. API: 401 `unauthorized` sin cookie, con una desconocida y con la sesión cerrada |
| AC-08 | Escritorio y 360 px: axe WCAG 2.2 AA y sin desplazamiento horizontal con tareas iniciadas, sin iniciar, una palabra de 500 letras y el aviso de fallo; botón y líneas dentro del ancho. Teclado (ambos anchos): Tab al botón, Enter inicia, el foco queda en la línea de inicio; Tab al de otra, Espacio |

## Pruebas de caracterización
Ninguna: todo lo de esta historia es nuevo (ni el botón, ni `startedAt`, ni la ruta existen).

## Casos negativos y de borde
- 404 / 405 / 401 de la ruta de inicio (arriba). El 503 `database_unavailable` de la ruta **no** se prueba: romper la base sin tumbar la sesión no es posible desde fuera con `breakSessionTable` (rompe la tabla de sesiones y daría 401 o 503 por otra causa).
- Iniciar una tarea ya iniciada es idempotente (AC-06, API y pantalla).
- «Las tareas anotadas antes de esta historia aparecen sin iniciar» no tiene criterio ni se puede sembrar antes de la migración con la base de la prueba (el servidor migra al arrancar): queda para el verificador y la revisión; las tareas nuevas sí se comprueban sin iniciar (AC-01).

## Pruebas de otros elementos que se tocaron (neutrales, verdes hoy y después)
Con el botón «Iniciar» dentro del `listitem` y `startedAt` en la tarea, estas pruebas habrían fallado. Se dejaron neutrales **en este PR**, sin cambiar lo que comprueban; el comportamiento nuevo está solo en `us-008.spec.ts`:
- `support/tasks.ts`, `readItems` (lo usan `taskTextsOf`, `expectTaskTexts`, `expectItemText` y `visibleLines` de US-004 y US-005): la copia del elemento que se lee ahora también quita `button` y `[role="alert"]`. Sin botón ni aviso, el texto leído es el mismo de antes.
- `support/tasks.ts`, `createdTime`: ahora `time` filtrado por «Creada el …» (con una tarea iniciada hay dos `<time>`); para tareas sin iniciar es el mismo elemento.
- `us-005.spec.ts` (3 aserciones): comparaban la forma exacta de una tarea de la API (`toEqual` de `{id, text, createdAt}` en AC-01 y AC-02, y `Object.keys` en AC-02). Ahora comparan `id`, `text` y `createdAt` (y `arrayContaining` para las claves).
- `us-005.spec.ts`: `itemOf` pasó a `support/tasks.ts` (lo necesita también `us-008.spec.ts`; AES 05 §3.2). Es un movimiento sin cambio de comportamiento: el orquestador puede separarlo en un commit `struct:`.
- Comprobado: `--grep "@US-004|@US-005"` → 49 pruebas verdes con estos cambios.

## Suposiciones que necesitan una decisión

| # | Suposición | Tipo | Propuesta |
|---|---|---|---|
| S-1 | El foco tras un fallo se queda en el botón «Iniciar» (lo dice el contrato, «Foco», no un criterio). AC-05 lo comprueba (`toBeFocused`). | visible | Mantenerlo: es el comportamiento que ya tiene «Agregar tarea» (US-004, AC-07) |
| S-2 | Tras la sesión vencida (AC-07) solo se exige ver «Iniciar sesión» y ninguna tarea; no se comprueba dónde queda el foco (US-004 lo mandaba al campo de usuario; la historia dice «como al agregar una tarea»). | visible | Dejarlo sin comprobar; si el humano lo quiere igual que US-004, agregar `usernameField` enfocado |
| S-3 | Una respuesta que no es de red ni 5xx (404) da el aviso sin reintentar (D-09). Es una prueba más de AC-05 que sale de la decisión D-09, no de la redacción del criterio. | visible | Mantenerla; si el humano veta D-09, se quita |
| S-4 | 404 para ids no válidos y 405 para otros métodos salen del contrato de la API (plan.md), sin criterio propio; se etiquetaron como casos de borde de AC-01 (y el 401 de AC-07). | visible | Mantenerlas bajo esos criterios |
| S-5 | Las esperas de 1 s y 2 s las programa la pantalla con `setTimeout` (el reloj simulado `page.clock` solo mueve eso). La prueba registra cada `setTimeout` de la página (`addInitScript` tras `clock.install`) para anclar «ya se programó el reintento» antes de adelantar el reloj; sin ese ancla, adelantar el reloj antes de que se programe no dispara nada. Si el programador usa otro mecanismo (p. ej. `AbortSignal.timeout` o un temporizador capturado antes de la prueba), las pruebas de AC-04, AC-05, AC-06 y AC-07 lo verán como «no hay espera». | internal | Mantener; si el programador necesita otro mecanismo, pedir una decisión antes de cambiar la prueba |
| S-6 | Se asume que ninguna otra espera de 1000 ms o 2000 ms se programa tras el clic (fuera de la cuenta atrás de US-025, que solo existe con el bloqueo de entrada). | internal | Mantener |
| S-7 | La sesión vencida se simula con `DELETE FROM session` en la base de la prueba (tabla `session`, que ya usa `breakSessionTable`); la cookie del navegador sigue y el servidor ya no la reconoce. | internal | Mantener (US-004 usaba cerrar sesión en otra pestaña, que borra además la cookie) |
| S-8 | El botón es el único `button` del `listitem` (`item.getByRole('button')`), su nombre accesible es «Iniciar: <texto>» y su texto visible «Iniciar» o «Iniciando…». Cuando US-006 o US-007 agreguen botones al elemento, el localizador deberá afinarse. | internal | Mantener |
| S-9 | La hora «de ahora» del servidor se compara con la del equipo de la prueba con margen de 10 min (mismo criterio que US-005). | internal | Mantener |
| S-10 | Con el reloj detenido axe no termina (US-025); en AC-08 el reloj se reanuda (`resume`) justo antes del análisis, cuando ya no quedan esperas pendientes. | internal | Mantener |
| S-11 | «Iniciar» con el id de una tarea ajena no se prueba: la app tiene una sola cuenta. | internal | Mantener |
| S-12 | No se pudo ejecutar ninguna prueba de reloj (AC-04 a AC-08) contra una implementación real: en RED fallan antes de llegar al reloj. La mecánica (anclas con `expectRetryDelays`, `runFor` y `settle`) está razonada contra US-025, pero el primer verde del programador puede mostrar un ajuste de prueba. | internal | El orquestador decide si QA ajusta la prueba cuando el programador la ponga en verde |

## Confirmed RED

Comando (desde la raíz del repositorio, contra el código actual):

```
AES_RED=1 AES_EXPECT_TIMEOUT=3000 PLAYWRIGHT_JSON_OUTPUT_NAME="$TEMP/red.json" npm --prefix tests/acceptance test -- --grep "@US-008(?![\w-])" --reporter=list,json
node ci/red-check.mjs "$TEMP/red.json" US-008 0 specs/US-008/US-008.md
```

Salida textual de `ci/red-check.mjs` (incluye la matriz criterio → prueba):

```
Item: @US-008 | tests found: 25 | run: 25

| Criterion | Test | Result against the base | First line of the failure |
|---|---|---|---|
| AC-01 | AC-01 al pulsar «Iniciar» se lee «Iniciada el …» con la hora en que se guardó, bajo la fecha de creación, ya no se ve «Iniciar», y se ve igual al recargar y desde otro navegador | failed | Error: expect(locator).toHaveText(expected) failed |
| AC-01 | AC-01 la API entrega cada tarea con startedAt null hasta iniciarla; POST /api/tasks/{id}/start responde 200 con la tarea completa y la hora que fija el servidor (ignora el cuerpo), y la lista la entrega igual | failed | Error: expect(received).toBeNull() |
| AC-01 | AC-01 iniciar una tarea que no existe, o con un id que no es un entero positivo, responde 404 not_found sin cambiar nada; otro método responde 405 | failed | Error: GET /start |
| AC-02 | AC-02 al iniciar dos tareas, una después de otra, cada una muestra su propia hora, la tercera sigue con «Iniciar» y el orden de la lista no cambia | failed | Error: expect(locator).toBeVisible() failed |
| AC-03 | AC-03 una tarea iniciada cerca de la medianoche se ve con la fecha y la hora de inicio locales de un equipo en UTC (UTC+0) | failed | Error: no such column: started_at |
| AC-03 | AC-03 una tarea iniciada cerca de la medianoche se ve con la fecha y la hora de inicio locales de un equipo en America/Costa_Rica (UTC−6, el día anterior) | failed | Error: no such column: started_at |
| AC-03 | AC-03 una tarea iniciada cerca de la medianoche se ve con la fecha y la hora de inicio locales de un equipo en Asia/Tokyo (UTC+9, el día y el año siguientes) | failed | Error: no such column: started_at |
| AC-03 | AC-03 una tarea iniciada cerca de la medianoche se ve con la fecha y la hora de inicio locales de un equipo en Pacific/Kiritimati (UTC+14) | failed | Error: no such column: started_at |
| AC-03 | AC-03 una tarea iniciada cerca de la medianoche se ve con la fecha y la hora de inicio locales de un equipo en Asia/Kolkata (UTC+5:30, media hora) | failed | Error: no such column: started_at |
| AC-03 | AC-03 una tarea iniciada cerca de la medianoche se ve con la fecha y la hora de inicio locales de un equipo en America/New_York (con horario de verano (UTC−5 y UTC−4)) | failed | Error: no such column: started_at |
| AC-04 | AC-04 si el primer intento falla (no hay conexión) y el siguiente funciona, se ve «Iniciando…» sin aceptar un segundo clic, y después la tarea iniciada, sin ningún aviso | failed | Error: expect(locator).toHaveText(expected) failed |
| AC-04 | AC-04 si el primer intento falla (el servidor responde 503) y el siguiente funciona, se ve «Iniciando…» sin aceptar un segundo clic, y después la tarea iniciada, sin ningún aviso | failed | Error: expect(locator).toHaveText(expected) failed |
| AC-05 | AC-05 si los tres intentos de iniciar fallan (sin conexión en los tres), a 1 s y a 2 s, se lee «No se pudo iniciar la tarea. Intentar de nuevo.» con la tarea sin iniciar y «Iniciar» disponible; al pulsarlo otra vez el aviso desaparece y la tarea queda iniciada | failed | Error: expect(locator).toBeVisible() failed |
| AC-05 | AC-05 si los tres intentos de iniciar fallan (503 en los tres), a 1 s y a 2 s, se lee «No se pudo iniciar la tarea. Intentar de nuevo.» con la tarea sin iniciar y «Iniciar» disponible; al pulsarlo otra vez el aviso desaparece y la tarea queda iniciada | failed | Error: expect(locator).toBeVisible() failed |
| AC-05 | AC-05 si los tres intentos de iniciar fallan (503, sin conexión y 503), a 1 s y a 2 s, se lee «No se pudo iniciar la tarea. Intentar de nuevo.» con la tarea sin iniciar y «Iniciar» disponible; al pulsarlo otra vez el aviso desaparece y la tarea queda iniciada | failed | Error: expect(locator).toBeVisible() failed |
| AC-05 | AC-05 una respuesta que no es de red ni 5xx (404) muestra el aviso sin reintentar (D-09), con la tarea sin iniciar | failed | Error: expect(locator).toBeVisible() failed |
| AC-06 | AC-06 si el servidor guardó el inicio pero la respuesta no llegó, la tarea muestra la hora del primer intento, la misma que se ve al recargar | failed | Error: expect(locator).toBeVisible() failed |
| AC-06 | AC-06 con el inicio ya guardado desde antes del reintento, la tarea muestra esa hora guardada y no la del momento del reintento | failed | Error: expect(locator).toBeVisible() failed |
| AC-06 | AC-06 iniciar una tarea ya iniciada responde 200 con su hora de siempre y no la cambia | failed | Error: expect(received).toBe(expected) // Object.is equality |
| AC-07 | AC-07 si la sesión venció, al pulsar «Iniciar» se vuelve a la pantalla de entrar, sin reintentos, y al entrar de nuevo la tarea sigue sin iniciar | failed | Error: expect(locator).toBeVisible() failed |
| AC-07 | AC-07 iniciar una tarea sin sesión, con una cookie desconocida o con una sesión cerrada responde 401 unauthorized y no la inicia | failed | Error: POST /start sin cookie |
| AC-08 | AC-08 en escritorio la lista con tareas iniciadas y sin iniciar, también con una palabra de 500 letras y con el aviso de fallo, se ve completa sin desplazamiento horizontal y sin incumplimientos WCAG 2.2 AA | failed | Error: no such column: started_at |
| AC-08 | AC-08 en escritorio se inicia una tarea solo con el teclado (Enter y Espacio) y el foco queda en la tarea iniciada | failed | Error: expect(locator).toBeVisible() failed |
| AC-08 | AC-08 en un celular de 360 px la lista con tareas iniciadas y sin iniciar, también con una palabra de 500 letras y con el aviso de fallo, se ve completa sin desplazamiento horizontal y sin incumplimientos WCAG 2.2 AA | failed | Error: no such column: started_at |
| AC-08 | AC-08 en un celular de 360 px se inicia una tarea solo con el teclado (Enter y Espacio) y el foco queda en la tarea iniciada | failed | Error: expect(locator).toBeVisible() failed |

Traceability OK: 25 tests, all with a criterion from specs/US-008/US-008.md.
RED confirmed: the 25 tests of @US-008 ran and failed. Check above that each one fails for the expected reason.
```

Motivos (todos esperados): sin el botón «Iniciar» ni la línea de inicio, las pruebas de pantalla fallan en la primera aserción de «Iniciar» o de «Iniciada el …»; las de la base fallan con `no such column: started_at` (la migración no existe); las de la API, porque `startedAt` no viene y `POST /api/tasks/{id}/start` no existe (no responde 200, 401, 404 o 405 como el contrato). Ninguna falla por un error de la propia prueba.

Los comandos `ci/run-verify.sh` no aplican: no hay comandos de verificación (`*.verify`).
