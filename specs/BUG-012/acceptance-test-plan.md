# BUG-012 — Plan de pruebas de aceptación

Fuente: `specs/BUG-012/BUG-012.md` (criterio único «BUG-012» y las decisiones D-03 y D-04) y el contrato
de interfaz de US-007 (`POST /api/tasks/{id}/delete` y `/restore`, el botón «Eliminar», el aviso
«Tarea eliminada.» con «Deshacer» / «Deshaciendo…» y los avisos de fallo). No se leyó código de producción.

Escena de todas las pruebas: tres tareas pendientes; A es la del medio y B la de arriba. Se elimina A, se
pulsa «Deshacer» (el primer intento queda en curso: respuesta retenida o con fallo) y, mientras se lee
«Deshaciendo…», se elimina B con el teclado (el aviso pasa a B y el foco queda en su «Deshacer»).
Archivo: `tests/acceptance/tests/bug-012.spec.ts`; la escena la arma `undoInProgressThenDeleteOther`
(`tests/acceptance/support/delete.ts`, compartida con la prueba de caracterización).

## Pruebas

| Prueba | Etiquetas | Qué comprueba |
|---|---|---|
| BUG-012 si A se recupera (respuesta retenida)… | `@BUG-012` | Tras recuperar A, vuelve a su lugar (antes de la que no se tocó, no al final) sin recargar; el aviso sigue siendo el de B con su «Deshacer», el foco ahí y sin textos nuevos («Tarea recuperada.») ni alertas; los 8 s de B no cambian (7,999 s visible, 8 s se va); al recargar A sigue y B sigue eliminada (también en la base) |
| BUG-012 si el primer intento de deshacer A falla y el reintento la recupera… | `@BUG-012` | Lo mismo con el reintento a 1 s (reloj simulado), sin la parte de los 8 s |
| BUG-012 si la sesión venció cuando se responde el deshacer de A… | `@BUG-012` | La app vuelve a la pantalla de entrar, sin alertas ni avisos, sin reintentos; al entrar de nuevo A y B siguen eliminadas |

### Pruebas de caracterización (no pueden fallar hoy)
| Prueba | Etiquetas | Por qué |
|---|---|---|
| AC-08 (BUG-012, D-04) si deshacer A falla en los tres intentos cuando el aviso ya es de B… (en `tests/us-007.spec.ts`) | `@US-007`, `@US-007-AC-08` | Hoy ya ocurre: A sigue eliminada, sin ningún mensaje y el aviso sigue siendo el de B. Va en la suite de US-007, que es dueña del comportamiento de «Deshacer», con su etiqueta y el criterio AC-08 (fallo al deshacer), porque `red-check` exige que toda prueba `@BUG-012` falle. Corre en el CI de US-007 como regresión. Pasa en verde hoy (5/5 de `@US-007-AC-08`) |

Cambios fuera de `bug-012.spec.ts` (revisar por el orquestador): `support/delete.ts` agrega
`undoInProgressThenDeleteOther`, `expectNoticeStillB` y el tipo `UndoScene` (solo se agrega); `us-007.spec.ts`
agrega esa prueba al final y dos imports. No se modificó ninguna aserción existente.

### Casos negativos y de borde
- Fallo en los tres intentos con el aviso en B (D-04): caracterización arriba.
- Sesión vencida con el aviso en B (D-04): tercera prueba.
- Respuesta retenida frente a primer intento fallido (reintento): dos rutas distintas de «en curso».
- No se prueba «Deshacer» sin otra eliminación de por medio (US-007) ni la papelera (US-015): fuera de alcance.

## Confirmed RED

Contra el código actual (`AES_RED=1 AES_EXPECT_TIMEOUT=3000`):

```
Item: @BUG-012 | tests found: 3 | run: 3
  - [failed] BUG-012 si A se recupera (respuesta retenida) cuando el aviso ya es de B, … →  Error: expect(received).toEqual(expected) // deep equality
  - [failed] BUG-012 si el primer intento de deshacer A falla y el reintento la recupera cuando el aviso ya es de B, … →  Error: expect(received).toEqual(expected) // deep equality
  - [failed] BUG-012 si la sesión venció cuando se responde el deshacer de A con el aviso ya en B, … →  Error: expect(locator).toBeVisible() failed

| Criterion | Test | Result against the base | First line of the failure |
|---|---|---|---|
| BUG-012 | BUG-012 si A se recupera (respuesta retenida) cuando el aviso ya es de B, … | failed | Error: expect(received).toEqual(expected) // deep equality |
| BUG-012 | BUG-012 si el primer intento de deshacer A falla y el reintento la recupera cuando el aviso ya es de B, … | failed | Error: expect(received).toEqual(expected) // deep equality |
| BUG-012 | BUG-012 si la sesión venció cuando se responde el deshacer de A con el aviso ya en B, … | failed | Error: expect(locator).toBeVisible() failed |

Traceability OK: 3 tests, all with a criterion from specs/BUG-012/BUG-012.md.
RED confirmed: the 3 tests of @BUG-012 ran and failed. Check above that each one fails for the expected reason.
```

(Los títulos se abrevian con «…»; la salida completa de `red-check.mjs` los trae enteros.)

Motivo de cada fallo, esperado en los tres: las dos primeras fallan en la espera de que la lista sea
`[A, la que no se tocó]` (llega solo `[la que no se tocó]`: la pantalla descarta la respuesta, es el
defecto); la tercera no encuentra la pantalla de entrar (la respuesta 401 también se descarta). Todo el
armado de la escena (eliminar A, «Deshaciendo…», eliminar B, aviso en B con el foco) pasa antes de esa
línea.

## Supuestos que necesitan una decisión

| # | Supuesto | Tipo | Opción propuesta |
|---|---|---|---|
| 1 | Con la sesión vencida (D-04), «como siempre» se entiende como en US-007 AC-13: pantalla de entrar, sin alertas, sin reintentos, y al entrar de nuevo A y B siguen eliminadas. Hoy esa prueba falla, es decir, el código actual tampoco lleva a entrar en este caso | visible | Mantener: es lo que dice D-04 |
| 2 | «Sus 8 s» del aviso de B: la respuesta de A no reinicia ni detiene su cuenta; vence 8 s después de eliminar B (la prueba no deja correr el reloj entre eliminar B y recuperar A, así que se comprueba 7,999 s visible y 8 s fuera) | visible | Mantener |
| 3 | «El foco donde estaba» = el «Deshacer» del aviso de B (donde queda tras eliminar B con el teclado, AC-12 de US-007); recuperar A no lo mueve al «Eliminar» de A | visible | Mantener |
| 4 | «A vuelve a su lugar» = la posición que le toca por su orden normal de la lista (entre las pendientes: antes de la de abajo, no al final) | visible | Mantener |
| 5 | La prueba de «falla tras tres intentos» queda en la suite de US-007 con `@US-007-AC-08` y título «AC-08 (BUG-012, D-04)…», no en `@BUG-012`, porque ya pasa hoy | internal | El orquestador confirma esa ubicación; la alternativa es `.verify`, que no aplica (es de interfaz) |
| 6 | La escena elimina B con el teclado (`deleteWithKeyboard`) para poder comprobar el foco; el «en curso» se logra con la respuesta retenida (`hold`) o con un primer intento caído y reintento a 1 s | internal | Mantener |
| 7 | Etiquetas solo `@BUG-012` (como `bug-009.spec.ts`), sin la de US-007, para no correr estas pruebas en la regresión del item original | internal | Mantener |
