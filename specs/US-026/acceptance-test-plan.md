# Plan de pruebas de aceptación — US-026

[Para los agentes: orquestador, QA, programador y verificador. Se elimina en el cierre.]

- **Historia:** [US-026](US-026.md) · **Contrato:** [plan.md](plan.md)
- **Pruebas nuevas:** `tests/acceptance/tests/us-026.spec.ts` (8 pruebas, etiqueta `@US-026` y la del criterio).
- **Prueba de caracterización:** `tests/acceptance/tests/us-003.spec.ts` (AC-06 de esta historia).
- **Ayudantes nuevos:** `tests/acceptance/support/browser.ts` (`BrowserProfile`: cerrar el navegador por completo y volver a abrirlo con la misma carpeta de datos) y, en `support/session.ts`, `createAccountOnScreen`, `setCookiesOf`, `sessionCookieOf`, `COOKIE_NAME`, `repeatField` y `createButton`.
- **Comandos de verificación (`.verify`):** ninguno; todos los criterios se comprueban con pruebas de aceptación.

## Comprobación previa del método (plan.md, «Restricciones para las pruebas»)

Fuera de la suite, con un servidor de juguete y `chromium.launchPersistentContext` sobre la misma carpeta de datos, cerrado y vuelto a abrir:

```
before [["a",1800236917.530203],["b",-1]]
after [["a",1800236917.530203]]
```

La cookie con caducidad (`a`) sobrevive al cierre y la de sesión (`b`, sin caducidad, `expires = -1`) no. El método distingue los dos casos.

## Criterio → prueba

| Criterio | Prueba | Qué comprueba |
|---|---|---|
| AC-01 | «AC-01 con la sesión iniciada con usuario y contraseña, al cerrar el navegador…» | Entra por la pantalla, cierra el perfil, lo reabre y sigue dentro (texto de sesión y botón «Cerrar sesión»; sin «Iniciar sesión» ni campo de contraseña, tras el ancla positiva) |
| AC-01 | «AC-01 la API recuerda la sesión…» | `POST /api/session` fija **un** `Set-Cookie` con `Max-Age=34560000`, `HttpOnly`, `SameSite=Strict`, `Path=/`; el cliente guarda una caducidad de 400 días ± 1 día |
| AC-02 | «AC-02 con la cuenta recién creada, al cerrar el navegador…» | Crea la cuenta por la pantalla «Crear la cuenta», cierra el perfil, lo reabre y sigue dentro |
| AC-02 | «AC-02 la API recuerda la sesión de la cuenta recién creada…» | `POST /api/account` responde 201 con el mismo `Set-Cookie` de 400 días |
| AC-03 | «AC-03 con una sesión a la que le queda poco tiempo…» | Cookie válida con caducidad de una hora; al abrir la app, la cookie sigue con **el mismo valor** y caduca a 400 días ± 1 día |
| AC-03 | «AC-03 la API renueva el plazo solo al consultar una sesión guardada…» | `GET /api/session` con cookie guardada: 200, mismo cuerpo, `Set-Cookie` con el mismo valor y `Max-Age=34560000` (dos veces seguidas, mismo valor). **Sin** `Set-Cookie`: `GET /api/tasks`, sin cookie, con cookie desconocida y con la base caída (503 `database_unavailable`) |
| AC-04 | «AC-04 con una sesión abierta de antes…» | Cookie de sesión **sin caducidad** (`expires = -1`, control positivo) de una sesión válida; abre la app, cierra el perfil, lo reabre y sigue dentro con el mismo valor de cookie |
| AC-05 | «AC-05 al abrir la app tras cerrar el navegador… con el servidor fallando…» | Entra, cierra el perfil, lo reabre con `GET /api/session` respondiendo 500 (la cookie sigue en el navegador), quita el 500, recarga y está dentro |
| AC-06 | «AC-02 (US-026 AC-06) tras pulsar «Cerrar sesión»…» en `us-003.spec.ts` | **Caracterización.** Cierra la sesión, cierra el perfil, lo reabre: «Iniciar sesión», sin cookie; y una copia de la cookie ya cerrada, puesta con caducidad de 400 días, tampoco sirve |

## Pruebas de caracterización (AES 05 §2.4)

- AC-06 ya se cumple hoy (la cookie de sesión se pierde al cerrar el navegador y, además, el servidor rechaza la sesión cerrada). Está en `us-003.spec.ts` con las etiquetas `@US-003` y `@US-003-AC-02`, y `(US-026 AC-06)` en el título. Pasa en verde hoy (corrida de `@US-001` y `@US-003`: 29 pasan).
- Para que la prueba no sea vacía hoy, no basta ver «Iniciar sesión» tras reabrir (hoy lo causaría la pérdida de la cookie): la prueba vuelve a poner la cookie cerrada con caducidad larga y comprueba que el servidor la rechaza. Tras el cambio, es lo que sigue demostrando que «una sesión cerrada deja de servir para siempre».

## Casos negativos y de frontera

- Sin renovación (AC-03 API): sin cookie, cookie desconocida, base caída (503) y `GET /api/tasks`; el 503 y el cuerpo siguen siendo los de hoy.
- Frontera de la caducidad: 400 días ± 1 día; la caducidad inicial de la prueba de AC-03 es de una hora (control positivo comprobado antes de abrir la app).
- AC-04: se comprueba antes de abrir la app que la cookie parte sin caducidad.
- Ninguna prueba espera tiempo real ni usa puertos fijos; cada una crea su cuenta en su propio servidor y su propio perfil temporal, borrado al final.

## Cambios a pruebas de otras historias (para revisar línea por línea)

Solo movimientos de ayudantes a `support/session.ts` (sin cambio de comportamiento, deberían ir en un commit `struct:`):
- `us-001.spec.ts`: se quitan `repeatField` y `createButton` locales y se importan de `support/session.ts`.
- `us-003.spec.ts`: se quitan `COOKIE_NAME` y `sessionCookieOf` locales y se importan de `support/session.ts`. Además se añade la prueba de caracterización de AC-06 y los imports `BrowserProfile`.
- Ninguna aserción de otra historia cambió. Las pruebas técnicas `tests/account.rs` y `tests/login.rs` que exigen una cookie sin `Max-Age` son del programador (TASK-001).

## Confirmed RED

Contra el código actual (`796c755`):

```
AES_RED=1 AES_EXPECT_TIMEOUT=3000 PLAYWRIGHT_JSON_OUTPUT_NAME="$TEMP/red.json" npm --prefix tests/acceptance test -- --grep "@US-026(?![\w-])" --reporter=list,json
node ci/red-check.mjs "$TEMP/red.json" US-026 0 specs/US-026/US-026.md
```

```
Item: @US-026 | tests found: 8 | run: 8
  - [failed] AC-01 con la sesión iniciada con usuario y contraseña, al cerrar el navegador por completo y volver a abrir la app se sigue dentro, sin escribir la contraseña  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-01 la API recuerda la sesión: al iniciar sesión, la cookie aes_session trae una caducidad de 400 días (Max-Age=34560000), HttpOnly, SameSite=Strict y Path=/  →  Error: expect(received).toMatch(expected)
  - [failed] AC-02 con la cuenta recién creada, al cerrar el navegador por completo y volver a abrir la app se sigue dentro, sin escribir la contraseña  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-02 la API recuerda la sesión de la cuenta recién creada: POST /api/account responde 201 con la cookie de 400 días (Max-Age=34560000), HttpOnly, SameSite=Strict y Path=/  →  Error: expect(received).toMatch(expected)
  - [failed] AC-03 con una sesión a la que le queda poco tiempo en el navegador, al abrir la app el plazo empieza de nuevo: unos 400 días y la misma cookie  →  Error: expect(received).toBeGreaterThan(expected)
  - [failed] AC-03 la API renueva el plazo solo al consultar una sesión guardada: GET /api/session devuelve la misma cookie con Max-Age=34560000, y sin sesión, con una cookie desconocida, en /api/tasks o con la base caída no trae Set-Cookie  →  Error: la respuesta debe traer un solo Set-Cookie
  - [failed] AC-04 con una sesión abierta de antes (cookie sin caducidad), al abrir la app, cerrar el navegador por completo y volver a abrirla se sigue dentro, sin escribir la contraseña  →  Error: expect(locator).toBeVisible() failed
  - [failed] AC-05 al abrir la app tras cerrar el navegador por completo con el servidor fallando, la sesión no se pierde: al recargar cuando ya responde se está dentro, sin escribir la contraseña  →  Error: el fallo del servidor no debe dejar al navegador sin la cookie de sesión

| Criterion | Test | Result against the base | First line of the failure |
|---|---|---|---|
| AC-01 | AC-01 con la sesión iniciada con usuario y contraseña, al cerrar el navegador por completo y volver a abrir la app se sigue dentro, sin escribir la contraseña | failed | Error: expect(locator).toBeVisible() failed |
| AC-01 | AC-01 la API recuerda la sesión: al iniciar sesión, la cookie aes_session trae una caducidad de 400 días (Max-Age=34560000), HttpOnly, SameSite=Strict y Path=/ | failed | Error: expect(received).toMatch(expected) |
| AC-02 | AC-02 con la cuenta recién creada, al cerrar el navegador por completo y volver a abrir la app se sigue dentro, sin escribir la contraseña | failed | Error: expect(locator).toBeVisible() failed |
| AC-02 | AC-02 la API recuerda la sesión de la cuenta recién creada: POST /api/account responde 201 con la cookie de 400 días (Max-Age=34560000), HttpOnly, SameSite=Strict y Path=/ | failed | Error: expect(received).toMatch(expected) |
| AC-03 | AC-03 con una sesión a la que le queda poco tiempo en el navegador, al abrir la app el plazo empieza de nuevo: unos 400 días y la misma cookie | failed | Error: expect(received).toBeGreaterThan(expected) |
| AC-03 | AC-03 la API renueva el plazo solo al consultar una sesión guardada: GET /api/session devuelve la misma cookie con Max-Age=34560000, y sin sesión, con una cookie desconocida, en /api/tasks o con la base caída no trae Set-Cookie | failed | Error: la respuesta debe traer un solo Set-Cookie |
| AC-04 | AC-04 con una sesión abierta de antes (cookie sin caducidad), al abrir la app, cerrar el navegador por completo y volver a abrirla se sigue dentro, sin escribir la contraseña | failed | Error: expect(locator).toBeVisible() failed |
| AC-05 | AC-05 al abrir la app tras cerrar el navegador por completo con el servidor fallando, la sesión no se pierde: al recargar cuando ya responde se está dentro, sin escribir la contraseña | failed | Error: el fallo del servidor no debe dejar al navegador sin la cookie de sesión |

Traceability OK: 8 tests, all with a criterion from specs/US-026/US-026.md.
RED confirmed: the 8 tests of @US-026 ran and failed. Check above that each one fails for the expected reason.
```

Motivo de cada fallo (todos esperados):
- AC-01/AC-02/AC-04 de pantalla: tras reabrir el perfil la cookie de sesión (sin caducidad) se perdió, y no se ve «Sesión iniciada como keylor».
- AC-01/AC-02 de API: el `Set-Cookie` de hoy es `aes_session=…; HttpOnly; SameSite=Strict; Path=/`, sin `Max-Age`.
- AC-03 de pantalla: la cookie queda con la caducidad de una hora (la sesión sirve, pero el plazo no se renueva).
- AC-03 de API: `GET /api/session` con sesión guardada no trae `Set-Cookie`.
- AC-05: el navegador reabierto no tiene ya la cookie, así que el fallo del servidor no podía conservarla.

Regresión de las historias aceptadas (verde, sin cambios de comportamiento):

```
npm --prefix tests/acceptance test -- --grep "@US-001(?![\w-])|@US-003(?![\w-])"
  29 passed (10.7s)
```

## Supuestos que necesitan una decisión

| # | Supuesto | Tipo | Propuesta |
|---|---|---|---|
| 1 | AC-05 se prueba con un `500` en `GET /api/session` (la historia dice «el servidor falla»). No se afirma qué pantalla ve el dueño mientras falla: solo que la cookie sigue en el navegador y que, al recargar con el servidor sano, está dentro. Un corte de conexión (sin respuesta) no se prueba por separado | Visible (qué ve el dueño con el servidor caído no está definido en esta historia) | Dejarlo así: la pantalla de fallo es la de EN-001/US-002 y no cambia aquí. Si el orquestador quiere cubrir el corte de conexión, es una prueba más con `route.abort` |
| 2 | «Unos 400 días» se comprueba como 400 días ± 1 día, tanto en el almacén del navegador como (en la API) con `Max-Age=34560000` exacto, que es lo que fija el contrato | Interno | Aceptar |
| 3 | AC-04 representa «una sesión de antes» con una cookie de una sesión válida puesta **sin caducidad** (`expires = -1`), que es lo que tenían las sesiones de antes según el contrato. No se prueba con un servidor de la versión anterior | Interno | Aceptar (es lo que indica plan.md) |
| 4 | El perfil de Chromium es headless y se abre con `baseURL` del worker; cada prueba usa su propia carpeta temporal | Interno | Aceptar |
| 5 | La prueba de caracterización AC-06 incluye, además de «Iniciar sesión» tras reabrir, la copia de la cookie cerrada con caducidad larga, para que no sea vacía hoy | Interno | Aceptar |
| 6 | Se movieron ayudantes locales (`repeatField`, `createButton`, `COOKIE_NAME`, `sessionCookieOf`) a `support/session.ts` y se tocaron `us-001.spec.ts` y `us-003.spec.ts` solo en imports. Hay que separarlo en un commit `struct:` | Interno | El orquestador lo revisa línea por línea y lo separa del commit `test:` |
| 7 | `GET /api/tasks` con sesión válida responde 200 sin `Set-Cookie`; se usa para comprobar que otras rutas no renuevan la cookie. La renovación del `DELETE` no se repite aquí (ya la cubre US-003 AC-02) | Interno | Aceptar |
