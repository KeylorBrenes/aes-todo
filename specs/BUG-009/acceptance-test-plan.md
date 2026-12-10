# BUG-009 — Plan de pruebas de aceptación

Fuente: `specs/BUG-009/BUG-009.md` (no hay `plan.md`: el contrato es el criterio y las rutas ya
existentes de US-008 y US-006). Archivo: `tests/acceptance/tests/bug-009.spec.ts`, etiqueta `@BUG-009`.
Sin pruebas de interfaz (fuera de alcance) y sin comandos de verificación.

## Pruebas

| Criterio | Prueba | Tipo |
|---|---|---|
| BUG-009 | Iniciar con el número mal escrito (`+N`, `0N`, `00N`, `+0N`, con N = 2 en la base nueva) responde 404 `not_found` «La tarea no existe»; ninguna tarea cambia; con `N` bien escrito responde 200 | Reproducción del defecto (no es de caracterización) |
| BUG-009 | Cambiar el texto con el número mal escrito responde 404 `not_found` «La tarea no existe»; ningún texto cambia; con `N` bien escrito responde 200 y el texto cambia | Reproducción del defecto (no es de caracterización) |

Casos negativos y de frontera: se prueban cuatro formas mal escritas por ruta (signo, un cero, dos
ceros, signo y cero). La segunda tarea de la cuenta (id 2) es el objetivo y la primera sirve de
testigo de que nada más cambia. Se comparan las listas completas de esa cuenta (propia de la
prueba, base nueva): no se compara ningún total global. La parte «con el número bien escrito
sigue funcionando» va al final de cada prueba, después de verificar que las formas mal escritas
no cambiaron nada (así el éxito final no puede venir de un cambio previo).

Los casos `-2`, `abc`, `1.5`, `0` y desbordes ya están cubiertos por `@US-008-AC-01` y no se repiten.

## Confirmed RED

Comando: `AES_RED=1 AES_EXPECT_TIMEOUT=3000 PLAYWRIGHT_JSON_OUTPUT_NAME="$TEMP/red.json" npm --prefix tests/acceptance test -- --grep "@BUG-009(?![\w-])" --reporter=list,json`

Ambas fallan por la razón esperada: esperaban 404 y el servidor respondió 200 (inicia la tarea o
cambia el texto con `+2`).

```
Item: @BUG-009 | tests found: 2 | run: 2
  - [failed] BUG-009 iniciar una tarea con su número escrito con signo «+» o con ceros a la izquierda responde 404 not_found («La tarea no existe») y la tarea no se inicia; con el número bien escrito se inicia  →  Error: POST /api/tasks/+2/start
  - [failed] BUG-009 cambiar el texto de una tarea con su número escrito con signo «+» o con ceros a la izquierda responde 404 not_found («La tarea no existe») y el texto no cambia; con el número bien escrito se cambia  →  Error: PATCH /api/tasks/+2

| Criterion | Test | Result against the base | First line of the failure |
|---|---|---|---|
| BUG-009 | BUG-009 iniciar una tarea con su número escrito con signo «+» o con ceros a la izquierda responde 404 not_found («La tarea no existe») y la tarea no se inicia; con el número bien escrito se inicia | failed | Error: POST /api/tasks/+2/start |
| BUG-009 | BUG-009 cambiar el texto de una tarea con su número escrito con signo «+» o con ceros a la izquierda responde 404 not_found («La tarea no existe») y el texto no cambia; con el número bien escrito se cambia | failed | Error: PATCH /api/tasks/+2 |

Traceability OK: 2 tests, all with a criterion from specs/BUG-009/BUG-009.md.
RED confirmed: the 2 tests of @BUG-009 ran and failed. Check above that each one fails for the expected reason.
```

`BASE_REF=origin/dev bash ci/aes-guard.sh --helpers`: `AES guard (tests): OK`. No se tocó la prueba
de ningún otro elemento; no hay comandos `.verify`.

## Supuestos que necesitan una decisión

| # | Supuesto | Tipo | Propuesta |
|---|---|---|---|
| 1 | El mensaje se comprueba exacto: `La tarea no existe` (sin punto final), como en el criterio y en `docs/design-catalog.md`. | interno | Mantenerlo: es el texto que el criterio cita. |
| 2 | Las formas mal escritas probadas son `+N`, `0N`, `00N` y `+0N`. Cubren los ejemplos del criterio (`+2`, `002`, `02`) más la combinación. No se prueba la forma codificada `%2B2` (que el servidor decodifica a `+2`): el criterio habla de cómo está escrito el número en la dirección y no la menciona. | visible (qué direcciones se rechazan) | Dejarla fuera; si se quiere que también responda 404, añadir un criterio. |
| 3 | El éxito del PATCH con el número bien escrito se comprueba por el estado 200 y por el texto que entrega después `GET /api/tasks`, no por la forma del cuerpo de la respuesta del PATCH (el criterio no la fija). | interno | Mantenerlo. |
| 4 | Se asume que el servidor responde 404 (no 405) a estas rutas con el número mal escrito, igual que ya hace con `abc` o `-1` (US-008 AC-01). | visible | Es lo que dice el criterio; sin cambio. |
