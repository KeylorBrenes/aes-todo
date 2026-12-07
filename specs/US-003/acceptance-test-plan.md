# Plan de pruebas de aceptación — US-003

[Para los agentes: orquestador, QA, programador y verificador. Se elimina en el cierre.]

- **Historia:** [US-003](US-003.md) · **Contrato:** [plan.md](plan.md)
- **Archivo:** `tests/acceptance/tests/us-003.spec.ts` (14 pruebas, todas con `@US-003` y `@US-003-AC-NN`)
- **Funcionalidades del mapa** (`docs/feature-map.md` aún no tiene entradas): «cerrar sesión», «la pantalla con la sesión iniciada», «iniciar sesión» (solo como punto de partida).
- **Comandos de verificación (`.verify`):** ninguno; todos los criterios se comprueban con pruebas de aceptación.
- **Pruebas de otros elementos:** no se tocó ninguna. Ninguna prueba aceptada de US-001, US-002, EN-001 ni ST-001 usa `DELETE /api/session` ni el texto «Cerrar sesión», así que su regresión no cambia.

## Aislamiento
Cada prueba arranca su propio servidor con una base vacía (`fixtures/app.ts`), crea su cuenta y sus sesiones; no hay conteos globales ni dependencia entre pruebas. Cada ausencia se comprueba después de un ancla positiva («Iniciar sesión», el aviso o «Conectado con el servidor» visibles).

## Criterio → pruebas
| Criterio | Pruebas |
|---|---|
| AC-01 | Pantalla: usuario, botón, línea de conexión, sin avisos y el foco no se mueve al recargar |
| AC-02 | Pantalla: un clic sin confirmación, «Iniciar sesión» con campos vacíos y foco en «Usuario», sin usuario, recarga sigue fuera, se puede volver a entrar. API: 204 sin cuerpo, `Set-Cookie` que borra `aes_session`, `GET` posterior con `username: null` |
| AC-03 | Navegador: control positivo (la copia sirve antes de cerrar) y después de cerrar un contexto nuevo con la copia ve «Iniciar sesión». API: igual con la cookie enviada a mano |
| AC-04 | Navegador: dos contextos, se cierra en uno y el otro sigue dentro al recargar. API: dos sesiones, `DELETE` en una no afecta a la otra |
| AC-05 | Pantalla con `DELETE` interceptado en 503, 500, 200 y conexión abortada: sigue dentro, aviso `role="alert"`, foco en el botón, tras recargar sigue dentro; con el servidor disponible el aviso desaparece y sale |
| AC-06 | Navegador: dos pestañas del mismo contexto, la segunda ve «Iniciar sesión» sin aviso. API: 204 idéntico sin cookie, con cookie desconocida y con sesión ya cerrada |
| AC-07 | axe WCAG 2.2 AA en escritorio y a 360 px, con y sin aviso; sin desplazamiento horizontal; cerrar con teclado (Tab + Enter) con el foco en «Usuario»; reintentar con el aviso solo con teclado (Enter y barra espaciadora) |

## Pruebas de caracterización
Ninguna. Todo lo que pide la historia es comportamiento nuevo.

## Casos negativos y de borde incluidos
- Cookie desconocida, sin cookie y sesión ya cerrada: mismo 204 y misma cookie (idempotencia; nunca 401).
- Respuesta 200 a `DELETE` tratada como fallo (contrato: «cualquier respuesta que no sea 204»).
- Copia de la cookie usada antes y después de cerrar (control positivo).
- Otra sesión guardada que debe seguir valiendo (D-03).

## No cubierto con aceptación
- `503 database_unavailable` sin `Set-Cookie` cuando falla la base (contrato de API): no se puede provocar desde el navegador ni la API sin romper la base del servidor de la prueba; corresponde a la prueba técnica del servidor (programador).
- `PUT`/`PATCH /api/session` → 405 «como hasta ahora»: es comportamiento ya existente y ningún criterio lo pide; no se escribió prueba (se evita una prueba que no puede fallar).

## Confirmed RED

Comandos desde la raíz del repo, contra el código actual (`5ee5b0f`):

```
PLAYWRIGHT_JSON_OUTPUT_NAME="$TEMP/red.json" bash .claude/scripts/aes-lock.sh servers -- npm --prefix tests/acceptance test -- --grep "@US-003(?![\w-])" --reporter=list,json
node ci/red-check.mjs "$TEMP/red.json" US-003 0 specs/US-003/US-003.md
```

Salida textual de `red-check.mjs`:

```
Item: @US-003 | tests found: 14 | run: 14
  - [failed] AC-01 ... Error: expect(locator).toBeVisible() failed
  (14 líneas, todas «failed»)

| Criterion | Test | Result against the base | First line of the failure |
|---|---|---|---|
| AC-01 | AC-01 con la sesión iniciada se ve con qué usuario se está dentro y el botón «Cerrar sesión», y al recargar el foco no se mueve | failed | Error: expect(locator).toBeVisible() failed |
| AC-02 | AC-02 al pulsar «Cerrar sesión» se ve de inmediato «Iniciar sesión» con los campos vacíos y el foco en «Usuario», ya no se ve el usuario, al recargar sigue fuera y se puede volver a entrar | failed | Error: expect(locator).toBeVisible() failed |
| AC-02 | AC-02 la API cierra la sesión con 204 sin cuerpo, borra la cookie aes_session y la sesión deja de valer | failed | Error: expect(received).toBe(expected) // Object.is equality |
| AC-03 | AC-03 la copia de la cookie de sesión de ese navegador deja de servir al cerrar la sesión: quien la usa ve «Iniciar sesión» | failed | Error: expect(locator).toBeVisible() failed |
| AC-03 | AC-03 la API no reconoce la sesión cerrada aunque se envíe la cookie copiada antes de cerrarla | failed | Error: expect(received).toBe(expected) // Object.is equality |
| AC-04 | AC-04 con la sesión iniciada en dos navegadores, al cerrarla en uno se sale de ese y en el otro se sigue dentro al recargar | failed | Error: expect(locator).toBeVisible() failed |
| AC-04 | AC-04 la API cierra solo la sesión de la cookie enviada: las demás sesiones guardadas siguen valiendo | failed | Error: expect(received).toBe(expected) // Object.is equality |
| AC-05 | AC-05 si el servidor falla o no hay conexión se sigue dentro con «No se pudo cerrar la sesión. Intentar de nuevo.», el foco queda en el botón y al reintentar con el servidor disponible el aviso desaparece y se sale | failed | Error: expect(locator).toBeVisible() failed |
| AC-06 | AC-06 con la app abierta en dos pestañas del mismo navegador, al cerrar la sesión en la otra después de cerrarla en una se ve «Iniciar sesión» sin ningún aviso | failed | Error: expect(locator).toBeVisible() failed |
| AC-06 | AC-06 la API responde el mismo 204 con la cookie borrada si no hay sesión: sin cookie, con una cookie desconocida o con una ya cerrada | failed | Error: expect(received).toBe(expected) // Object.is equality |
| AC-07 | AC-07 en escritorio la pantalla con la sesión iniciada, con y sin el aviso, no tiene incumplimientos WCAG 2.2 AA | failed | Error: expect(locator).toBeVisible() failed |
| AC-07 | AC-07 en un celular de 360 px la pantalla con la sesión iniciada, con y sin el aviso, no tiene incumplimientos WCAG 2.2 AA ni desplazamiento horizontal | failed | Error: expect(locator).toBeVisible() failed |
| AC-07 | AC-07 la sesión se puede cerrar solo con el teclado y después el foco queda en «Usuario» | failed | Error: expect(locator).toBeVisible() failed |
| AC-07 | AC-07 con el aviso visible se puede reintentar solo con el teclado (barra espaciadora) y salir | failed | Error: expect(locator).toBeVisible() failed |

Traceability OK: 14 tests, all with a criterion from specs/US-003/US-003.md.
RED confirmed: the 14 tests of @US-003 ran and failed. Check above that each one fails for the expected reason.
```

Motivo real de cada fallo (leído del JSON de Playwright):

| Pruebas | Motivo | ¿Esperado? |
|---|---|---|
| 9 pruebas de pantalla (AC-01, AC-02 pantalla, AC-03 navegador, AC-04 navegador, AC-05, AC-06 pestañas, AC-07 ×4) | `getByRole('button', { name: 'Cerrar sesión' })` no existe tras iniciar sesión | Sí: el botón aún no existe |
| 5 pruebas de API (AC-02, AC-03, AC-04, AC-06) | `DELETE /api/session` responde **405**, se esperaba 204 | Sí: la ruta aún no existe |

Límite conocido: como las pruebas de pantalla fallan ya al confirmar el botón, sus aserciones posteriores (foco, avisos, recarga) no se han ejercitado contra el código real; se validarán cuando el programador entregue TASK-001.

## Supuestos que necesitan decisión
| # | Supuesto | Tipo | Propuesta |
|---|---|---|---|
| S-1 | El `Set-Cookie` de borrado se valida por atributos (`aes_session=;`, `HttpOnly`, `SameSite=Strict`, `Path=/`, `Max-Age=0`) sin exigir el orden ni la capitalización exactos del contrato, y exige un único `Set-Cookie` | Interno | Mantener: comprueba lo que importa sin atar el formato |
| S-2 | AC-01 comprueba que al recargar el foco no está en «Cerrar sesión» (contrato: «Al cargar la página, el foco no se mueve») | Interno | Mantener; viene del contrato, no de un criterio nuevo. Si el orquestador prefiere, se quita |
| S-3 | AC-05 trata un `200` a `DELETE` como fallo y exige que el foco quede en «Cerrar sesión» tras el fallo (ambos del contrato, no de la historia) | Interno | Mantener; el foco en el botón es la base de la prueba de teclado de AC-07 |
| S-4 | AC-06 supone que la otra pestaña no cambia sola tras cerrar en la primera (fuera de alcance de la historia) y la prueba lo comprueba antes de pulsar | Visible (comportamiento entre pestañas) | Mantener: sigue lo declarado fuera de alcance. Si el humano quisiera que la pestaña cambie sola, sería otra historia |
| S-5 | La prueba de teclado con aviso usa Enter y barra espaciadora; la historia solo dice «se puede cerrar con el teclado» | Interno | Mantener: ambos son la activación normal de un `<button>` |
| S-6 | El caso de `503 database_unavailable` sin `Set-Cookie` no se prueba por aceptación (no hay forma de romper la base desde el contrato) | Interno | Que lo cubra la prueba técnica del servidor en TASK-001 |
| S-7 | Las pruebas de API de AC-02, AC-03, AC-04 y AC-06 derivan de esos criterios aunque describen el contrato de `DELETE /api/session`, no pantalla | Interno | Mantener: la historia pide que una sesión cerrada deje de servir (AC-03) y la idempotencia sostiene AC-06 |
