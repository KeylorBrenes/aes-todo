# TASK-001 — La respuesta de un intento vacía el anuncio del final de la espera

- **Historia/Enabler/Bug/Lote:** BUG-007
- **Track:** T1
- **Estado:** Ready
- **Agente asignado:** programador
- **Nivel de modelo:** claude
- **Datos que ve el rol:** solo código
- **Riesgo:** Low
- **Ciclos FAIL acumulados:** 0 / 3
- **Depends on:** none
- **Production budget:** 5
- **Test budget:** 50

## Objetivo y resultado esperado
Cuando llega la respuesta de un intento de inicio de sesión que no entra (rechazo, bloqueo o fallo del servidor o de la conexión), la región oculta del final de la espera queda vacía, aunque la cuenta regresiva haya llegado a 0 mientras el intento estaba en curso.

## Fuera de alcance
- `LockoutNotice`, `signIn`, los textos de `i18n/es.ts`, el servidor y cualquier otro archivo.
- Lo que hace hoy el envío al empezar (vaciar la región, conservar la cuenta) no cambia.

## Criterios que deja en verde
Única tarea: sin `.criteria`; la CI ejecuta las pruebas de `@BUG-007` y la regresión.

## Superficie de cambio
`specs/BUG-007/TASK-001.scope`. Sin dependencias nuevas.

## Nota de diseño

### Causa
`submit` vacía `waitOver` al empezar. Si durante el `await signIn(...)` la cuenta llega a 0, `finishLockout` lo vuelve a poner en `true`, y ninguna rama de la respuesta lo vacía.

### Piezas
| Pieza | Nueva o existente | Responsabilidad | Producción |
|---|---|---|---|
| `submit` en `SignInForm.tsx` | Existente | Justo después de `submitting.current = false;` (tras el `await`), `setWaitOver(false);`. Así lo vacía cualquier resultado; con `signedIn` el formulario se va de la pantalla y no importa. No se toca ninguna rama ni `finishLockout` | 1 |

### Pruebas (`SignInForm.test.tsx`, en `describe('SignInForm: cuenta regresiva')`)
| Prueba | Cambio |
|---|---|
| Nueva, una por resultado (`it.each` con rechazo 401, nuevo bloqueo 429 y fallo 500): la cuenta llega a 0 con un intento en curso y la respuesta vacía el anuncio | Primera respuesta: 429 con `retryAfter: 2`. Segundo envío con la respuesta retenida (una función de `stubResponses` que devuelve una promesa que la prueba resuelve a mano). `advance(2000)`: la región dice `WAIT_OVER`. Resolver la respuesta y `flush()`: la región queda en `''` y el aviso del resultado está en `role="alert"`. Sin el arreglo, la región sigue con `WAIT_OVER` (RED) |
| Las demás | Sin cambios |

### Patrón (nivel 2)
**Ninguno.** Una línea en un manejador existente.

### Lo que no se hace
- No se cancela ni se ignora la cuenta regresiva mientras hay un intento en curso: el aviso debe seguir desapareciendo a su hora (US-025).
- No se convierte `waitOver` en parte de `Notice` ni se reorganiza el estado.

### ¿Cambia el catálogo de diseño?
No.

## Plan de commits
1. `fix(BUG-007): la respuesta de un intento vacía el anuncio del final de la espera` (la línea y sus pruebas de Vitest)

## Estados que introduce
Ninguno.

## Comandos de validación exactos
```
npm --prefix src/web test -- SignInForm
bash .claude/scripts/aes-lock.sh servers -- npm --prefix tests/acceptance test -- --grep "@BUG-007(?![\w-])"
bash ci/validate.sh
```
