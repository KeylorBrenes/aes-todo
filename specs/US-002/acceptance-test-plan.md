# Plan de pruebas de aceptación — US-002

- **Historia:** [US-002](US-002.md)
- **Contrato de interfaz:** [plan.md](plan.md)
- **Archivos de prueba:** `tests/acceptance/tests/us-002.spec.ts` (nuevo, incluida la prueba
  del 409 que antes vivía en US-001),
  `tests/acceptance/fixtures/app.ts` (opción `loginLockoutSeconds`),
  `tests/acceptance/tests/us-001.spec.ts` (una prueba de AC-05 reducida a lo que US-001
  garantiza siempre y el caso del 409 trasladado a US-002, D-08 de US-002).

Las pruebas usan solo el contrato: `POST /api/session`, `GET /api/session`,
`POST /api/account` (para partir de la cuenta creada) y los roles, textos y estados de la
pantalla «Iniciar sesión». Cada prueba arranca su propio servidor con una base vacía y crea
su propia cuenta desde un cliente aparte; ninguna compara totales ni depende de otra.

## Pruebas por criterio

| Criterio | Prueba | Qué demuestra |
|---|---|---|
| AC-01 | AC-01 con la cuenta ya creada y sin sesión se ve «Iniciar sesión» con sus campos y botones, sin el formulario de crear cuenta | Con cuenta y sin sesión: encabezado, campos «Usuario» y «Contraseña», botones «Mostrar contraseña» e «Iniciar sesión», el estado «Conectado con el servidor»; ausencia del alta y de «La cuenta ya está creada.» (D-05). |
| AC-01 | AC-01 si la cuenta se crea mientras se llena el formulario, al pulsar «Crear cuenta» se muestra «Iniciar sesión» con el foco en «Usuario» y sin el formulario de crear cuenta | El 409 real (la cuenta se crea desde un cliente aparte a mitad del formulario) lleva a «Iniciar sesión»; el foco queda en «Usuario» y el alta desaparece (D-05, D-08). |
| AC-02 | AC-02 con el usuario en mayúsculas o minúsculas y la contraseña correcta se entra… | «KeYlOr» entra; se ve «Sesión iniciada como keylor»; el foco va a ese texto; `GET /api/session` devuelve el usuario; al recargar sigue dentro. |
| AC-02 | AC-02 la API inicia la sesión… | `POST /api/session` → 200 `{"username":"keylor"}`, cookie `aes_session` con `HttpOnly`, `SameSite=Strict`, `Path=/`. |
| AC-03 | AC-03 con un usuario que no es el de la cuenta o una contraseña incorrecta… | Las dos variantes: 401, el mismo aviso «Usuario o contraseña incorrectos.», el usuario se conserva, la contraseña se vacía y no se entra. |
| AC-03 | AC-03 la API responde lo mismo… | 401 con el mismo cuerpo en usuario incorrecto y en contraseña incorrecta; sin `Set-Cookie`. |
| AC-04 | AC-04 con el usuario o la contraseña vacíos… | Al enviar vacío no hay `POST /api/session`, no se entra, los dos avisos están junto a su campo como descripción accesible con `aria-invalid`; con el usuario completo solo queda el de la contraseña; con todo completo se entra. |
| AC-04 | AC-04 los campos no se recortan… | Un espacio no cuenta como vacío: el cuerpo enviado lleva exactamente lo escrito (`{"username":" ",…}` y `{"…","password":" "}`) y el servidor rechaza las dos. |
| AC-05 | AC-05 tras 5 fallos seguidos… | 4 fallos → 401; el 5.º → 429; el aviso dice cuánto falta (1…60 s); con la contraseña correcta tampoco se entra; sigue sin sesión. |
| AC-05 | AC-05 la API responde 429… | El 5.º fallo y el intento con la contraseña correcta devuelven 429 `too_many_attempts`, `retryAfter` entero ≥ 1 y cabecera `Retry-After` igual; sin cookie. |
| AC-05 | AC-05 el aviso de bloqueo usa «1 segundo»… | `retryAfter: 1` → «…en 1 segundo.» (singular); `retryAfter: 45` → «…en 45 segundos.»; el botón sigue disponible. |
| AC-05 | AC-05 el aviso dice cuánto falta… (con `LOGIN_LOCKOUT_SECONDS=4`) | El número no se actualiza solo; un intento antes de tiempo muestra el tiempo restante (menor); pasado el bloqueo, con la contraseña correcta se entra. |
| AC-05 | AC-05 entrar bien vuelve a contar desde cero… | Tras 4 fallos un inicio correcto vuelve a 0: otros 4 fallos no bloquean y el siguiente inicio correcto entra (D-01). |
| AC-06 | AC-06 si el servidor falla o no hay conexión… | 503, 500 y conexión abortada: «No se pudo iniciar sesión. Intentar de nuevo.»; lo escrito se conserva; al reintentar con el servidor disponible el aviso desaparece y se entra. |
| AC-07 | AC-07 cada navegador tiene su sesión… | Dos contextos de navegador: los dos entran, las cookies de sesión son distintas, la del primero sigue valiendo para la API y sigue al recargar (D-03). |
| AC-08 | AC-08 en escritorio… | axe (WCAG 2.2 AA) sin incumplimientos en la pantalla vacía, con los avisos de campos y con el aviso de datos incorrectos. |
| AC-08 | AC-08 en un celular de 360 px… | Lo mismo en 360 px y sin desplazamiento horizontal en los tres estados. |
| AC-08 | AC-08 todo el inicio de sesión se puede hacer solo con el teclado | Enviar vacío, escribir, mostrar/ocultar la contraseña, corregir y entrar con Tab/Enter; el foco termina en «Sesión iniciada como keylor». |

Ninguna prueba es de caracterización: todos los criterios describen comportamiento que hoy no
existe (la base muestra «La cuenta ya está creada.» y `POST /api/session` responde 405).

## Casos negativos y de borde incluidos

- Credenciales incorrectas por usuario y por contraseña, con comparación del cuerpo completo de
  la API para demostrar que la respuesta no distingue cuál falló (AC-03).
- La cuenta se crea a mitad del formulario de alta y el envío recibe 409: se llega a «Iniciar
  sesión» con el foco en «Usuario» (AC-01).
- Campos vacíos por separado y los dos a la vez, sin llamar a la API (AC-04).
- Valores con espacios para demostrar que no se recortan (AC-04).
- Bloqueo: el 5.º fallo (borde exacto), el intento con la contraseña correcta durante el bloqueo,
  el tiempo que falta en singular y en plural, el número que no se actualiza solo y el reinicio
  del contador tras un inicio correcto (AC-05).
- Fallos del servidor por 500, 503 y sin red, y la recuperación al reintentar (AC-06).
- Dos navegadores con sesiones simultáneas (AC-07).
- Accesibilidad automática y por teclado en escritorio y en 360 px (AC-08).

No se prueban aquí el 400 `invalid_body`, el 405 en otros métodos ni la persistencia del contador
al reiniciar el servidor: no hay criterio de aceptación que los exija; quedan en las pruebas del
servidor que pida el programador.

## Actualización de pruebas de historias anteriores (D-05 y D-08)

`tests/acceptance/tests/us-001.spec.ts` conserva solo lo que US-001 garantiza siempre (D-08):

- «AC-05 con la cuenta ya creada, quien abre la app sin sesión no ve el formulario de crear
  cuenta y la API rechaza una segunda cuenta sin cambiar la existente»: comprueba que no
  aparecen el encabezado «Crear la cuenta», el botón «Crear cuenta» ni el campo «Repetir la
  contraseña», que un segundo `POST /api/account` responde 409 `account_exists` y que la cuenta
  existente no cambia (la sesión de quien la creó sigue devolviendo su usuario). No exige qué
  pantalla sustituye a «La cuenta ya está creada.» ni menciona «Iniciar sesión».
- Sigue con las etiquetas `@US-001` y `@US-001-AC-05`; no entra en la corrida de `@US-002`.
- Cada grupo de comprobaciones de ausencia (tras la carga y tras recargar) espera antes al ancla
  positiva «Conectado con el servidor» (`role="status"`), visible en todos los estados
  conectados tanto con el código actual (que muestra «La cuenta ya está creada.») como con
  US-002 (que muestra «Iniciar sesión»). Sin esa espera, una pantalla que aún no se pintó haría
  pasar las ausencias sin demostrar nada.
- Contra el código actual queda en verde. La prueba de las dos peticiones simultáneas de AC-05
  no se toca.

Corrida de comprobación de la suite de US-001 contra el código actual:

```bash
npm --prefix tests/acceptance test -- --grep "@US-001(?![\w-])" --reporter=list
```

Resultado literal: `13 passed (23.7s)`.

El caso en que la cuenta se crea mientras se llena el formulario se traslada a
`tests/acceptance/tests/us-002.spec.ts` como prueba de AC-01 (D-05 y D-08):

- «AC-01 si la cuenta se crea mientras se llena el formulario, al pulsar «Crear cuenta» se
  muestra «Iniciar sesión» con el foco en «Usuario» y sin el formulario de crear cuenta».
- Lleva las etiquetas `@US-002` y `@US-002-AC-01`. La cuenta se crea de verdad desde un cliente
  aparte a mitad del formulario, para que el 409 sea real; el foco en «Usuario» es la transición
  que fija TASK-002 para ese 409.
- Contra el código actual falla por el motivo esperado (no existe el encabezado «Iniciar
  sesión»: la base muestra «La cuenta ya está creada.»).

## Comandos de verificación

No se escriben comandos `.verify`: los ocho criterios se comprueban con pruebas de aceptación.

## Confirmado RED

Desde la raíz del repositorio, contra el código actual:

```bash
PLAYWRIGHT_JSON_OUTPUT_NAME="$TEMP/red.json" npm --prefix tests/acceptance test -- \
  --grep "@US-002(?![\w-])" --reporter=list,json
node ci/red-check.mjs "$TEMP/red.json" US-002 0 specs/US-002/US-002.md
```

`red-check.mjs` terminó con código 0. Salida literal:

```text
Item: @US-002 | tests found: 18 | run: 18
  - [failed] AC-01 con la cuenta ya creada y sin sesión se ve «Iniciar sesión» con sus campos y botones, sin el formulario de crear cuenta  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-01 si la cuenta se crea mientras se llena el formulario, al pulsar «Crear cuenta» se muestra «Iniciar sesión» con el foco en «Usuario» y sin el formulario de crear cuenta  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-02 con el usuario en mayúsculas o minúsculas y la contraseña correcta se entra, se ve el usuario en minúsculas, el foco va al texto y al recargar sigue dentro  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-02 la API inicia la sesión con el usuario en mayúsculas o minúsculas, devuelve el usuario en minúsculas y deja una cookie HttpOnly, SameSite=Strict y Path=/  →  Error: expect(received).toBe(expected) // Object.is equality
  - [failed] AC-03 con un usuario que no es el de la cuenta o una contraseña incorrecta no se entra, se ve el mismo aviso sin decir cuál falló y el usuario se conserva  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-03 la API responde lo mismo con el usuario incorrecto que con la contraseña incorrecta  →  Error: expect(received).toBe(expected) // Object.is equality
  - [failed] AC-04 con el usuario o la contraseña vacíos no se llama a la API, no se entra y cada campo vacío muestra junto a él que hay que completarlo  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-04 los campos no se recortan: un espacio no cuenta como vacío y se envía tal cual  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-05 tras 5 fallos seguidos no se puede intentar durante el minuto ni con la contraseña correcta, y se ve cuánto falta  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-05 la API responde 429 en el 5.º fallo y en cualquier intento del bloqueo, con retryAfter y Retry-After iguales  →  Error: expect(received).toBe(expected) // Object.is equality
  - [failed] AC-05 el aviso de bloqueo usa «1 segundo» en singular y el número que indica el servidor en plural  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-05 entrar bien vuelve a contar desde cero: tras 4 fallos y un inicio correcto, otros 4 fallos no bloquean  →  Error: expect(received).toBe(expected) // Object.is equality
  - [failed] AC-06 si el servidor falla o no hay conexión se ve «No se pudo iniciar sesión. Intentar de nuevo.», lo escrito se conserva y al reintentar se entra  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-07 cada navegador tiene su sesión: entrar en otro no cierra la del primero y esta sigue al recargar  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-08 en escritorio la pantalla vacía, con errores y con un aviso no tiene incumplimientos WCAG 2.2 AA  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-08 en un celular de 360 px la pantalla vacía, con errores y con un aviso no tiene incumplimientos WCAG 2.2 AA ni desplazamiento horizontal  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-08 todo el inicio de sesión se puede hacer solo con el teclado  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-05 el aviso dice cuánto falta, no se actualiza solo y, pasado el tiempo, se entra con la contraseña correcta  →  Error: expect(locator).toBeVisible() failed

| Criterion | Test | Result against the base | First line of the failure |
|---|---|---|---|
| AC-01 | AC-01 con la cuenta ya creada y sin sesión se ve «Iniciar sesión» con sus campos y botones, sin el formulario de crear cuenta | failed | Error: expect(locator).toBeVisible() failed |
| AC-01 | AC-01 si la cuenta se crea mientras se llena el formulario, al pulsar «Crear cuenta» se muestra «Iniciar sesión» con el foco en «Usuario» y sin el formulario de crear cuenta | failed | Error: expect(locator).toBeVisible() failed |
| AC-02 | AC-02 con el usuario en mayúsculas o minúsculas y la contraseña correcta se entra, se ve el usuario en minúsculas, el foco va al texto y al recargar sigue dentro | failed | Error: expect(locator).toBeVisible() failed |
| AC-02 | AC-02 la API inicia la sesión con el usuario en mayúsculas o minúsculas, devuelve el usuario en minúsculas y deja una cookie HttpOnly, SameSite=Strict y Path=/ | failed | Error: expect(received).toBe(expected) // Object.is equality |
| AC-03 | AC-03 con un usuario que no es el de la cuenta o una contraseña incorrecta no se entra, se ve el mismo aviso sin decir cuál falló y el usuario se conserva | failed | Error: expect(locator).toBeVisible() failed |
| AC-03 | AC-03 la API responde lo mismo con el usuario incorrecto que con la contraseña incorrecta | failed | Error: expect(received).toBe(expected) // Object.is equality |
| AC-04 | AC-04 con el usuario o la contraseña vacíos no se llama a la API, no se entra y cada campo vacío muestra junto a él que hay que completarlo | failed | Error: expect(locator).toBeVisible() failed |
| AC-04 | AC-04 los campos no se recortan: un espacio no cuenta como vacío y se envía tal cual | failed | Error: expect(locator).toBeVisible() failed |
| AC-05 | AC-05 tras 5 fallos seguidos no se puede intentar durante el minuto ni con la contraseña correcta, y se ve cuánto falta | failed | Error: expect(locator).toBeVisible() failed |
| AC-05 | AC-05 la API responde 429 en el 5.º fallo y en cualquier intento del bloqueo, con retryAfter y Retry-After iguales | failed | Error: expect(received).toBe(expected) // Object.is equality |
| AC-05 | AC-05 el aviso de bloqueo usa «1 segundo» en singular y el número que indica el servidor en plural | failed | Error: expect(locator).toBeVisible() failed |
| AC-05 | AC-05 entrar bien vuelve a contar desde cero: tras 4 fallos y un inicio correcto, otros 4 fallos no bloquean | failed | Error: expect(received).toBe(expected) // Object.is equality |
| AC-05 | AC-05 el aviso dice cuánto falta, no se actualiza solo y, pasado el tiempo, se entra con la contraseña correcta | failed | Error: expect(locator).toBeVisible() failed |
| AC-06 | AC-06 si el servidor falla o no hay conexión se ve «No se pudo iniciar sesión. Intentar de nuevo.», lo escrito se conserva y al reintentar se entra | failed | Error: expect(locator).toBeVisible() failed |
| AC-07 | AC-07 cada navegador tiene su sesión: entrar en otro no cierra la del primero y esta sigue al recargar | failed | Error: expect(locator).toBeVisible() failed |
| AC-08 | AC-08 en escritorio la pantalla vacía, con errores y con un aviso no tiene incumplimientos WCAG 2.2 AA | failed | Error: expect(locator).toBeVisible() failed |
| AC-08 | AC-08 en un celular de 360 px la pantalla vacía, con errores y con un aviso no tiene incumplimientos WCAG 2.2 AA ni desplazamiento horizontal | failed | Error: expect(locator).toBeVisible() failed |
| AC-08 | AC-08 todo el inicio de sesión se puede hacer solo con el teclado | failed | Error: expect(locator).toBeVisible() failed |

Traceability OK: 18 tests, all with a criterion from specs/US-002/US-002.md.
RED confirmed: the 18 tests of @US-002 ran and failed. Check above that each one fails for the expected reason.
```

### Motivo de cada falla (¿es el esperado?)

| Prueba | Resultado | Motivo observado contra la base | ¿Esperado? |
|---|---|---|---|
| AC-01 pantalla | failed | No existe `heading` «Iniciar sesión»: la base muestra «La cuenta ya está creada.». | Sí |
| AC-01 409 a mitad del formulario | failed | El 409 sí llega (la cuenta se crea de verdad), pero no existe el encabezado «Iniciar sesión»: la base muestra «La cuenta ya está creada.». | Sí |
| AC-02 pantalla | failed | No existe el encabezado «Iniciar sesión» (tampoco el formulario). | Sí |
| AC-02 API | failed | `Expected: 200, Received: 405`: `POST /api/session` aún no existe. | Sí |
| AC-03 pantalla | failed | No existe el encabezado «Iniciar sesión». | Sí |
| AC-03 API | failed | `Expected: 401, Received: 405`. | Sí |
| AC-04 vacíos | failed | No existe el encabezado «Iniciar sesión». | Sí |
| AC-04 sin recortar | failed | No existe el encabezado «Iniciar sesión». | Sí |
| AC-05 5 fallos (pantalla) | failed | No existe el encabezado «Iniciar sesión». | Sí |
| AC-05 API 429 | failed | `Expected: 401, Received: 405`. | Sí |
| AC-05 singular/plural | failed | No existe el encabezado «Iniciar sesión». | Sí |
| AC-05 tiempo transcurrido | failed | No existe el encabezado «Iniciar sesión». | Sí |
| AC-05 contador a cero | failed | `Expected: 401, Received: 405`. | Sí |
| AC-06 fallos del servidor | failed | No existe el encabezado «Iniciar sesión». | Sí |
| AC-07 dos navegadores | failed | No existe el encabezado «Iniciar sesión». | Sí |
| AC-08 escritorio | failed | No existe el encabezado «Iniciar sesión». | Sí |
| AC-08 celular 360 px | failed | No existe el encabezado «Iniciar sesión». | Sí |
| AC-08 teclado | failed | No existe el encabezado «Iniciar sesión». | Sí |

Ninguna falla por un error de la propia prueba: el fixture arranca el servidor, la cuenta se crea
con 201 y la app responde; lo que falta es la funcionalidad del elemento.

Las pruebas de AC-05 de US-001 quedan en verde contra el código actual (D-08): no ven el
formulario de crear cuenta, la API rechaza la segunda cuenta con 409 `account_exists` y la
cuenta existente no cambia. El caso del 409 a mitad del formulario, que sí exige «Iniciar
sesión», vive ahora en US-002 y falla hoy por el motivo esperado.

## Supuestos que necesitan una decisión

Cada supuesto lleva su tipo: **visible** (cambia lo que el usuario ve o hace) o **interno** (solo
cómo lo comprueba la prueba).

| ID | Tipo | Supuesto | Opción propuesta |
|---|---|---|---|
| A-01 | interno | El fixture necesita arrancar el servidor con `LOGIN_LOCKOUT_SECONDS` corto. Se añade una opción de Playwright (`loginLockoutSeconds`) que se pasa al entorno del servidor de esa prueba; por defecto no se define y el servidor usa su valor. | Aceptar (lo exige el contrato de AC-05). |
| A-02 | interno | Para el singular «1 segundo» no se espera a que un bloqueo real llegue a 1 s: se intercepta `POST /api/session` y se responde 429 con `retryAfter: 1` (y 45). Así el valor es determinista. | Aceptar; la prueba del bloqueo real (4 s) comprueba el resto. |
| A-03 | interno | «El número no se actualiza solo» se comprueba comparando el texto del aviso antes y después de 1,2 s. El «tiempo restante» de otro intento se comprueba con un segundo intento antes del vencimiento, exigiendo un número menor (no un valor exacto). | Aceptar; da 1,2 s de margen sobre un bloqueo de 4 s. |
| A-04 | interno | «Los campos no se recortan» se comprueba observando el cuerpo JSON que envía el navegador (`username: " "`, `password: " "`), no juzgando el resultado del usuario con un espacio en el servidor. | Aceptar; el resultado del servidor no está especificado para esos valores. |
| A-05 | visible | Al volver a pulsar «Iniciar sesión», el aviso de un campo que ya no está vacío desaparece y solo queda el del campo vacío. La historia dice «junto a cada campo vacío», pero no cuándo se recalculan los avisos. | Recalcular los avisos en cada envío, como ya hace US-001. Si no, AC-04 quedaría ambiguo. |
| A-06 | interno | La prueba del 409 a mitad del formulario (ahora AC-01 de US-002, D-08) crea la cuenta de verdad desde un cliente aparte, en vez de falsear la respuesta 409, y exige el foco en «Usuario» al llegar a «Iniciar sesión» (transición de TASK-002). | Aceptar; hace real el caso de D-10 de US-001, cumple D-05 y D-08 de US-002 y no inventa un criterio nuevo: la prueba sigue siendo de AC-01. |
| A-07 | interno | La prueba de AC-03 de la API exige que el cuerpo JSON completo sea igual con el usuario incorrecto que con la contraseña incorrecta (además del código `invalid_credentials`). | Aceptar; es como se demuestra «sin decir cuál de los dos falló». |
| A-08 | visible | AC-07 exige que la cookie `aes_session` de los dos navegadores tenga valores distintos, además de que las dos sesiones sigan valiendo. | Aceptar; D-03 dice «cada navegador tiene su sesión» y el contrato, «una sesión nueva». |
| A-09 | interno | AC-02 exige que el foco quede en el propio elemento del texto «Sesión iniciada como …» (`toBeFocused`), no en un contenedor. | Aceptar; el plan dice «el foco va al texto», como en EN-001/ST-001. |
