# Plan de pruebas de aceptación — US-027

[Para los agentes (03 §1.2). Se elimina en el cierre.]

- **Historia:** [US-027](US-027.md) · **Plan técnico:** [plan.md](plan.md)
- **Suite:** `tests/acceptance/tests/us-027.spec.ts` (25 pruebas, todas con `@US-027` y `@US-027-AC-NN`).
- **Ayudantes nuevos:** `tests/acceptance/support/unstart.ts` (ruta, botón, diálogo, aviso, `routeUnstart`, `seedStarted`).
- **Vocabulario** (`docs/feature-map.md`): «Deshacer el inicio de una tarea», «Iniciar», «Iniciada el …», «Completar».

## Pruebas por criterio

| Criterio | Pruebas | Qué comprueban |
|---|---|---|
| AC-01 | 3 | Pantalla: botón «Deshacer inicio» en el lugar de «Iniciar» (antes de «Completar» y «Editar»), diálogo (título, texto, botones en orden, foco en «Cancelar»), confirmar → «Iniciar», sin «Iniciada el …», igual al recargar y desde otro navegador. API: 200 con la tarea y `startedAt: null` (ignora el cuerpo), base y lista. API: 404 `not_found` (ids no válidos) y 405 en otros métodos |
| AC-02 | 2 | Pantalla y API: con la hora anterior fijada en la base, tras deshacer e iniciar de nuevo se guarda y se ve la hora nueva (también al recargar) |
| AC-03 | 1 | Tres tareas iniciadas con horas fijas: al deshacer la del medio, las otras conservan hora y botón, y el orden no cambia (pantalla, recarga, API) |
| AC-04 | 2 | Tarea completada: sin «Deshacer inicio», 409 `task_completed` por la API (con y sin cuerpo), base y duración intactas. Pantalla con la lista vieja (completada en otra pestaña): 409 → aviso, un solo intento, tarea sin cambios |
| AC-05 | 2 | Primer intento falla (sin conexión / 503), el segundo funciona: «Deshaciendo…», `aria-disabled`, segundo clic sin efecto, reintento a 1 s exactos (reloj simulado), sin aviso |
| AC-06 | 4 | Tres intentos fallan (3 combinaciones), esperas de 1 s y 2 s, aviso, tarea iniciada con su hora, sin cuarto intento; al reintentar el aviso desaparece y queda sin iniciar. Más: un 404 no se reintenta |
| AC-07 | 2 | Respuesta perdida (`lost`): reintento → sin iniciar, sin aviso, igual al recargar. API: deshacer una tarea no iniciada (nunca iniciada o ya deshecha) responde 200 sin cambiar nada |
| AC-08 | 2 | Sesión vencida: pantalla de entrar, un solo intento, al volver la tarea sigue iniciada con su hora. API: 401 `unauthorized` (sin cookie, desconocida, sesión cerrada) |
| AC-09 | 4 | Escritorio y celular de 360 px: lista con tareas iniciadas (también una palabra de 500 letras), diálogo cerrado y abierto: sin desplazamiento horizontal, dentro de la pantalla, axe WCAG 2.2 AA; y todo solo con el teclado (Enter y Espacio, Tab dentro del diálogo) con el foco final en «Iniciar» de esa tarea |
| AC-10 | 3 | «Cancelar», Escape e Intro (el foco empieza en «Cancelar»): se cierra, ninguna petición, la tarea sigue iniciada con su hora (también al recargar), el foco vuelve a «Deshacer inicio»; después se puede deshacer |

## Pruebas de caracterización

Ninguna: todo lo que describen los criterios es comportamiento nuevo (la ruta `unstart`, el botón y el diálogo no existen todavía).

## Casos negativos y de frontera

- Ids que no son enteros positivos (`0`, `-1`, `abc`, `1.5`, uno de 20 dígitos) → 404; otros métodos → 405 (AC-01).
- Tarea completada: 409 con y sin cuerpo; también desde una lista vieja en pantalla (AC-04).
- Deshacer sobre una tarea nunca iniciada y dos veces seguidas → 200 sin cambios (AC-07).
- Un segundo clic en «Deshaciendo…» no abre otro diálogo ni sale otra petición (AC-05).
- Un 404 no se reintenta (AC-06); ningún error de red o 5xx pasa de tres intentos (AC-06).
- Palabra de 500 letras en una tarea iniciada, a 360 px (AC-09).
- Tres cierres del diálogo, entre ellos Intro sobre el foco inicial (D-08) (AC-10).

## Regresión de historias aceptadas (03 §8)

- **Se movió, sin cambiar comportamiento** (va en un commit `struct:`): `expectStarted`, `expectNotStarted`, `clickStart` y `pressStart` salieron de `tests/us-008.spec.ts` a `support/start.ts` (los usa también US-027), y la constante `COSTA_RICA` a `support/dates.ts`. `us-008.spec.ts` solo cambia en sus importaciones y en esas 4 funciones eliminadas (31 líneas); ninguna aserción cambió.
- `support/task-action.ts`: `TaskAction` suma `'unstart'` (el resto igual).
- `support/tasks.ts` (`readItems`): además de botones y avisos, ignora `dialog` al leer el texto de una tarea (neutral: un `<dialog>` cerrado no se ve, y esto lo protege aunque el diálogo viva dentro del `listitem`).
- Revisión de FL-US-006-1 (localizadores sin nombre): los de US-006, US-008 y US-009 buscan por nombre (`startButton` con `^(Iniciar|Iniciando…): `, `completeButton`, `editButton` con `exact`), y «Deshacer inicio: …» no los cumple; `taskItems(page).getByRole('button')` y `li getByRole('button')` solo se usan para medir que todo está dentro de la pantalla; y los `tabTo` llegan a su botón aunque la tarea iniciada tenga un botón más. **No hizo falta volver neutral ninguna aserción.**
- Con el código actual, `--grep-invert "@US-027"` (las otras 248 pruebas) pasa en verde. Después del cambio, la comprobación de que siguen verdes es la de CI en `qa/US-027` y la del programador.

## Confirmed RED

Comando (código actual, sin cambios de producción):

```bash
AES_RED=1 AES_EXPECT_TIMEOUT=3000 PLAYWRIGHT_JSON_OUTPUT_NAME="$TEMP/red.json" npm --prefix tests/acceptance test -- --grep "@US-027(?![\w-])" --reporter=list,json
node ci/red-check.mjs "$TEMP/red.json" US-027 0 specs/US-027/US-027.md
```

Salida textual de `ci/red-check.mjs` (no hay `*.verify`: todo se comprueba con aceptación):

```text
Item: @US-027 | tests found: 25 | run: 25
  - [failed] AC-01 al pulsar «Deshacer inicio» y confirmarlo en el diálogo, la tarea iniciada deja de mostrar «Iniciada el …» y «Deshacer inicio», vuelve «Iniciar», y se ve igual al recargar y desde otro navegador  →  Error: expect(locator).toHaveText(expected) failed
  - [failed] AC-01 POST /api/tasks/{id}/unstart responde 200 con la tarea completa y startedAt null (ignora el cuerpo), borra la hora guardada, y la lista la entrega igual  →  Error: expect(received).toBe(expected) // Object.is equality
  - [failed] AC-01 deshacer el inicio de una tarea que no existe, o con un id que no es un entero positivo, responde 404 not_found sin cambiar nada; otro método responde 405  →  Error: GET /unstart
  - [failed] AC-02 al iniciar otra vez una tarea con el inicio deshecho se ve la hora del nuevo inicio, no la anterior, también al recargar  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-02 por la API, iniciar una tarea con el inicio deshecho guarda la hora nueva y no la anterior  →  Error: expect(received).toBe(expected) // Object.is equality
  - [failed] AC-03 con varias tareas iniciadas, al deshacer el inicio de una solo esa vuelve a «Iniciar»: las otras conservan su hora y «Deshacer inicio», y el orden de la lista no cambia  →  Error: expect(locator).toHaveText(expected) failed
  - [failed] AC-04 una tarea iniciada y completada no muestra «Deshacer inicio»; el servidor rechaza deshacer su inicio con 409 task_completed y la tarea sigue completada con su inicio, su fin y su duración  →  Error: expect(received).toBe(expected) // Object.is equality
  - [failed] AC-04 si la tarea se completó en otra pestaña y se confirma «Deshacer inicio» con la lista vieja, el servidor lo rechaza, no se reintenta y se lee el aviso con la tarea sin cambios  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-05 si el primer intento de deshacer falla (no hay conexión) y el siguiente funciona, se ve «Deshaciendo…» sin aceptar un segundo clic, y después la tarea sin iniciar, sin ningún aviso  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-05 si el primer intento de deshacer falla (el servidor responde 503) y el siguiente funciona, se ve «Deshaciendo…» sin aceptar un segundo clic, y después la tarea sin iniciar, sin ningún aviso  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-06 si los tres intentos de deshacer fallan (sin conexión en los tres), a 1 s y a 2 s, se lee «No se pudo deshacer el inicio. Intentar de nuevo.» con la tarea iniciada con su hora y «Deshacer inicio» disponible; al intentarlo otra vez el aviso desaparece y la tarea queda sin iniciar  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-06 si los tres intentos de deshacer fallan (503 en los tres), a 1 s y a 2 s, se lee «No se pudo deshacer el inicio. Intentar de nuevo.» con la tarea iniciada con su hora y «Deshacer inicio» disponible; al intentarlo otra vez el aviso desaparece y la tarea queda sin iniciar  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-06 si los tres intentos de deshacer fallan (503, sin conexión y 503), a 1 s y a 2 s, se lee «No se pudo deshacer el inicio. Intentar de nuevo.» con la tarea iniciada con su hora y «Deshacer inicio» disponible; al intentarlo otra vez el aviso desaparece y la tarea queda sin iniciar  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-06 una respuesta que no es de red ni 5xx (404) muestra el aviso sin reintentar (D-05), con la tarea iniciada con su hora  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-07 si el servidor deshizo el inicio pero la respuesta no llegó, el reintento deja la tarea sin iniciar y sin aviso, igual que al recargar  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-07 deshacer el inicio de una tarea que ya no está iniciada responde 200 con la tarea como está y no cambia nada  →  Error: expect(received).toBe(expected) // Object.is equality
  - [failed] AC-08 si la sesión venció, al confirmar «Deshacer inicio» se vuelve a la pantalla de entrar, sin reintentos, y al entrar de nuevo la tarea sigue iniciada con su hora  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-08 deshacer el inicio sin sesión, con una cookie desconocida o con una sesión cerrada responde 401 unauthorized y no lo deshace  →  Error: POST /unstart sin cookie
  - [failed] AC-09 en escritorio la lista con tareas iniciadas, también con una palabra de 500 letras, con el diálogo cerrado y abierto, se ve completa sin desplazamiento horizontal y sin incumplimientos WCAG 2.2 AA  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-09 en escritorio se deshace un inicio solo con el teclado (Enter y Espacio) y el foco queda en «Iniciar» de esa tarea  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-09 en un celular de 360 px la lista con tareas iniciadas, también con una palabra de 500 letras, con el diálogo cerrado y abierto, se ve completa sin desplazamiento horizontal y sin incumplimientos WCAG 2.2 AA  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-09 en un celular de 360 px se deshace un inicio solo con el teclado (Enter y Espacio) y el foco queda en «Iniciar» de esa tarea  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-10 con el diálogo abierto, si el dueño pulsa «Cancelar», se cierra sin pedir nada, la tarea sigue iniciada con su hora (también al recargar) y el foco vuelve a «Deshacer inicio»  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-10 con el diálogo abierto, si el dueño pulsa Escape, se cierra sin pedir nada, la tarea sigue iniciada con su hora (también al recargar) y el foco vuelve a «Deshacer inicio»  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-10 con el diálogo abierto, si el dueño pulsa Intro con el foco donde empieza («Cancelar»), se cierra sin pedir nada, la tarea sigue iniciada con su hora (también al recargar) y el foco vuelve a «Deshacer inicio»  →  Error: expect(locator).toBeVisible() failed

| Criterion | Test | Result against the base | First line of the failure |
|---|---|---|---|
| AC-01 | AC-01 al pulsar «Deshacer inicio» y confirmarlo en el diálogo, la tarea iniciada deja de mostrar «Iniciada el …» y «Deshacer inicio», vuelve «Iniciar», y se ve igual al recargar y desde otro navegador | failed | Error: expect(locator).toHaveText(expected) failed |
| AC-01 | AC-01 POST /api/tasks/{id}/unstart responde 200 con la tarea completa y startedAt null (ignora el cuerpo), borra la hora guardada, y la lista la entrega igual | failed | Error: expect(received).toBe(expected) // Object.is equality |
| AC-01 | AC-01 deshacer el inicio de una tarea que no existe, o con un id que no es un entero positivo, responde 404 not_found sin cambiar nada; otro método responde 405 | failed | Error: GET /unstart |
| AC-02 | AC-02 al iniciar otra vez una tarea con el inicio deshecho se ve la hora del nuevo inicio, no la anterior, también al recargar | failed | Error: expect(locator).toBeVisible() failed |
| AC-02 | AC-02 por la API, iniciar una tarea con el inicio deshecho guarda la hora nueva y no la anterior | failed | Error: expect(received).toBe(expected) // Object.is equality |
| AC-03 | AC-03 con varias tareas iniciadas, al deshacer el inicio de una solo esa vuelve a «Iniciar»: las otras conservan su hora y «Deshacer inicio», y el orden de la lista no cambia | failed | Error: expect(locator).toHaveText(expected) failed |
| AC-04 | AC-04 una tarea iniciada y completada no muestra «Deshacer inicio»; el servidor rechaza deshacer su inicio con 409 task_completed y la tarea sigue completada con su inicio, su fin y su duración | failed | Error: expect(received).toBe(expected) // Object.is equality |
| AC-04 | AC-04 si la tarea se completó en otra pestaña y se confirma «Deshacer inicio» con la lista vieja, el servidor lo rechaza, no se reintenta y se lee el aviso con la tarea sin cambios | failed | Error: expect(locator).toBeVisible() failed |
| AC-05 | AC-05 si el primer intento de deshacer falla (no hay conexión) y el siguiente funciona, se ve «Deshaciendo…» sin aceptar un segundo clic, y después la tarea sin iniciar, sin ningún aviso | failed | Error: expect(locator).toBeVisible() failed |
| AC-05 | AC-05 si el primer intento de deshacer falla (el servidor responde 503) y el siguiente funciona, se ve «Deshaciendo…» sin aceptar un segundo clic, y después la tarea sin iniciar, sin ningún aviso | failed | Error: expect(locator).toBeVisible() failed |
| AC-06 | AC-06 si los tres intentos de deshacer fallan (sin conexión en los tres), a 1 s y a 2 s, se lee «No se pudo deshacer el inicio. Intentar de nuevo.» con la tarea iniciada con su hora y «Deshacer inicio» disponible; al intentarlo otra vez el aviso desaparece y la tarea queda sin iniciar | failed | Error: expect(locator).toBeVisible() failed |
| AC-06 | AC-06 si los tres intentos de deshacer fallan (503 en los tres), a 1 s y a 2 s, se lee «No se pudo deshacer el inicio. Intentar de nuevo.» con la tarea iniciada con su hora y «Deshacer inicio» disponible; al intentarlo otra vez el aviso desaparece y la tarea queda sin iniciar | failed | Error: expect(locator).toBeVisible() failed |
| AC-06 | AC-06 si los tres intentos de deshacer fallan (503, sin conexión y 503), a 1 s y a 2 s, se lee «No se pudo deshacer el inicio. Intentar de nuevo.» con la tarea iniciada con su hora y «Deshacer inicio» disponible; al intentarlo otra vez el aviso desaparece y la tarea queda sin iniciar | failed | Error: expect(locator).toBeVisible() failed |
| AC-06 | AC-06 una respuesta que no es de red ni 5xx (404) muestra el aviso sin reintentar (D-05), con la tarea iniciada con su hora | failed | Error: expect(locator).toBeVisible() failed |
| AC-07 | AC-07 si el servidor deshizo el inicio pero la respuesta no llegó, el reintento deja la tarea sin iniciar y sin aviso, igual que al recargar | failed | Error: expect(locator).toBeVisible() failed |
| AC-07 | AC-07 deshacer el inicio de una tarea que ya no está iniciada responde 200 con la tarea como está y no cambia nada | failed | Error: expect(received).toBe(expected) // Object.is equality |
| AC-08 | AC-08 si la sesión venció, al confirmar «Deshacer inicio» se vuelve a la pantalla de entrar, sin reintentos, y al entrar de nuevo la tarea sigue iniciada con su hora | failed | Error: expect(locator).toBeVisible() failed |
| AC-08 | AC-08 deshacer el inicio sin sesión, con una cookie desconocida o con una sesión cerrada responde 401 unauthorized y no lo deshace | failed | Error: POST /unstart sin cookie |
| AC-09 | AC-09 en escritorio la lista con tareas iniciadas, también con una palabra de 500 letras, con el diálogo cerrado y abierto, se ve completa sin desplazamiento horizontal y sin incumplimientos WCAG 2.2 AA | failed | Error: expect(locator).toBeVisible() failed |
| AC-09 | AC-09 en escritorio se deshace un inicio solo con el teclado (Enter y Espacio) y el foco queda en «Iniciar» de esa tarea | failed | Error: expect(locator).toBeVisible() failed |
| AC-09 | AC-09 en un celular de 360 px la lista con tareas iniciadas, también con una palabra de 500 letras, con el diálogo cerrado y abierto, se ve completa sin desplazamiento horizontal y sin incumplimientos WCAG 2.2 AA | failed | Error: expect(locator).toBeVisible() failed |
| AC-09 | AC-09 en un celular de 360 px se deshace un inicio solo con el teclado (Enter y Espacio) y el foco queda en «Iniciar» de esa tarea | failed | Error: expect(locator).toBeVisible() failed |
| AC-10 | AC-10 con el diálogo abierto, si el dueño pulsa «Cancelar», se cierra sin pedir nada, la tarea sigue iniciada con su hora (también al recargar) y el foco vuelve a «Deshacer inicio» | failed | Error: expect(locator).toBeVisible() failed |
| AC-10 | AC-10 con el diálogo abierto, si el dueño pulsa Escape, se cierra sin pedir nada, la tarea sigue iniciada con su hora (también al recargar) y el foco vuelve a «Deshacer inicio» | failed | Error: expect(locator).toBeVisible() failed |
| AC-10 | AC-10 con el diálogo abierto, si el dueño pulsa Intro con el foco donde empieza («Cancelar»), se cierra sin pedir nada, la tarea sigue iniciada con su hora (también al recargar) y el foco vuelve a «Deshacer inicio» | failed | Error: expect(locator).toBeVisible() failed |

Traceability OK: 25 tests, all with a criterion from specs/US-027/US-027.md.
RED confirmed: the 25 tests of @US-027 ran and failed. Check above that each one fails for the expected reason.
```

Razones de los fallos, por grupo (todas las esperadas):

| Grupo | Pruebas | Resultado | Razón | ¿Esperada? |
|---|---|---|---|---|
| Pantalla | 19 (AC-01 pantalla, AC-02 pantalla, AC-03, AC-04 en pantalla, AC-05 ×2, AC-06 ×4, AC-07 pantalla, AC-08 pantalla, AC-09 ×4, AC-10 ×3) | falló | `element(s) not found`: no existe el botón «Deshacer inicio: …» en la tarea iniciada (`toBeVisible` o `toHaveText('Deshacer inicio')`). La tarea iniciada y su hora sí se ven (el punto de partida funciona) | Sí |
| API de `unstart` | 6 (AC-01 ×2, AC-02 API, AC-04 API, AC-07 API, AC-08 API) | falló | `Expected 200 / 409 / 401 / 405, Received 404`: la ruta `POST /api/tasks/{id}/unstart` no existe | Sí |

Dos observaciones: en AC-01 (404/405) los ids no válidos ya dan 404 hoy (la ruta no existe), así que ese tramo pasa por azar; la prueba falla en los 405 de los otros métodos, y la defensa real del 404 es de TASK-001. En AC-04 (API) el tramo «sin botón» también pasa hoy por ausencia; el ancla positiva (tarea completada, con su inicio, fin y duración) sí corre antes, y la prueba falla en el 409.

Las otras 248 pruebas (`--grep-invert "@US-027"`) pasan en verde con el código actual.

## Supuestos que necesitan una decisión

| # | Supuesto | Tipo | Propuesta |
|---|---|---|---|
| S-1 | **Foco tras un fallo.** El plan (contrato «Foco») dice que si falla, el foco va a «Deshacer inicio»; la historia no lo dice y ningún criterio lo pide, así que **no lo compruebo**. | visible (accesibilidad) | Agregar al AC-06 «y el foco queda en «Deshacer inicio»» (US-008 comprobó lo mismo con «Iniciar») y yo agrego la aserción; si no, queda como detalle libre del programador |
| S-2 | **Cuándo desaparece el aviso** al volver a intentar: la historia dice «al volver a pulsarlo»; puede ser al pulsar «Deshacer inicio» (abrir el diálogo) o al confirmar. La prueba solo exige que **no esté tras confirmar** («Deshaciendo…» como ancla). | visible | Mantener así (cubre las dos lecturas); si el humano quiere «al abrir el diálogo», se agrega al AC-06 |
| S-3 | **Cada reintento manual pasa otra vez por el diálogo** (D-02: la confirmación es parte de «volver a pulsarlo»); la prueba de AC-06 confirma el diálogo en el segundo intento. | visible | Confirmado por D-02 y el plan; avisar al humano solo si prefiere reintentar sin diálogo |
| S-4 | **Orden de los botones** «Deshacer inicio» → «Completar» → «Editar» (plan: «en el lugar de «Iniciar», antes de «Completar» y «Editar», D-07»), comprobado por los nombres accesibles en AC-01. | visible | Según D-07 y el contrato; si el humano veta D-07, cambia la aserción |
| S-5 | **Foco al abrir y al cerrar el diálogo** («Cancelar» al abrir; «Deshacer inicio» al cerrar con «Cancelar», Escape o Intro) y **un clic sobre «Deshaciendo…» no abre un segundo diálogo**: vienen de la historia (D-08, AC-10) y del contrato. | visible | Sin cambios |
| S-6 | **409 en pantalla** (tarea completada en otra pestaña): la historia no describe lo que se ve; la prueba aplica el contrato («un 409 u otra respuesta que no se reintenta» → aviso, tarea sigue iniciada, un solo intento) y la etiqueta AC-04. | visible | Agregar a AC-04 o AC-06 una frase («si el servidor la rechaza, se lee el aviso»); si no, queda cubierto solo por el contrato |
| S-7 | **El diálogo se localiza por `getByRole('dialog', { name: '¿Deshacer el inicio?' })`**, con `h2`, el texto «Se perderá la hora de inicio.» y exactamente dos botones, «Cancelar» y «Deshacer inicio» (este último sin `: <texto>`), tal como lo fija el contrato. | internal | Sin cambios |
| S-8 | **Hora de inicio anterior** (AC-02): se fija con `task.started_at` en la base de la prueba (`OLD_START`), no con la respuesta del servidor; la hora nueva debe ser distinta y cercana a «ahora» (±10 min, como US-008). | internal | Sin cambios |
| S-9 | **Reloj simulado** en las pruebas de reintentos (AC-04 en pantalla, 05, 06, 07, 08): `installClock` antes de abrir y `pauseClock` con la lista a la vista; en las de AC-01, 02, 03, 09 y 10 el reloj corre en tiempo real porque no esperan nada. | internal | Sin cambios |
| S-10 | **Mover los cuatro ayudantes de US-008 a `support/start.ts`** (`struct:`) en vez de copiarlos: `ci/aes-guard.sh --helpers` rechaza una copia. El orquestador revisa el diff de `us-008.spec.ts` línea por línea (solo importaciones y 31 líneas eliminadas). | internal | Aprobar el movimiento |
| S-11 | **Sin criterio, sin prueba:** «Se oculta mientras la tarea está en edición» y «Un solo diálogo a la vez» (contrato) no son criterios y ninguna prueba los comprueba. | visible (menor) | Si importan, proponer criterios nuevos; mientras tanto los cubre la nota de TASK-002 |
