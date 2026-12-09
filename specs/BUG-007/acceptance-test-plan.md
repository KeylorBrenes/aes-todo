# BUG-007 — Plan de pruebas de aceptación

Defecto T1 (sin `plan.md`): la fuente es `specs/BUG-007/BUG-007.md` y el contrato de interfaz de US-002 y US-025 (aviso `role="alert"`, región `aria-live="polite"` sin `role="status"` para el final, textos de la pantalla).

## Pruebas

Archivo: `tests/acceptance/tests/bug-007.spec.ts`, etiqueta `@BUG-007`, título con `BUG-007` al inicio. Una prueba por cada final posible del intento en curso (todas con el mismo escenario):

1. Primer POST interceptado: 429 con `retryAfter` 2 (la cuenta regresiva, reloj simulado con `page.clock`).
2. Con la cuenta en marcha se escribe la contraseña y se pulsa «Iniciar sesión»; el segundo POST queda retenido.
3. `runFor(2 s)`: la cuenta llega a 0 y el aviso desaparece (ancla).
4. Se suelta la respuesta. Final de cada prueba: rechazo 401 (servidor real), nuevo bloqueo 429 (30 s), fallo 503, fallo 500, fallo de conexión (`abort`).
5. Ancla positiva: se ve el aviso de ese resultado. Después: la región viva del final queda con texto vacío, no hay en la página «Ya se puede intentar de nuevo.», y sigue así tras `runFor(5 s)`.

| Criterio | Pruebas |
|---|---|
| BUG-007 | 5 (rechazo, nuevo bloqueo, 503, 500, fallo de conexión) |

Ninguna es de caracterización: todas fallan hoy. Casos negativos y de borde cubiertos: los cinco finales del criterio; que el texto no reaparezca con el paso del tiempo.

## Cambio en otro elemento (solo mover, sin cambiar aserciones)

Para no copiar ayudantes (AES 05 §3.2) se movieron de `tests/acceptance/tests/us-025.spec.ts` a `tests/acceptance/support/lockout.ts`, exportados y sin cambios de cuerpo: `tooManyAttempts`, `serverFailure`, `openApp`, `startLockout`, `finishRegion`. `us-025.spec.ts` los importa. Ninguna aserción de US-025 cambió; es un movimiento de código que debería ir en un commit `struct:` aparte del `test:` de BUG-007. Las 11 pruebas de `@US-025` siguen en verde (ver abajo).

## Confirmed RED

Comando: `AES_RED=1 AES_EXPECT_TIMEOUT=3000 PLAYWRIGHT_JSON_OUTPUT_NAME="$TEMP/red.json" bash .claude/scripts/aes-lock.sh servers -- npm --prefix tests/acceptance test -- --grep "@BUG-007(?![\w-])" --reporter=list,json`, y después `node ci/red-check.mjs "$TEMP/red.json" BUG-007 0 specs/BUG-007/BUG-007.md`:

```
Item: @BUG-007 | tests found: 5 | run: 5

| Criterion | Test | Result against the base | First line of the failure |
|---|---|---|---|
| BUG-007 | BUG-007 ... termina con un rechazo («Usuario o contraseña incorrectos»), el texto oculto «Ya se puede intentar de nuevo.» no queda en la pantalla | failed | Error: expect(locator).toHaveText(expected) failed |
| BUG-007 | BUG-007 ... termina con un nuevo bloqueo, ... | failed | Error: expect(locator).toHaveText(expected) failed |
| BUG-007 | BUG-007 ... termina con un fallo del servidor (503), ... | failed | Error: expect(locator).toHaveText(expected) failed |
| BUG-007 | BUG-007 ... termina con un fallo del servidor (500), ... | failed | Error: expect(locator).toHaveText(expected) failed |
| BUG-007 | BUG-007 ... termina con un fallo de la conexión, ... | failed | Error: expect(locator).toHaveText(expected) failed |

Traceability OK: 5 tests, all with a criterion from specs/BUG-007/BUG-007.md.
RED confirmed: the 5 tests of @BUG-007 ran and failed.
```

Razón de cada fallo (la esperada): las cinco fallan en la misma línea (`bug-007.spec.ts:144`, `expect(finishRegion).toHaveText('')`) después de ver el aviso del resultado, con `Received: "Ya se puede intentar de nuevo."` en `<p aria-live="polite" class="visually-hidden">`. Es exactamente el defecto.

Regresión: `--grep "@US-025(?![\w-])"` → 11 passed (verde, tras mover los ayudantes).

## Supuestos que necesitan decisión

1. **Interno.** La región se identifica con `[aria-live="polite"]:not([role="status"])` y «vacío» con `toHaveText('')`, como en US-025 (AC-05), más `getByText('Ya se puede intentar de nuevo.')` con cero coincidencias. Propuesta: mantenerlo.
2. **Interno.** El rechazo lo atiende el servidor real (contraseña incorrecta → 401); los demás finales se simulan en el navegador porque el servidor usa el reloj real. Propuesta: mantenerlo.
3. **Interno.** La prueba no exige que el texto oculto diga «Ya se puede intentar de nuevo.» mientras el intento sigue en curso (el criterio solo pide el estado final); solo exige que el aviso de la cuenta ya no esté. Así el arreglo puede decidir libremente qué hacer durante la espera. Propuesta: mantenerlo.
4. **Interno.** Tras el resultado se avanza 5 s con `page.clock.runFor` para comprobar que el texto no reaparece. Si el nuevo bloqueo (30 s) llega a su fin, el texto legítimo volvería, pero 5 s no lo alcanzan. Propuesta: mantenerlo.
5. **Interno.** Las etiquetas son solo `@BUG-007` (el defecto tiene un solo criterio, sin `AC-NN`), como en las pruebas de BUG-001..003. Propuesta: mantenerlo.

No hay supuestos visibles.
