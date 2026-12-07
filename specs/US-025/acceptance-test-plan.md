# Plan de pruebas de aceptación — US-025

[Para los agentes: orquestador, QA, programador y verificador (03 §1.2). Se elimina en el cierre.]

- **Historia:** [US-025](US-025.md)
- **Contrato usado:** [plan.md](plan.md) (aviso `role="alert"` con «N segundos», región `aria-live="polite"` sin `role="status"` para el final, `aria-live="off"` en el número) y textos de [US-002](../US-002/US-002.md).
- **Archivo nuevo:** `tests/acceptance/tests/us-025.spec.ts` (11 pruebas).
- **Comandos de verificación:** ninguno; los siete criterios se comprueban con pruebas de aceptación.

## Vocabulario del mapa de funcionalidades

Las pruebas usan las palabras del usuario del mapa (`docs/feature-map.md`): «Iniciar sesión», «el aviso de espera», «la cuenta atrás», «los campos de usuario y contraseña».

## Pruebas creadas

| Criterio | Prueba (archivo: título) | ¿Caracterización? |
|---|---|---|
| AC-01 | `us-025.spec.ts`: «AC-01 el número baja de uno en uno cada segundo, con «1 segundo» en singular, sin recargar la página y conservando lo escrito y el cursor» | No |
| AC-02 | `us-025.spec.ts`: «AC-02 al llegar a 0 el aviso desaparece y se entra con la contraseña correcta» (reloj simulado) | No |
| AC-02 | `us-025.spec.ts`: «AC-02 con LOGIN_LOCKOUT_SECONDS=4 › AC-02 de punta a punta, al terminar la espera real el aviso desaparece y se entra con la contraseña correcta» (servidor real; sin margen tras el aviso: el navegador empieza a contar después que el servidor, así que al llegar a 0 el servidor ya permite entrar) | No |
| AC-03 | `us-025.spec.ts`: «AC-03 con los campos completos, pulsar «Iniciar sesión» durante la espera no entra y la cuenta sigue visible hasta la respuesta, que la reinicia con el tiempo del servidor» | No |
| AC-03 | `us-025.spec.ts`: «AC-03 con un campo vacío, pulsar «Iniciar sesión» durante la espera no envía nada, avisa del campo y la cuenta sigue desde donde iba» | No |
| AC-04 | `us-025.spec.ts`: «AC-04 al volver a la pestaña tras una pausa se ve el tiempo que falta de verdad y, si la espera ya pasó, no hay aviso» | No |
| AC-05 | `us-025.spec.ts`: «AC-05 el aviso se anuncia al aparecer, no cada segundo y, al terminar, se anuncia «Ya se puede intentar de nuevo.» sin verse en pantalla» | No |
| AC-06 | `us-025.spec.ts`: «AC-06 en escritorio, con la cuenta en marcha y terminada, no hay incumplimientos de WCAG 2.2 AA» | No |
| AC-06 | `us-025.spec.ts`: «AC-06 en un celular de 360 px, con la cuenta en marcha y terminada, no hay incumplimientos de WCAG 2.2 AA ni desplazamiento horizontal» | No |
| AC-06 | `us-025.spec.ts`: «AC-06 la cuenta atrás se puede completar solo con el teclado» | No |
| AC-07 | `us-025.spec.ts`: «AC-07 durante la espera, si el servidor falla o no hay conexión se ve «No se pudo iniciar sesión. Intentar de nuevo.» en lugar de la cuenta, lo escrito se conserva y la cuenta reemplazada no vuelve» | Mixta: el manejo de 500/503/red ya existe (US-002); la parte nueva, y la que deja la prueba en RED, es que la cuenta reemplazada no vuelve ni anuncia su final (región del final ausente hoy). |

No hay pruebas de caracterización puras: todas las pruebas fallan contra el código actual por la funcionalidad nueva de US-025 (ver «RED confirmado»).

## Casos negativos y de borde cubiertos

- **Determinismo:** el reloj se instala antes de `goto` y se detiene con `page.clock.pauseAt` en una hora posterior antes de provocar el 429 (`install` no detiene el reloj: sigue en tiempo real). Así los números exactos no dependen de lo que tarde la CI.
- **Singular:** «1 segundo» al llegar a 1 (AC-01, AC-05).
- **Campo vacío durante la espera:** no se envía ninguna petición, la cuenta no se borra y, tras el clic, sigue bajando desde donde iba (59 → 58) (AC-03, D-03).
- **Respuesta tardía:** con los campos completos, la cuenta sigue visible hasta la respuesta y se reinicia con el `retryAfter` del servidor; después vuelve a bajar (30 → 29) (AC-03).
- **Sin conexión y fallos 500/503:** reemplazan la cuenta por el aviso de fallo, conservan lo escrito y no anuncian el final de la cuenta reemplazada (AC-07).
- **Pausa del equipo:** los temporizadores no se ejecutan durante la pausa y, al volver, el tiempo es el real; si la espera pasó, no hay aviso (AC-04).
- **Anuncio:** el número va bajo `aria-live="off"` y el texto fijo no cambia; la región del final existe vacía desde el inicio, contiene el texto al terminar y está recortada a 1 px; cada respuesta 429 inserta un `alert` nuevo (el nodo anterior deja de estar) y el siguiente envío del formulario vacía la región del final (AC-05).
- **Accesibilidad:** axe con las etiquetas WCAG 2.2 AA en escritorio y en 360 px, en marcha y terminada; sin desplazamiento horizontal; flujo completo solo con teclado (AC-06).

## RED confirmado

Comando (desde la raíz del repositorio, contra el código actual):

```bash
AES_RED=1 AES_EXPECT_TIMEOUT=3000 PLAYWRIGHT_JSON_OUTPUT_NAME="$TEMP/red-us025.json" \
  npm --prefix tests/acceptance test -- --grep "@US-025(?![\w-])" --reporter=list,json
node ci/red-check.mjs "$TEMP/red-us025.json" US-025 0 specs/US-025/US-025.md
```

Salida real de `red-check.mjs`:

```text
Item: @US-025 | tests found: 11 | run: 11
  - [failed] AC-01 el número baja de uno en uno cada segundo, con «1 segundo» en singular, sin recargar la página y conservando lo escrito y el cursor  →  Error: expect(locator).toHaveText(expected) failed
  - [failed] AC-02 al llegar a 0 el aviso desaparece y se entra con la contraseña correcta  →  Error: expect(locator).toHaveText(expected) failed
  - [failed] AC-03 con los campos completos, pulsar «Iniciar sesión» durante la espera no entra y la cuenta sigue visible hasta la respuesta, que la reinicia con el tiempo del servidor  →  Error: expect(locator).toHaveText(expected) failed
  - [failed] AC-03 con un campo vacío, pulsar «Iniciar sesión» durante la espera no envía nada, avisa del campo y la cuenta sigue desde donde iba  →  Error: expect(locator).toHaveText(expected) failed
  - [failed] AC-04 al volver a la pestaña tras una pausa se ve el tiempo que falta de verdad y, si la espera ya pasó, no hay aviso  →  Error: expect(locator).toHaveText(expected) failed
  - [failed] AC-05 el aviso se anuncia al aparecer, no cada segundo y, al terminar, se anuncia «Ya se puede intentar de nuevo.» sin verse en pantalla  →  Error: expect(locator).toHaveCount(expected) failed
  - [failed] AC-06 en escritorio, con la cuenta en marcha y terminada, no hay incumplimientos de WCAG 2.2 AA  →  Error: expect(locator).toHaveCount(expected) failed
  - [failed] AC-06 en un celular de 360 px, con la cuenta en marcha y terminada, no hay incumplimientos de WCAG 2.2 AA ni desplazamiento horizontal  →  Error: expect(locator).toHaveCount(expected) failed
  - [failed] AC-06 la cuenta atrás se puede completar solo con el teclado  →  Error: expect(locator).toHaveCount(expected) failed
  - [failed] AC-07 durante la espera, si el servidor falla o no hay conexión se ve «No se pudo iniciar sesión. Intentar de nuevo.» en lugar de la cuenta, lo escrito se conserva y la cuenta reemplazada no vuelve  →  Error: expect(locator).toHaveText(expected) failed
  - [failed] AC-02 de punta a punta, al terminar la espera real el aviso desaparece y se entra con la contraseña correcta  →  Error: expect(locator).toHaveCount(expected) failed

| Criterion | Test | Result against the base | First line of the failure |
|---|---|---|---|
| AC-01 | AC-01 el número baja de uno en uno cada segundo, con «1 segundo» en singular, sin recargar la página y conservando lo escrito y el cursor | failed | Error: expect(locator).toHaveText(expected) failed |
| AC-02 | AC-02 al llegar a 0 el aviso desaparece y se entra con la contraseña correcta | failed | Error: expect(locator).toHaveText(expected) failed |
| AC-02 | AC-02 de punta a punta, al terminar la espera real el aviso desaparece y se entra con la contraseña correcta | failed | Error: expect(locator).toHaveCount(expected) failed |
| AC-03 | AC-03 con los campos completos, pulsar «Iniciar sesión» durante la espera no entra y la cuenta sigue visible hasta la respuesta, que la reinicia con el tiempo del servidor | failed | Error: expect(locator).toHaveText(expected) failed |
| AC-03 | AC-03 con un campo vacío, pulsar «Iniciar sesión» durante la espera no envía nada, avisa del campo y la cuenta sigue desde donde iba | failed | Error: expect(locator).toHaveText(expected) failed |
| AC-04 | AC-04 al volver a la pestaña tras una pausa se ve el tiempo que falta de verdad y, si la espera ya pasó, no hay aviso | failed | Error: expect(locator).toHaveText(expected) failed |
| AC-05 | AC-05 el aviso se anuncia al aparecer, no cada segundo y, al terminar, se anuncia «Ya se puede intentar de nuevo.» sin verse en pantalla | failed | Error: expect(locator).toHaveCount(expected) failed |
| AC-06 | AC-06 en escritorio, con la cuenta en marcha y terminada, no hay incumplimientos de WCAG 2.2 AA | failed | Error: expect(locator).toHaveCount(expected) failed |
| AC-06 | AC-06 en un celular de 360 px, con la cuenta en marcha y terminada, no hay incumplimientos de WCAG 2.2 AA ni desplazamiento horizontal | failed | Error: expect(locator).toHaveCount(expected) failed |
| AC-06 | AC-06 la cuenta atrás se puede completar solo con el teclado | failed | Error: expect(locator).toHaveCount(expected) failed |
| AC-07 | AC-07 durante la espera, si el servidor falla o no hay conexión se ve «No se pudo iniciar sesión. Intentar de nuevo.» en lugar de la cuenta, lo escrito se conserva y la cuenta reemplazada no vuelve | failed | Error: expect(locator).toHaveText(expected) failed |

Traceability OK: 11 tests, all with a criterion from specs/US-025/US-025.md.
RED confirmed: the 11 tests of @US-025 ran and failed. Check above that each one fails for the expected reason.
```

Motivo de cada fallo (del informe JSON; todos son la funcionalidad nueva, no errores de la prueba):

| Prueba | Esperado por la prueba | Recibido del código actual |
|---|---|---|
| AC-01 | «… en 2 segundos.» tras un segundo | «… en 3 segundos.» (no baja) |
| AC-02 (simulado) | «… en 1 segundo.» tras un segundo | «… en 2 segundos.» |
| AC-03 (campos completos) | «… en 8 segundos.» tras dos segundos | «… en 10 segundos.» |
| AC-03 (campo vacío) | «… en 59 segundos.» tras un segundo | «… en 60 segundos.» |
| AC-04 | «… en 55 segundos.» tras cinco segundos | «… en 60 segundos.» |
| AC-05 | una región `[aria-live="polite"]:not([role="status"])` | 0 elementos (no existe) |
| AC-06 (escritorio, celular y teclado) | el aviso desaparece al terminar | el aviso sigue (1 elemento) |
| AC-07 | la región del final existe vacía | 0 elementos (no existe) |
| AC-02 (servidor real) | el aviso desaparece al terminar la espera de 4 s | el aviso sigue (1 elemento) |

En RED no se alcanzan las comprobaciones nuevas que van después de un ancla que todavía no ocurre: en AC-03, la cuenta que sigue tras el clic (58) y la que sigue tras reiniciarse (29) quedan detrás de una cuenta que hoy no baja; en AC-05, el `alert` nuevo de cada 429 y la región vaciada tras el siguiente envío quedan detrás de una región del final que hoy no existe. Se ejercitarán en verde cuando la implementación cumpla el contrato.

## Regresión de US-002 (elemento aceptado)

Se tocaron pruebas de US-002, como pide el plan técnico, y solo de forma neutra:

1. `tests/acceptance/tests/us-002.spec.ts`, prueba «AC-05 el aviso dice cuánto falta, no se actualiza solo y…»:
   - se quita «no se actualiza solo» del título;
   - se quita la comprobación de que el número no cambia tras 1,2 s; se conserva la espera de 1,2 s para que el servidor devuelva menos tiempo al reintentar;
   - no se exige todavía que el número baje (eso vive en `us-025.spec.ts`).
2. `tests/acceptance/tests/us-002.spec.ts`, prueba «AC-05 el aviso de bloqueo usa «1 segundo» en singular…»: se instala `page.clock` antes de `goto` y se detiene con `pauseAt` después (`install` no detiene el reloj), para que el número exacto no dependa de mirar antes de que pase un segundo; así pasa con el código de hoy y con el de US-025.
3. `tests/acceptance/support/lockout.ts` (nuevo): se mueven `LOCKOUT_TEXT`, `secondsText`, `lockoutText` y `parseLockoutSeconds`, que ahora usan dos archivos (regla de helpers compartidos de CH-009/05 §3.2). US-002 los importa; no se copian.

Comprobación en verde contra el código actual:

```bash
npm --prefix tests/acceptance test -- --grep "@US-002(?![\w-])" --reporter=list
# 18 passed (51.1s)
bash ci/run-verify.sh green HEAD specs/CH-009/CH-009.verify
# OK   [verify] specs/CH-009/CH-009.verify (code 0)
```

## Supuestos que necesitan una decisión

Todos son **internos** (solo afectan a cómo lo comprueba la prueba); ninguno cambia lo que ve o hace el usuario, porque el comportamiento visible ya está decidido en los criterios, D-01 a D-03 y el contrato del plan.

1. **Selector de la región del final** (interno). Se usa `[aria-live="polite"]:not([role="status"])` y se exige que haya exactamente una. El contrato dice que la línea de conexión es el único `role="status"` y que la región del final no lo lleva. Opción propuesta: mantener el selector; si al implementar se prefiere identificar la región con `data-*`, la prueba se ajusta sin cambiar lo que se comprueba.
2. **«No visible: recortada a 1 px»** (interno). Se comprueba con `boundingBox()` de ancho y alto ≤ 1 px. Opción propuesta: es la lectura literal del contrato; una región `display:none` no la anunciaría el lector, así que no se acepta como alternativa.
3. **Forma del anuncio** (interno). Se comprueba que el número es el texto exacto del elemento `[aria-live="off"]` dentro del `alert` («N segundos», «1 segundo») y que el resto del texto del `alert` no cambia entre segundos. No hay lector de pantalla automático: la comprobación es estructural, como advierte el plan técnico.
4. **Pausa con `fastForward`** (interno). Se asume que el tiempo restante se calcula con `Date.now()` y se redondea hacia arriba: tras 5 s se ve 55, tras 10 s más de pausa 45 y al pasar el plazo el aviso desaparece. Opción propuesta: es el comportamiento que pide AC-04; si se implementa de otra forma pero correcta, la prueba sigue siendo válida.
5. **Respuesta retenida en AC-03** (interno). El reloj se detiene con `page.clock.pauseAt` en una hora posterior a la de `install` (instalar no detiene el reloj: sigue en tiempo real); con el reloj ya detenido, la prueba retiene el `fulfill` del segundo POST para comprobar que la cuenta sigue visible hasta la respuesta. Opción propuesta: es la única forma determinista de observar «hasta la respuesta»; el valor exacto 8 no avanza porque el reloj está detenido.
6. **axe con el reloj detenido** (interno). Se comprobó que `axe` no termina con el reloj detenido (usa temporizadores que no se disparan). Por eso la prueba reanuda el reloj solo alrededor del análisis y lo vuelve a detener en una hora posterior. La cuenta puede avanzar uno o dos segundos durante el análisis; la prueba lo tolera porque después de ese punto solo exige que la cuenta termine y el aviso desaparezca, no un número exacto. Opción propuesta: mantenerlo; es la única forma de ejecutar axe sin depender del tiempo real.
7. **Cursor en AC-01** (interno). Se comprueba `selectionStart` del campo «Usuario» tras escribir y mover el cursor con el teclado. Asume que el campo no se vuelve a montar al bajar la cuenta; es exactamente lo que exige AC-01.
8. **Cuenta reemplazada en AC-07** (interno, con una parte visible ya decidida). La prueba exige que, tras un 500/503/sin conexión, la región del final siga vacía y el aviso de fallo se mantenga al pasar el plazo. Lo visible (que se vea el aviso de fallo y se conserve lo escrito) ya estaba en US-002 y en AC-07; lo nuevo es que no vuelva ni anuncie el final de la cuenta reemplazada, descrito en el contrato del plan.
