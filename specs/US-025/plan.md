# Plan técnico — US-025

[Para los agentes: orquestador, QA, programador y verificador (03 §1.2). Se elimina en el cierre.]

- **Historia:** [US-025](US-025.md)
- **Resumen estructural usado:** lectura de `src/web/src/{SignInForm.tsx,SignInForm.test.tsx,styles.css}`, `src/web/src/api/signIn.ts`, `src/web/src/i18n/es.ts`, `src/server/src/http/login.rs` y `tests/acceptance/tests/us-002.spec.ts` en `fe0a858`

## Contrato de interfaz

### API
Sin cambios. `POST /api/session` responde 429 con `error.retryAfter` (entero, al menos 1), como en US-002.

### Pantalla (lo que usan las pruebas: roles y nombres accesibles)
| Estado | Lo que hay en el formulario |
|---|---|
| Espera en marcha | El aviso de siempre (`role="alert"`): «Demasiados intentos fallidos. Se puede intentar de nuevo en N segundos.» («1 segundo» en singular). N empieza en `retryAfter` y es el tiempo que falta, redondeado hacia arriba; nunca se ve 0 |
| Espera terminada | No hay `role="alert"`. El foco y lo escrito no cambian |

- **Anuncios (AC-05).** Dentro del `alert`, la parte que cambia («N segundos») está en un elemento con `aria-live="off"`; el resto del texto no cambia mientras baja la cuenta. Con cada respuesta 429 el `alert` es un elemento nuevo, para que se anuncie otra vez.
- **Fin de la espera.** El formulario tiene siempre, desde que se muestra, una región `aria-live="polite"` oculta a la vista y vacía, **sin** `role="status"` (ese papel lo tiene solo la línea de conexión, y otras pruebas cuentan con que sea uno). Al llegar a 0 contiene «Ya se puede intentar de nuevo.»; el siguiente envío del formulario la vacía.
- **Envío con un campo vacío durante la espera (D-03):** aviso junto al campo, como en US-002; el `alert` sigue y no hay petición.
- **Envío con los campos completos durante la espera:** la cuenta sigue visible hasta la respuesta. Un 429 la reinicia con su `retryAfter`; un fallo (500, 503, red caída) la reemplaza por «No se pudo iniciar sesión. Intentar de nuevo.» y conserva lo escrito; una cuenta reemplazada no vuelve ni anuncia su final.
- **Volver tras una pausa (AC-04):** el tiempo que falta se calcula con `Date.now()`; se actualiza al menos cada segundo y al volver a estar visible la pestaña (`visibilitychange`).

### Restricciones para las pruebas
- Playwright 1.65: `page.clock` (`install` antes de `goto`; `runFor` para que pasen los segundos, `fastForward` para una pausa) evita esperas reales. Con el reloj simulado, el 429 se intercepta en el navegador con `page.route`, porque el servidor usa el reloj real.
- Al menos una prueba de AC-02 va de punta a punta con el servidor real (`test.use({ loginLockoutSeconds: 4 })`) y entra al terminar la cuenta.
- AC-05 se comprueba por la estructura del contrato (la parte que cambia bajo `aria-live="off"`, el resto del texto igual, la región `polite` presente antes y con el texto al final, y no visible: recortada a 1 px).
- **Regresión de US-002** (`tests/acceptance/tests/us-002.spec.ts`): la prueba «AC-05 el aviso dice cuánto falta, no se actualiza solo y…» exige que el número no cambie. Se deja neutra: se quita esa comprobación y la frase del título, sin exigir todavía que baje. Debe quedar en verde con el código de hoy y con el de esta historia. Las que comparan un número exacto («1 segundo», «45 segundos») también deben pasar con los dos: si dependen de mirar antes de un segundo, se hacen robustas (por ejemplo, con el reloj detenido).
- Toda ausencia se comprueba después de un ancla positiva.

## Corte vertical
- **Servidor y migraciones:** nada.
- **Web:** la cuenta regresiva en el aviso de espera, la región del final y los textos.

## Tareas (3 como máximo, 04 §3)
| ID | Resultado | Criterios que pone en verde | Depende de (04 §5) | Presupuesto de producción | Superficie | Agente | Nivel de modelo |
|---|---|---|---|---|---|---|---|
| TASK-001 | El aviso de espera cuenta hacia atrás y desaparece | Elemento completo (AC-01 a AC-07) | ninguna | 100 | `TASK-001.scope` | programmer | estándar |

**Criterios que verifican el harness:** ninguno.

## Riesgos técnicos y preguntas abiertas
- `aria-live="off"` dentro de un `alert` sigue la especificación ARIA (manda el ancestro más cercano), pero ninguna prueba automática oye un lector de pantalla: se escucha en la demo.

## Para consolidar en el cierre
- Catálogo de diseño: el contador dentro de un aviso vivo (`aria-live="off"`) y el tiempo calculado desde la hora de fin; lo usará US-008.
