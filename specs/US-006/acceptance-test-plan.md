# Plan de pruebas de aceptación — US-006

[Para los agentes (03 §1.2). Se elimina en el cierre.]

- **Historia:** [US-006](US-006.md) · **Contrato:** [plan.md](plan.md)
- **Pruebas:** `tests/acceptance/tests/us-006.spec.ts` (27 pruebas). Ayudantes nuevos: `tests/acceptance/support/edit.ts` (botones y campo de la edición, `PATCH`, fallo del `PATCH`, anuncio «Tarea guardada») y `closeSessionInOtherTab` en `support/session.ts`.
- Las pruebas hablan solo con el contrato: `PATCH /api/tasks/{id}` y, dentro de cada `listitem` de la lista «Tareas», el botón «Editar», el campo «Texto de la tarea» y los botones «Guardar» y «Cancelar». Cada una crea su cuenta y sus tareas con un texto único y no compara totales. Una tarea en edición tiene su texto en el campo y no como contenido, así que se la encuentra por su posición en la lista (la más reciente arriba).

## Pruebas por criterio

| Criterio | Pruebas |
|---|---|
| AC-01 | Cada tarea tiene «Editar»; al pulsarlo, campo con el texto actual (de varias líneas), «Guardar» y «Cancelar», y la fecha sigue a la vista. Editar la del medio: mismo lugar, misma fecha (`datetime` y texto de `<time>`), mismo `id`, las demás sin cambios; igual al recargar y desde otro navegador. Editar la de arriba y la de abajo. API: 200 con `{id,text,createdAt}` exactos, ignora `id`, `createdAt` y otros campos del cuerpo; `GET` en el mismo orden |
| AC-02 | Varias líneas, emojis y blancos (y líneas en blanco) en los extremos: se guarda con sus líneas y sin los extremos, también al recargar y al volver a editar. 500 caracteres exactos. API: saltos `\r\n`/`\r` normalizados, blancos de los extremos, 500 `ñ` y 500 emojis (caracteres, no bytes) |
| AC-03 | Vacío, solo blancos y 501 caracteres (una prueba por caso): aviso de la regla (`aria-invalid`, descripción accesible, foco en el campo), campo abierto con lo escrito, **ningún `PATCH`**, la otra tarea intacta, al recargar el texto anterior; al corregir se guarda y el aviso desaparece. API: 400 `validation_failed` con `fields.text` = `required` o `length` y nada cambia |
| AC-04 | «Cancelar»; Escape en el campo; guardar sin tocar y guardar con blancos de más en los extremos (cierra sin `PATCH`). Al volver a editar, el campo trae el texto guardado y no el descartado. API: guardar el mismo texto es 200 y no cambia nada |
| AC-05 | `PATCH` con 500 y sin conexión: `role="alert"` dentro del `listitem` con «No se pudo guardar la tarea. Intentar de nuevo.», campo abierto con lo escrito (dos líneas), un solo aviso en la pantalla, otra tarea sin aviso, nada guardado en el servidor; al quitar el fallo y volver a guardar, el aviso desaparece y se ve el texto nuevo |
| AC-06 | Sesión vencida (cerrada desde otra pestaña): al guardar, pantalla de inicio de sesión sin tareas ni campo ni aviso y lo escrito no está en `localStorage`, `sessionStorage` ni cookies; al volver a entrar, la tarea sigue en edición con lo escrito, el servidor sigue con el texto anterior y se guarda. Con dos tareas en edición se conservan las dos. «Cerrar sesión» descarta lo escrito. API: `PATCH` sin cookie, con cookie desconocida o con sesión cerrada da 401 `unauthorized` (cualquier cuerpo, también para un `id` que no existe) y no cambia nada |
| AC-07 | Dos en edición, guardar una y cancelar la otra (y a la inversa): cada una como se pidió, lo escrito en la que sigue abierta se mantiene hasta que se guarda o se cancela, la tercera no se toca |
| AC-08 | Solo con el teclado: Tab a «Editar», Enter, foco en el campo; «Guardar», foco en ese «Editar» y se anuncia «Tarea guardada» (región `aria-live="polite"` sin `role`; sigue habiendo un solo `status`); otra tarea: «Cancelar», foco en su «Editar». Escape, foco en «Editar» |
| AC-09 | Escritorio y 360 px (con una palabra de 500 letras): axe WCAG 2.2 AA, sin desplazamiento horizontal y campo, «Guardar» y «Cancelar» enteros dentro del ancho, en cada estado: una y dos tareas en edición, sin aviso, con aviso de texto vacío, con aviso de más de 500 y con el aviso de que no se pudo guardar |

## Pruebas de caracterización

Ninguna: todas las pruebas fallan hoy (el contrato de edición no existe). Lo que ya hace el código (agregar, listar, la fecha) lo cubren las suites de US-004 y US-005.

## Casos negativos y de frontera

Vacío, solo blancos (incluido el espacio ideográfico, por la API) y 501 caracteres; 500 exactos (`ñ`, emojis y texto con marca); guardar el mismo texto; guardar con blancos de más en los extremos; fallo 500 y sin conexión; sesión vencida y «Cerrar sesión»; 401 sin cookie, con cookie desconocida y con sesión cerrada; dos tareas en edición; una palabra de 500 letras en 360 px.

## Regresión de elementos aceptados

No se tocó ninguna prueba de otro elemento. Se cambió un ayudante compartido, `readItems` en `support/tasks.ts` (lo usan `taskTextOf`, `expectTaskTexts`, `expectItemText` y `visibleLines`): ahora lee siempre una copia del `listitem` sin `<time>` (solo sin `withDate`), sin botones y sin regiones `aria-live`. Así el botón «Editar» y el anuncio oculto no cuentan como parte del texto de la tarea, y las suites de US-004 y US-005 siguen comprobando lo mismo. Verde antes y después: `--grep "@US-004|@US-005"` da 49 pruebas verdes contra el código actual. Lo nuevo (el botón, el campo, los avisos) se comprueba solo en `us-006.spec.ts`.

## Confirmed RED

Contra el código actual (`8c842ae`), con `AES_RED=1 AES_EXPECT_TIMEOUT=3000`:

```
Item: @US-006 | tests found: 27 | run: 27

| Criterion | Test | Result against the base | First line of the failure |
|---|---|---|---|
| AC-01 | AC-01 cada tarea tiene un botón «Editar»; al pulsarlo el texto pasa a un campo con el texto actual y aparecen «Guardar» y «Cancelar» | failed | Error: expect(locator).toBeVisible() failed |
| AC-01 | AC-01 al cambiar el texto y pulsar «Guardar» se ve esa tarea con el texto nuevo, en el mismo lugar y con la misma fecha, las demás sin cambios, y el texto nuevo sigue al recargar y desde otro navegador | failed | Error: expect(locator).toBeVisible() failed |
| AC-01 | AC-01 se puede editar la tarea de más arriba y la de más abajo; solo cambia la editada | failed | Error: expect(locator).toBeVisible() failed |
| AC-01 | AC-01 el servidor responde 200 con id, texto y fecha de creación de la tarea (ignora lo demás del cuerpo) y la lista entrega el texto nuevo en el mismo orden | failed | Error: expect(received).toBe(expected) // Object.is equality |
| AC-02 | AC-02 un texto de varias líneas, con emojis y con blancos al principio y al final, se guarda con sus líneas y sin los blancos de los extremos | failed | Error: expect(locator).toBeVisible() failed |
| AC-02 | AC-02 un texto de 500 caracteres exactos se guarda completo, sin cortar nada | failed | Error: expect(locator).toBeVisible() failed |
| AC-02 | AC-02 el servidor guarda el texto con los saltos de línea normalizados y sin los blancos Unicode de los extremos, y acepta 500 caracteres contados como caracteres y no como bytes | failed | Error: expect(received).toBe(expected) // Object.is equality |
| AC-03 | AC-03 el texto vacío no se guarda: se lee «Escribir el texto de la tarea.», el campo sigue abierto con lo escrito y al recargar se ve el texto anterior | failed | Error: expect(locator).toBeVisible() failed |
| AC-03 | AC-03 el texto solo con blancos no se guarda: se lee «Escribir el texto de la tarea.», el campo sigue abierto con lo escrito y al recargar se ve el texto anterior | failed | Error: expect(locator).toBeVisible() failed |
| AC-03 | AC-03 el texto con más de 500 caracteres no se guarda: se lee «El texto de la tarea no puede pasar de 500 caracteres.», el campo sigue abierto con lo escrito y al recargar se ve el texto anterior | failed | Error: expect(locator).toBeVisible() failed |
| AC-03 | AC-03 el servidor rechaza con 400 validation_failed un texto vacío, de solo blancos o de más de 500 caracteres y no cambia nada | failed | Error: "" |
| AC-04 | AC-04 «Cancelar» con el texto cambiado vuelve al texto guardado, sin el campo, y al recargar se ve el mismo texto | failed | Error: expect(locator).toBeVisible() failed |
| AC-04 | AC-04 la tecla Escape en el campo vuelve al texto guardado, sin el campo, y al recargar se ve el mismo texto | failed | Error: expect(locator).toBeVisible() failed |
| AC-04 | AC-04 guardar sin haber cambiado el texto cierra la edición y no cambia nada, tampoco al agregar solo blancos en los extremos | failed | Error: expect(locator).toBeVisible() failed |
| AC-04 | AC-04 el servidor acepta guardar el mismo texto (200) y la tarea queda igual | failed | Error: expect(received).toBe(expected) // Object.is equality |
| AC-05 | AC-05 si el servidor responde con un error al guardar, se lee «No se pudo guardar la tarea. Intentar de nuevo.» con el campo abierto y lo escrito intacto; al volver a guardar con el servidor disponible el aviso desaparece y se ve el texto nuevo | failed | Error: expect(locator).toBeVisible() failed |
| AC-05 | AC-05 si no hay conexión al guardar, se lee «No se pudo guardar la tarea. Intentar de nuevo.» con el campo abierto y lo escrito intacto; al volver a guardar con el servidor disponible el aviso desaparece y se ve el texto nuevo | failed | Error: expect(locator).toBeVisible() failed |
| AC-06 | AC-06 si la sesión venció, al guardar se ve «Iniciar sesión» y no las tareas; al volver a entrar la tarea sigue en edición con lo escrito y se guarda | failed | Error: expect(locator).toBeVisible() failed |
| AC-06 | AC-06 con dos tareas en edición y la sesión vencida, al volver a entrar las dos siguen en edición con lo escrito en cada una | failed | Error: expect(locator).toBeVisible() failed |
| AC-06 | AC-06 «Cerrar sesión» con una tarea en edición descarta lo escrito: al volver a entrar la tarea se ve con su texto guardado, sin el campo | failed | Error: expect(locator).toBeVisible() failed |
| AC-06 | AC-06 editar directamente en el servidor sin sesión, con una cookie desconocida o con una sesión cerrada da 401 unauthorized y no cambia nada | failed | Error: PATCH sin cookie {"text":"no debe guardarse"} |
| AC-07 | AC-07 con dos tareas en edición, guardar una y cancelar la otra deja cada una como se pidió, y lo escrito en la segunda se mantiene hasta que la cancela | failed | Error: expect(locator).toBeVisible() failed |
| AC-07 | AC-07 con dos tareas en edición, cancelar una y guardar la otra: lo escrito en la que sigue abierta se mantiene hasta que se guarda | failed | Error: expect(locator).toBeVisible() failed |
| AC-08 | AC-08 solo con el teclado: «Editar» lleva el foco al campo, «Guardar» lo devuelve a «Editar» y anuncia «Tarea guardada»; «Cancelar» lo devuelve a su «Editar» | failed | Error: expect(locator).toBeVisible() failed |
| AC-08 | AC-08 la tecla Escape en el campo devuelve el foco al «Editar» de esa tarea | failed | Error: expect(locator).toBeVisible() failed |
| AC-09 | AC-09 en escritorio la lista con una tarea en edición, con cada aviso y sin él, no tiene incumplimientos WCAG 2.2 AA ni desplazamiento horizontal | failed | Error: expect(locator).toBeVisible() failed |
| AC-09 | AC-09 en un celular de 360 px la lista con una tarea en edición, también con una palabra de 500 letras, con cada aviso y sin él, se ve completa sin desplazamiento horizontal y sin incumplimientos WCAG 2.2 AA | failed | Error: expect(locator).toBeVisible() failed |

Traceability OK: 27 tests, all with a criterion from specs/US-006/US-006.md.
RED confirmed: the 27 tests of @US-006 ran and failed. Check above that each one fails for the expected reason.
```

Motivo de cada fallo, el esperado: las pruebas de pantalla no encuentran el botón «Editar» (`expect(locator).toBeVisible() failed`, elemento no encontrado: todavía no existe) y las de la API reciben **404** en lugar de 200, 400 o 401 (`PATCH /api/tasks/{id}` no existe). Ninguna falla por un error de la propia prueba.

## Supuestos que necesitan una decisión

| # | Supuesto | Tipo | Propuesta |
|---|---|---|---|
| 1 | Guardar con el texto igual al guardado **salvo blancos en los extremos** también cierra la edición sin cambios (el contrato dice «texto normalizado igual», la historia solo dice «sin haber cambiado el texto»). La prueba exige que no haya `PATCH` | **visible** (comportamiento) | Aceptar: es lo que dice el plan técnico y el resultado visible es el mismo |
| 2 | Al volver a pulsar «Editar» tras «Cancelar», el campo trae el texto guardado y no el descartado (la historia dice «vuelve al texto guardado») | **visible** (comportamiento) | Aceptar |
| 3 | Un texto con una línea en blanco **en medio** la conserva al guardar (solo se normalizan los extremos y los saltos de línea, como en US-004). Lo comprueba AC-02 | **visible** (datos) | Aceptar |
| 4 | Con dos tareas en edición y la sesión vencida, al volver a entrar **las dos** siguen en edición con lo escrito en cada una (contrato: «cada tarea en edición») | **visible** (comportamiento) | Aceptar |
| 5 | Sin criterio y sin prueba de aceptación: `404 not_found` (id inexistente o no entero positivo) y `400 invalid_body` del `PATCH` no se ven en pantalla. Solo el 401 se prueba (en AC-06) | **interno** (cobertura) | Dejarlos a las pruebas técnicas del servidor de TASK-001; si el humano los quiere como criterio, agregar un AC |
| 6 | Una tarea en edición se encuentra por su posición en la lista (su texto está en el campo y no como contenido); las pruebas solo crean tareas antes de editar, así que el orden no cambia | **interno** (selector) | Aceptar |
| 7 | La sesión vencida se provoca cerrándola desde otra pestaña, como en US-004 AC-08 (el contrato admite también borrarla en la base) | **interno** (cómo se provoca) | Aceptar |
| 8 | El anuncio «Tarea guardada» se detecta con un `MutationObserver` que anota cualquier momento en que una región con `aria-live="polite"` pasa a contener ese texto, y exige que esa región no tenga `role`; así no depende de cuánto dure el texto en pantalla. Asume que el atributo `aria-live="polite"` está escrito en la región (como dice el contrato) | **interno** (cómo se observa) | Aceptar |
| 9 | «Sin llamar al servidor» / «sin `PATCH`» se comprueba contando las peticiones `PATCH` de la pantalla, después de un ancla positiva, y con el estado del servidor (`GET`) | **interno** (cómo se observa) | Aceptar |
| 10 | «Lo escrito nunca va al almacenamiento del navegador» se comprueba mirando `localStorage`, `sessionStorage` y `document.cookie` con la sesión vencida | **interno** (cómo se observa) | Aceptar |
| 11 | El orden del Tab dentro de la tarjeta (campo, «Guardar», «Cancelar») no se supone: se llega a cada control con Tab hasta 30 veces | **interno** (cómo se observa) | Aceptar |
| 12 | Con el campo en edición, `Ctrl/Cmd+A` selecciona todo el texto del campo (AC-08, para reemplazarlo con el teclado) | **interno** (selector) | Aceptar |
