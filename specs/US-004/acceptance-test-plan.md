# Plan de pruebas de aceptación — US-004

[Para los agentes (03 §1.2). Se elimina en el cierre.]

- **Historia:** [US-004](US-004.md) · **Contrato:** [plan.md](plan.md)
- **Pruebas:** `tests/acceptance/tests/us-004.spec.ts` (25 pruebas, todas con `@US-004` y `@US-004-AC-NN`)
- **Ayudantes nuevos:** `tests/acceptance/support/tasks.ts` (campo, botón, lista, avisos, creación por API, interceptor de `/api/tasks` por método) y `expectNoWcagViolations` en `support/screen.ts`.
- **Cambio en el soporte compartido (a un commit `struct:` aparte):** `logoutButton` estaba definido solo en `us-003.spec.ts`; ahora se mueve a `support/session.ts` y las dos suites lo importan. Es la única línea tocada de una prueba de otro elemento (se quitó la función local y se agregó el import); el comportamiento no cambia y `@US-003` sigue en verde (15 de 15).

Cada prueba crea su cuenta, parte de una base propia (el fixture arranca un servidor por prueba) y encuentra sus tareas por un texto único (`uniqueText`); no compara totales. Las ausencias se comprueban después de un ancla positiva.

## Pruebas por criterio

| Criterio | Pruebas |
|---|---|
| AC-01 | Al iniciar sesión: campo «Nueva tarea» vacío y botón «Agregar tarea», más lo de US-002/US-003 (usuario, «Cerrar sesión», línea de conexión). Al abrir con la sesión iniciada y tareas guardadas (recarga): campo vacío |
| AC-02 | Agregar: primera de la lista, campo vacío y con el foco, 201 con el texto; doble clic con la respuesta de `POST` retenida: una sola vez en pantalla, al recargar y en el servidor |
| AC-03 | Tres tareas por la pantalla; mismas tareas, la más reciente arriba, al recargar, al cerrar sesión y volver a entrar y desde otro contexto. API: `GET` entrega `{id, text}` en orden |
| AC-04 | Enter escribe línea nueva y no agrega (el campo conserva el texto crudo, el servidor no tiene la tarea); al agregar se ve en dos líneas y sin blancos de los extremos. API: `\r\n` y `\r` pasan a `\n` y se quitan los blancos Unicode (NBSP, U+2003) de los extremos |
| AC-05 | Campo vacío y campo con solo blancos y líneas en blanco: mensaje, `aria-invalid`, descripción accesible, foco, nada agregado; el mensaje desaparece al agregar una válida. API: 400 `validation_failed` con `fields.text = "required"` |
| AC-06 | 500 caracteres se agrega completo; 501 no se agrega, mensaje, el campo conserva los 501 y quitando uno se agrega. API: 500 y 501 contados en caracteres (ñ y emoji), 400 con `fields.text = "length"` |
| AC-07 | Dos pruebas (500 y conexión abortada): aviso `role="alert"`, foco en el botón, texto en el campo, tarea ausente en la lista y en otra página de la misma sesión; al dejar pasar, el aviso desaparece y se agrega una vez (también al recargar) |
| AC-08 | Dos pestañas del mismo contexto: se cierra sesión en una, se pulsa «Agregar tarea» en la otra: «Iniciar sesión» con foco en «Usuario», sin tareas, campo ni avisos; al entrar el texto sigue en el campo, sin agregarse, y se agrega al pulsar |
| AC-09 | Sin sesión: pantalla de «Iniciar sesión» sin tareas ni campo. API: `GET` y `POST` (con tres cuerpos distintos, incluso inválidos) sin cookie, con cookie desconocida y con sesión cerrada → 401 `unauthorized`, sin `Set-Cookie`, y no se creó nada. «Cerrar sesión» con un texto sin agregar: al volver a entrar, el campo está vacío |
| AC-10 | Dos pruebas (500 y conexión abortada al `GET`): aviso «No se pudieron cargar las tareas.», «Reintentar», se puede agregar (201); al reintentar con el servidor disponible desaparecen aviso y botón, se ven todas las tareas y el foco queda en el encabezado «Tareas» |
| AC-11 | Escritorio y 360 px: axe WCAG 2.2 AA y sin desplazamiento horizontal en cuatro estados (lista, error en el campo, aviso al agregar, aviso al cargar); a 360 px con una palabra de 500 letras en la lista y en el campo. Teclado: Tab al campo, escribir, Tab al botón, Enter |

## Pruebas de caracterización

Ninguna. Todo lo de US-004 es nuevo. (Lo que no cambia —línea de conexión, «Cerrar sesión», el foco al recargar— se vuelve a comprobar dentro de AC-01 y lo sigue protegiendo `@US-003`.)

## Casos negativos y de borde cubiertos

Vacío y solo blancos (incluido U+3000 y NBSP); 500 y 501 caracteres (con ñ y emoji, que ocupan más de un byte o dos unidades UTF-16); Enter dentro del texto; doble clic; fallo 500 y conexión abortada al agregar y al cargar; sesión cerrada en otra pestaña; cookie ausente, desconocida y de sesión cerrada; palabra de 500 letras a 360 px.

## No cubierto por estas pruebas (no tiene criterio en la historia)

El contrato de `plan.md` fija además: `400 invalid_body` (cuerpo que no es JSON, sin `text` o de otro tipo), `503 database_unavailable`, `405`/`404` uniformes y el tratamiento de un 201 con cuerpo inesperado. Ningún criterio los nombra, así que no escribí pruebas de aceptación (regla: toda prueba nace de un criterio). Corresponden a las pruebas técnicas de TASK-001. Si el humano los quiere en aceptación, hay que agregarlos como criterio.

## Estado RED confirmado

Contra el código actual (`8e18aea`), con `AES_RED=1 AES_EXPECT_TIMEOUT=3000`. Las 25 pruebas corren y fallan. Los motivos:

- **Pruebas de pantalla (19):** no existe el elemento «Nueva tarea» (`getByRole('textbox', { name: 'Nueva tarea' })`, «element(s) not found»), que es el ancla común de `enterApp`. Es el motivo esperado.
- **Pruebas que crean tareas por la API (6: la de API de AC-03, AC-04, AC-05 y AC-06, y las dos de AC-09 que antes guardan una tarea):** `POST /api/tasks` responde **404** en vez de **201** (la ruta no existe). Es el motivo esperado.
- Ninguna falla por un error de la prueba (compilación, tiempo de espera del servidor o selector mal escrito).

Salida literal de `node ci/red-check.mjs "$TEMP/red.json" US-004 0 specs/US-004/US-004.md`:

```
Item: @US-004 | tests found: 25 | run: 25
  - [failed] AC-01 al iniciar sesión se ve el campo «Nueva tarea», vacío, y el botón «Agregar tarea»  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-01 al abrir la app con la sesión iniciada y tareas guardadas el campo «Nueva tarea» está vacío y el botón «Agregar tarea» a la vista  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-02 al escribir un texto y pulsar «Agregar tarea» la tarea aparece la primera de la lista y el campo queda vacío y con el cursor  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-02 aunque se pulse «Agregar tarea» dos veces seguidas con la respuesta retenida, la tarea aparece y se guarda una sola vez  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-03 las mismas tareas, la más reciente arriba, al recargar, al cerrar sesión y volver a entrar y desde otro navegador  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-03 la API entrega las tareas guardadas con su id y su texto, la más reciente primero  →  Error: la prueba necesita la tarea «AC-03 api primera e65e3786» creada
  - [failed] AC-04 Enter escribe una línea nueva y no agrega la tarea; con «Agregar tarea» se ve con sus dos líneas y sin los blancos de los extremos  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-04 el servidor guarda el texto con los saltos de línea normalizados y sin los blancos Unicode de los extremos  →  Error: expect(received).toBe(expected) // Object.is equality
  - [failed] AC-05 con el campo vacío no se agrega nada, se ve «Escribir el texto de la tarea.» y el cursor queda en el campo; el mensaje desaparece al agregar una tarea válida  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-05 con solo espacios o líneas en blanco no se agrega nada y se ve «Escribir el texto de la tarea.» con el cursor en el campo  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-05 el servidor rechaza con 400 validation_failed un texto vacío o de solo blancos y no guarda nada  →  Error: la prueba necesita la tarea «AC-05 api ancla 4a18123b» creada
  - [failed] AC-06 con 500 caracteres la tarea se agrega completa  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-06 con 501 caracteres no se agrega, se ve «El texto de la tarea no puede pasar de 500 caracteres.» y el texto sigue entero en el campo  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-06 el servidor guarda 500 caracteres y rechaza con 400 validation_failed 501, contados como caracteres y no como bytes  →  Error: expect(received).toBe(expected) // Object.is equality
  - [failed] AC-07 si el servidor responde con un error al agregar, la tarea no aparece, el texto sigue en el campo y se ve «No se pudo agregar la tarea. Intentar de nuevo.»; al volver a pulsar con el servidor disponible se agrega una vez  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-07 si no hay conexión al agregar, la tarea no aparece, el texto sigue en el campo y se ve «No se pudo agregar la tarea. Intentar de nuevo.»; al volver a pulsar con el servidor disponible se agrega una vez  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-08 si la sesión se cerró en otra pestaña, al agregar se ve «Iniciar sesión» y no las tareas; al entrar de nuevo el texto sigue en el campo, sin agregarse  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-09 quien abre la app sin sesión ve «Iniciar sesión» y ninguna tarea ni el campo para crear una  →  Error: la prueba necesita la tarea «AC-09 guardada f8e958a7» creada
  - [failed] AC-09 pedir o crear tareas directamente al servidor sin sesión, con una cookie desconocida o con una sesión cerrada da 401 unauthorized y no crea nada  →  Error: la prueba necesita la tarea «AC-09 guardada 88a1ed03» creada
  - [failed] AC-09 al pulsar «Cerrar sesión» con un texto sin agregar, el texto se descarta: al volver a entrar el campo está vacío y no se agregó nada  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-10 si el servidor responde con un error al cargar las tareas, se ve «No se pudieron cargar las tareas.» con «Reintentar», se puede agregar y al reintentar se ven todas  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-10 si no hay conexión al cargar las tareas, se ve «No se pudieron cargar las tareas.» con «Reintentar», se puede agregar y al reintentar se ven todas  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-11 en escritorio la pantalla de tareas, con la lista, con un error en el campo y con cada aviso, no tiene incumplimientos WCAG 2.2 AA  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-11 en un celular de 360 px la pantalla de tareas, también con una palabra de 500 letras, se ve completa sin desplazamiento horizontal y sin incumplimientos WCAG 2.2 AA  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-11 se puede agregar una tarea solo con el teclado: Tab al campo, escribir, Tab al botón y Enter  →  Error: expect(locator).toBeVisible() failed

| Criterion | Test | Result against the base | First line of the failure |
|---|---|---|---|
| AC-01 | AC-01 al iniciar sesión se ve el campo «Nueva tarea», vacío, y el botón «Agregar tarea» | failed | Error: expect(locator).toBeVisible() failed |
| AC-01 | AC-01 al abrir la app con la sesión iniciada y tareas guardadas el campo «Nueva tarea» está vacío y el botón «Agregar tarea» a la vista | failed | Error: expect(locator).toBeVisible() failed |
| AC-02 | AC-02 al escribir un texto y pulsar «Agregar tarea» la tarea aparece la primera de la lista y el campo queda vacío y con el cursor | failed | Error: expect(locator).toBeVisible() failed |
| AC-02 | AC-02 aunque se pulse «Agregar tarea» dos veces seguidas con la respuesta retenida, la tarea aparece y se guarda una sola vez | failed | Error: expect(locator).toBeVisible() failed |
| AC-03 | AC-03 las mismas tareas, la más reciente arriba, al recargar, al cerrar sesión y volver a entrar y desde otro navegador | failed | Error: expect(locator).toBeVisible() failed |
| AC-03 | AC-03 la API entrega las tareas guardadas con su id y su texto, la más reciente primero | failed | Error: la prueba necesita la tarea «AC-03 api primera e65e3786» creada |
| AC-04 | AC-04 Enter escribe una línea nueva y no agrega la tarea; con «Agregar tarea» se ve con sus dos líneas y sin los blancos de los extremos | failed | Error: expect(locator).toBeVisible() failed |
| AC-04 | AC-04 el servidor guarda el texto con los saltos de línea normalizados y sin los blancos Unicode de los extremos | failed | Error: expect(received).toBe(expected) // Object.is equality |
| AC-05 | AC-05 con el campo vacío no se agrega nada, se ve «Escribir el texto de la tarea.» y el cursor queda en el campo; el mensaje desaparece al agregar una tarea válida | failed | Error: expect(locator).toBeVisible() failed |
| AC-05 | AC-05 con solo espacios o líneas en blanco no se agrega nada y se ve «Escribir el texto de la tarea.» con el cursor en el campo | failed | Error: expect(locator).toBeVisible() failed |
| AC-05 | AC-05 el servidor rechaza con 400 validation_failed un texto vacío o de solo blancos y no guarda nada | failed | Error: la prueba necesita la tarea «AC-05 api ancla 4a18123b» creada |
| AC-06 | AC-06 con 500 caracteres la tarea se agrega completa | failed | Error: expect(locator).toBeVisible() failed |
| AC-06 | AC-06 con 501 caracteres no se agrega, se ve «El texto de la tarea no puede pasar de 500 caracteres.» y el texto sigue entero en el campo | failed | Error: expect(locator).toBeVisible() failed |
| AC-06 | AC-06 el servidor guarda 500 caracteres y rechaza con 400 validation_failed 501, contados como caracteres y no como bytes | failed | Error: expect(received).toBe(expected) // Object.is equality |
| AC-07 | AC-07 si el servidor responde con un error al agregar, la tarea no aparece, el texto sigue en el campo y se ve «No se pudo agregar la tarea. Intentar de nuevo.»; al volver a pulsar con el servidor disponible se agrega una vez | failed | Error: expect(locator).toBeVisible() failed |
| AC-07 | AC-07 si no hay conexión al agregar, la tarea no aparece, el texto sigue en el campo y se ve «No se pudo agregar la tarea. Intentar de nuevo.»; al volver a pulsar con el servidor disponible se agrega una vez | failed | Error: expect(locator).toBeVisible() failed |
| AC-08 | AC-08 si la sesión se cerró en otra pestaña, al agregar se ve «Iniciar sesión» y no las tareas; al entrar de nuevo el texto sigue en el campo, sin agregarse | failed | Error: expect(locator).toBeVisible() failed |
| AC-09 | AC-09 quien abre la app sin sesión ve «Iniciar sesión» y ninguna tarea ni el campo para crear una | failed | Error: la prueba necesita la tarea «AC-09 guardada f8e958a7» creada |
| AC-09 | AC-09 pedir o crear tareas directamente al servidor sin sesión, con una cookie desconocida o con una sesión cerrada da 401 unauthorized y no crea nada | failed | Error: la prueba necesita la tarea «AC-09 guardada 88a1ed03» creada |
| AC-09 | AC-09 al pulsar «Cerrar sesión» con un texto sin agregar, el texto se descarta: al volver a entrar el campo está vacío y no se agregó nada | failed | Error: expect(locator).toBeVisible() failed |
| AC-10 | AC-10 si el servidor responde con un error al cargar las tareas, se ve «No se pudieron cargar las tareas.» con «Reintentar», se puede agregar y al reintentar se ven todas | failed | Error: expect(locator).toBeVisible() failed |
| AC-10 | AC-10 si no hay conexión al cargar las tareas, se ve «No se pudieron cargar las tareas.» con «Reintentar», se puede agregar y al reintentar se ven todas | failed | Error: expect(locator).toBeVisible() failed |
| AC-11 | AC-11 en escritorio la pantalla de tareas, con la lista, con un error en el campo y con cada aviso, no tiene incumplimientos WCAG 2.2 AA | failed | Error: expect(locator).toBeVisible() failed |
| AC-11 | AC-11 en un celular de 360 px la pantalla de tareas, también con una palabra de 500 letras, se ve completa sin desplazamiento horizontal y sin incumplimientos WCAG 2.2 AA | failed | Error: expect(locator).toBeVisible() failed |
| AC-11 | AC-11 se puede agregar una tarea solo con el teclado: Tab al campo, escribir, Tab al botón y Enter | failed | Error: expect(locator).toBeVisible() failed |

Traceability OK: 25 tests, all with a criterion from specs/US-004/US-004.md.
RED confirmed: the 25 tests of @US-004 ran and failed. Check above that each one fails for the expected reason.
```

Regresión: `npm --prefix tests/acceptance test -- --grep "@US-003(?![\w-])"` → 15 de 15 en verde después de mover `logoutButton`.

## Supuestos que necesitan una decisión

| # | Supuesto | Tipo | Opción propuesta |
|---|---|---|---|
| S-1 | «500 caracteres» se cuenta en puntos de código, no en bytes ni en unidades UTF-16 (`plan.md` lo dice así). La prueba de API usa 500 «ñ» y 500 emoji (😀) como aceptados y 501 como rechazados. La pantalla no se prueba con emoji | visible | Mantener el conteo por puntos de código, tal como está en el contrato. Si el humano prefiere otro, cambia la prueba |
| S-2 | El límite de 500 se aplica **después** de quitar los blancos de los extremos (el contrato dice «antes de guardar» se normaliza). No hay prueba de un texto de 500 más blancos: el orden no está en un criterio | visible | Dejarlo sin prueba, o agregar un criterio. Propuesta: el orden del contrato (recortar y luego contar) |
| S-3 | Con la lista vacía **no se afirma nada del encabezado «Tareas»** ni de la ausencia de la lista (US-005 define el estado vacío). El encabezado solo se exige, con tareas, como destino del foco tras «Reintentar» (AC-10) | visible | Dejarlo como está; US-005 lo fija |
| S-4 | Si las tareas no se cargan y el dueño agrega una, la prueba solo exige que se guarde (201) y que el campo quede vacío; no dice qué se ve en la lista en ese momento ni si el aviso sigue visible. Después de «Reintentar» exige las tres tareas (la nueva primero) | visible | Dejarlo abierto (D-06 solo dice «se puede seguir anotando»). Si el humano quiere que la nueva se vea en la lista de inmediato, es un criterio nuevo |
| S-5 | AC-08: tras el 401 se exige «Iniciar sesión» con el foco en «Usuario» y sin avisos (esto sale de `plan.md`, no de la historia, que solo dice «ve “Iniciar sesión” y ya no ve las tareas») | visible | Mantener; es lo que dice el contrato |
| S-6 | AC-02, doble clic: el segundo clic se intenta con `force` y su fallo se ignora (si el botón ya no admite clics, no pasa nada). Se espera 300 ms con la respuesta retenida antes de soltarla, para dar tiempo a un segundo `POST`. El resultado exigido es el observable: una sola tarea en pantalla, al recargar y en `GET /api/tasks` | interna | Mantener. Es una espera acotada, no una condición de la que dependa el resultado |
| S-7 | Un texto de varias líneas «se ve con sus líneas» se comprueba con el `innerText` del elemento (líneas no vacías, en orden y sin blancos en los extremos); no se fija si el programador usa `white-space: pre-wrap`, `<br>` o párrafos | interna | Mantener |
| S-8 | Las ausencias de AC-08 y AC-09 («no ve las tareas») se comprueban con `listitem`, la lista, el campo y el texto de la tarea; la lista sin tareas no existe (contrato) | interna | Mantener |
| S-9 | «Otro navegador» (AC-03) es otro `BrowserContext`; «otra pestaña» (AC-07, AC-08) es otra página del mismo contexto (así lo dice `plan.md`) | interna | Mantener |
| S-10 | En AC-11 se comprueba «sin desplazamiento horizontal» también en escritorio (el ayudante compartido sirve igual); la historia lo pide en ambos | interna | Mantener |
| S-11 | La pantalla se prueba sin el servidor real para los fallos de agregar y cargar: se intercepta `/api/tasks` por método con 500 y con la conexión abortada (`connectionrefused`), como pide el contrato. No se prueba un 201 con cuerpo inesperado ni un 200 con cuerpo inesperado | interna | Mantener; el contrato los menciona pero ningún criterio los nombra |
| S-12 | Estas pruebas no se han visto en verde, porque aún no hay implementación. Si alguna falla por un detalle del contrato (por ejemplo, el foco en el campo tras agregar, o el orden de Tab) lo marcará el programador en su primera corrida | interna | El programador reporta, sin cambiar la prueba por su cuenta |
