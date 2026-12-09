# Plan de pruebas de aceptación — US-018

[Para los agentes (03 §1.2). Se elimina en el cierre.]

- **Historia:** [US-018](US-018.md) · **Contrato:** [plan.md](plan.md)
- **Pruebas:** `tests/acceptance/tests/us-018.spec.ts` (31, etiquetas `@US-018` y `@US-018-AC-NN`)
- **Ayudas nuevas:** `tests/acceptance/support/labels.ts`
- **Verificaciones (`.verify`):** ninguna; ningún criterio queda fuera de la prueba de aceptación.
- **Vocabulario del mapa de funcionalidades:** «sección Etiquetas», «Crear etiqueta», «No hay etiquetas.». La
  funcionalidad es nueva: el orquestador agrega su fila al cerrar.

## Cobertura por criterio

| Criterio | Pruebas | Tipo |
|---|---|---|
| AC-01 | 3: al iniciar sesión, al abrir con sesión, «No hay etiquetas.» no se ve mientras carga (petición retenida, sin esperar tiempo) | Interfaz |
| AC-02 | 5: una etiqueta y el formulario; lugar alfabético; doble pulso con respuesta retenida; 8 colores y color repetido; los 8 puntos son distintos | Interfaz |
| AC-03 | 4: orden y persistencia (recargar, salir y entrar, otro navegador); API (id y orden de creación); `ñ`, acentos y mayúsculas; empate «Café»/«Cafe» | Interfaz y API |
| AC-04 | 3: vacío y solo espacios; recorte de extremos; el servidor rechaza vacío (`required`) | Interfaz y API |
| AC-05 | 3: 30 / 31 en la pantalla; 30 con espacios en los extremos; el servidor cuenta caracteres (`length`) | Interfaz y API |
| AC-06 | 2: «CASA»/«casa»/«Café» en la pantalla; el servidor decide (`taken`) | Interfaz y API |
| AC-07 | 2: servidor con error y sin conexión (parametrizada) | Interfaz |
| AC-08 | 1: sesión cerrada en otra pestaña | Interfaz |
| AC-09 | 3: sin sesión / cookie desconocida / sesión cerrada (401); con sesión, color, nombre y cuerpo inválidos (400); sin sesión no se ve la sección | API e interfaz |
| AC-10 | 2: servidor con error y sin conexión (parametrizada) | Interfaz |
| AC-11 | 3: escritorio, 360 px (con un nombre de 30 letras sin espacios) y solo con el teclado | Interfaz |

## Pruebas de caracterización
Ninguna: nada de lo que pide la historia lo hace ya el código (no existen etiquetas).

## Casos negativos y de borde
- Nombre vacío, de solo espacios (también tabulador y salto de línea en la API), de 30 y de 31 caracteres (con `ñ` y `é`
  para contar caracteres y no bytes), con espacios en los extremos que no cuentan.
- Repetidos: `Casa` / `casa` / ` CASA ` / `cAsA`, `Éxito` / `éxito` / `ÉXITO`; los acentos distinguen (`Cafe` y `Café`,
  `Éxito` y `Exito`); otro color no evita el rechazo.
- Colores: `purple`, `Tomato`, `TOMATO`, ` tomato`, `tomato `, `Tomate`, vacío y `#d9482b` son `color: invalid`; si fallan
  nombre y color vienen los dos en `fields`; cuerpos sin `name` o `color`, con `null`, con números o que no son JSON
  son `invalid_body`.
- Falla de la creación y de la carga, con error 500 y con la conexión cortada (`page.route`, como en US-004).
- Ausencias (`No hay etiquetas.`, la sección, el nombre) se comprueban siempre después de un ancla positiva.
- Sin `waitForTimeout`, sin puertos fijos (los pone `support/ports.ts`), sin `serial`. Cada prueba tiene su servidor y
  su base; los nombres llevan un marcador propio y nunca se comparan totales.

## Regresión de elementos aceptados (03 §8)
La sección nueva aparece con la sesión iniciada. Se revisaron `us-001` a `us-005`, `us-025`, `us-026`, `en-001` y
`st-001`. Único riesgo real: la región viva oculta «Etiqueta creada» (rol `status`) hace ambiguo
`page.getByRole('status')` con la sesión iniciada.

Cambios **neutros** (la misma comprobación, acotada a la línea «Conectado con el servidor»; verdes hoy y después):
- `support/session.ts`: nueva `connectionLine(page)` = `getByRole('status').filter({ hasText: 'Conectado con el servidor' })`.
- `us-003.spec.ts`: su `connectionLine` local pasa a la compartida (se quita la copia y el import `Locator` sin uso).
- `us-004.spec.ts` (AC-01) y `us-005.spec.ts` (lista vacía): `getByRole('status')` → `connectionLine(page)`.
- `support/tasks.ts`: `interceptTasks` y `holdTasksLoad` delegan en las nuevas `interceptApi` y `holdApiLoad` (por ruta);
  mismo comportamiento para las tareas, y las etiquetas las reutilizan en vez de copiarlas.

Sin cambios, porque no se vuelven ambiguas: `alert`, `list`, `listitem` y «Reintentar» solo se buscan en páginas donde la
carga de etiquetas funciona (las pruebas fallan `**/api/tasks`, `**/api/session`, `**/api/account` o `**/api/health`, nunca
`/api/labels`), o en pantallas sin sesión (`us-001`, `us-002`, `us-025`, `en-001`, `st-001`). Las pruebas de accesibilidad
de US-004/US-005 recorren la página entera: si la sección nueva trajera incumplimientos, fallarían ahí también.

Ejecutado contra el código actual: `@US-001..005`, `@US-025`, `@US-026`, `@EN-001`, `@ST-001`, `@ST-002` → **127 pasan**.

## RED confirmado

Comando:
```bash
AES_RED=1 AES_EXPECT_TIMEOUT=3000 PLAYWRIGHT_JSON_OUTPUT_NAME="$TEMP/red.json" npm --prefix tests/acceptance test -- --grep "@US-018(?![\w-])" --reporter=list,json
node ci/red-check.mjs "$TEMP/red.json" US-018 0 specs/US-018/US-018.md
```

Salida de `red-check.mjs` (literal):

```
Item: @US-018 | tests found: 31 | run: 31

| Criterion | Test | Result against the base | First line of the failure |
|---|---|---|---|
| AC-01 | AC-01 al iniciar sesión sin etiquetas se ve la sección «Etiquetas» con el campo vacío, los 8 colores con Tomate marcado, «Crear etiqueta» y «No hay etiquetas.» | failed | Error: expect(locator).toBeVisible() failed |
| AC-01 | AC-01 al abrir la app con la sesión iniciada y sin etiquetas se ve lo mismo: campo vacío, Tomate marcado y «No hay etiquetas.» | failed | Error: expect(locator).toBeVisible() failed |
| AC-01 | AC-01 «No hay etiquetas.» no se ve mientras se cargan: solo aparece cuando ya se sabe que no hay ninguna | failed | Error: expect(locator).toBeVisible() failed |
| AC-02 | AC-02 al escribir un nombre, elegir un color y pulsar «Crear etiqueta» la etiqueta aparece con su color y su nombre, «No hay etiquetas.» desaparece y el formulario vuelve a su estado inicial | failed | Error: expect(locator).toBeVisible() failed |
| AC-02 | AC-02 la etiqueta recién creada aparece en su lugar alfabético entre las que ya había, con un punto de su color y su nombre | failed | Error: expect(locator).toBeVisible() failed |
| AC-02 | AC-02 aunque se pulse «Crear etiqueta» dos veces seguidas con la respuesta retenida, la etiqueta aparece y se guarda una sola vez | failed | Error: expect(locator).toBeVisible() failed |
| AC-02 | AC-02 se puede crear una etiqueta con cada uno de los 8 colores de la paleta, y después de cada una vuelve a estar marcado Tomate | failed | Error: expect(locator).toBeVisible() failed |
| AC-02 | AC-02 el punto de cada etiqueta se ve del color de su paleta: los 8 puntos son distintos entre sí | failed | Error: expect(locator).toBeVisible() failed |
| AC-03 | AC-03 las mismas etiquetas con sus colores, en el orden «árbol», «Azul», «Casa», «compras», «Éxito», al recargar, al cerrar sesión y volver a entrar y desde otro navegador | failed | Error: expect(locator).toBeVisible() failed |
| AC-03 | AC-03 la API entrega las etiquetas guardadas con su id, su nombre y su color, en el orden en que se crearon | failed | Error: la prueba necesita la etiqueta «compras» creada |
| AC-03 | AC-03 el orden alfabético es el del español: sin distinguir mayúsculas ni acentos y con la «ñ» después de la «n» | failed | Error: expect(locator).toBeVisible() failed |
| AC-03 | AC-03 dos nombres que solo se distinguen por el acento («Café» y «Cafe») se listan por antigüedad: la más antigua primero | failed | Error: expect(locator).toBeVisible() failed |
| AC-04 | AC-04 con el campo vacío o solo con espacios no se crea nada, se ve «Escribir el nombre de la etiqueta.» y el cursor queda en el campo; el mensaje desaparece al crear una válida | failed | Error: expect(locator).toBeVisible() failed |
| AC-04 | AC-04 un nombre con espacios al principio y al final se crea sin ellos | failed | Error: expect(locator).toBeVisible() failed |
| AC-04 | AC-04 el servidor rechaza un nombre vacío o de solo espacios con 400 validation_failed y name «required», y no guarda nada | failed | Error: "" |
| AC-05 | AC-05 con 30 caracteres la etiqueta se crea completa; con 31 no se crea, se ve «El nombre de la etiqueta no puede pasar de 30 caracteres.» y el nombre sigue entero en el campo | failed | Error: expect(locator).toBeVisible() failed |
| AC-05 | AC-05 los espacios de los extremos no cuentan: 30 caracteres con espacios al principio y al final se crean completos | failed | Error: expect(locator).toBeVisible() failed |
| AC-05 | AC-05 el servidor cuenta caracteres, no bytes: 30 «é» se guardan; 31 dan 400 validation_failed y name «length» | failed | Error: 30 «M» |
| AC-06 | AC-06 con «Casa» y «Cafe» ya creadas, « CASA » y «casa» no se crean (se ve «Ya hay una etiqueta con ese nombre.» y el nombre sigue en el campo) y «Café» sí | failed | Error: expect(locator).toBeVisible() failed |
| AC-06 | AC-06 el servidor decide si un nombre está repetido: sin distinguir mayúsculas (también con acentos) y distinguiendo los acentos; 400 validation_failed y name «taken» | failed | Error: la prueba necesita la etiqueta «Casa» creada |
| AC-07 | AC-07 si el servidor responde con un error al crear, la etiqueta no aparece, el nombre y el color siguen y se ve «No se pudo crear la etiqueta. Intentar de nuevo.»; al volver a pulsar con el servidor disponible se crea una vez | failed | Error: expect(locator).toBeVisible() failed |
| AC-07 | AC-07 si no hay conexión al crear, la etiqueta no aparece, el nombre y el color siguen y se ve «No se pudo crear la etiqueta. Intentar de nuevo.»; al volver a pulsar con el servidor disponible se crea una vez | failed | Error: expect(locator).toBeVisible() failed |
| AC-08 | AC-08 si la sesión se cerró en otra pestaña, al crear se ve «Iniciar sesión» y no las etiquetas, y no se creó ninguna | failed | Error: expect(locator).toBeVisible() failed |
| AC-09 | AC-09 pedir o crear etiquetas directamente al servidor sin sesión, con una cookie desconocida o con una sesión cerrada da 401 unauthorized, no entrega ninguna y no guarda nada | failed | Error: la prueba necesita la etiqueta «AC-09 guardada e1e49d90» creada |
| AC-09 | AC-09 con sesión, crear una etiqueta con un color que no es de la paleta, sin color o sin nombre da 400 y no guarda nada | failed | Error: la prueba necesita la etiqueta «AC-09 guardada 21ed79c1» creada |
| AC-09 | AC-09 quien abre la app sin sesión ve «Iniciar sesión» y ninguna etiqueta ni el campo para crear una | failed | Error: la prueba necesita la etiqueta «AC-09 guardada f381af59» creada |
| AC-10 | AC-10 si el servidor responde con un error al cargar las etiquetas, se ve «No se pudieron cargar las etiquetas.» con «Reintentar» y no «No hay etiquetas.», se puede crear y al reintentar se ven todas | failed | Error: expect(locator).toBeVisible() failed |
| AC-10 | AC-10 si no hay conexión al cargar las etiquetas, se ve «No se pudieron cargar las etiquetas.» con «Reintentar» y no «No hay etiquetas.», se puede crear y al reintentar se ven todas | failed | Error: expect(locator).toBeVisible() failed |
| AC-11 | AC-11 en escritorio la sección «Etiquetas», sin etiquetas, con un error en el campo, con etiquetas y con cada aviso, no tiene incumplimientos WCAG 2.2 AA | failed | Error: expect(locator).toBeVisible() failed |
| AC-11 | AC-11 en un celular de 360 px la sección «Etiquetas», también con un nombre de 30 letras sin espacios, se ve completa sin desplazamiento horizontal y sin incumplimientos WCAG 2.2 AA | failed | Error: expect(locator).toBeVisible() failed |
| AC-11 | AC-11 cada color se anuncia con su nombre y se puede crear una etiqueta eligiendo su color solo con el teclado | failed | Error: expect(locator).toBeVisible() failed |

Traceability OK: 31 tests, all with a criterion from specs/US-018/US-018.md.
RED confirmed: the 31 tests of @US-018 ran and failed. Check above that each one fails for the expected reason.
```

Motivo, por familia (el esperado en todas):
- Pruebas de pantalla: `expect(labelsRegion).toBeVisible()` — no existe la región «Etiquetas» (el ancla de cada prueba).
- Pruebas de API (AC-03 API, AC-04 API, AC-05 API, AC-06 API, AC-09 ×2): `POST /api/labels` responde **404**
  (la ruta no existe); el «Error: ""» de AC-04 es la aserción `expect(status, '""').toBe(400)` con 404.
- Ninguna falla por un error de la prueba: ninguna pasa hoy, ninguna agota el tiempo.

## Supuestos que necesitan una decisión

| # | Supuesto | Tipo | Propuesta |
|---|---|---|---|
| S-1 | El empate entre «Café» y «Cafe» (iguales sin acentos ni mayúsculas) se desempata por antigüedad, la más antigua primero (`plan.md`: «a igualdad, por `id`»). La historia solo dice «sin distinguir mayúsculas ni acentos». Prueba: AC-03 «Café»/«Cafe» | **Visible** (orden en pantalla) | Mantener: es lo que el contrato fija; si el humano prefiere otro desempate, se cambia la prueba |
| S-2 | La `ñ` va después de la `n` y antes de la `o` («nube», «Ñandú», «Oso»), como en el orden alfabético español de `Intl.Collator('es')`; la historia dice «alfabético en español» sin nombrar la ñ. Prueba: AC-03 `ñ` | **Visible** | Mantener |
| S-3 | Un nombre de 30 caracteres con espacios en los extremos se crea (los blancos no cuentan, D-02 «sin los blancos de los extremos, hasta 30»). Prueba: AC-05 espacios | **Visible** | Mantener; es la lectura literal de D-02 |
| S-4 | En AC-06 «el nombre sigue en el campo» se comprueba con o sin los espacios de los extremos (`^\s*CASA\s*$`); la historia no dice si la web recorta el campo | **Interno** | Mantener la tolerancia |
| S-5 | Los puntos de color: cada `li` tiene un descendiente `[aria-hidden="true"]` (el punto) cuyo `background-color` computado no es transparente y es distinto en los 8 colores. El contrato dice «un punto del color (`aria-hidden`)» pero no cómo se pinta (CSS `background`). Prueba: AC-02 puntos | **Interno** (cómo se observa «punto de su color») | Mantener; si el programador pinta el punto de otra forma (SVG, `border`), se ajusta la prueba por el contrato, no el código |
| S-6 | Un color se elige haciendo clic en el **texto visible** del color, dentro del grupo «Color» (sirve tanto si el radio es visible como si se oculta tras su etiqueta); las flechas se prueban con teclado real | **Interno** | Mantener |
| S-7 | Los avisos de la sección (`role="alert"`) y «Reintentar» se buscan **dentro** de la región «Etiquetas» (contrato, «Restricciones para las pruebas»). La región viva «Etiqueta creada» no se comprueba: la historia no la menciona y el contrato la deja «oculta» | **Interno** | No probar la región viva (no hay criterio); si se quisiera, es un criterio nuevo |
| S-8 | Tras fallar la creación (AC-07) y la carga (AC-10) no se comprueba dónde queda el foco ni que la lista cambie mientras el aviso está a la vista; la historia no lo pide | **Interno** | Mantener sin comprobarlo |
| S-9 | Las pruebas de API de AC-04, AC-05 y AC-06 comprueban los códigos `required`, `length`, `taken` y `fields` del contrato de `plan.md` (el servidor decide); la historia solo los pide como comportamiento visible | **Interno** | Mantener (son el contrato de TASK-001) |
| S-10 | AC-09: un color vacío (`""`) cuenta como «no es de la paleta» (`validation_failed` / `invalid`), y un color ausente o `null` como cuerpo inválido (`invalid_body`), según `plan.md`; ambos son «400, no guarda nada» para la historia | **Interno** | Mantener |
| S-11 | Mejora sugerida (no es una prueba): `plan.md` anota que `trim()` de JavaScript quita U+FEFF y Rust no; no se prueba porque no cambia nada visible | **Interno** | Ninguna acción |

Ninguna prueba de aceptación se agregó sin criterio. No encontré huecos de criterio que proponer.
