# TASK-001 — El aviso de espera cuenta hacia atrás y desaparece

- **Historia:** US-025
- **Track:** T2
- **Estado:** Ready
- **Agente asignado:** programmer
- **Nivel de modelo:** standard
- **Datos que ve el rol:** solo código
- **Riesgo:** Bajo
- **Depende de:** none
- **Ciclos FAIL acumulados:** 0 / 3

## Objetivo y resultado esperado
Tras 5 fallos, el número del aviso de espera baja cada segundo. Al llegar a 0 el aviso desaparece y un lector de pantalla anuncia «Ya se puede intentar de nuevo.».

## Alcance
Solo la web: un componente nuevo con la cuenta regresiva, su lugar en `SignInForm`, los textos y una regla de estilo.

## Fuera de alcance
- El servidor, `api/signIn.ts`, `App.tsx` y `CreateAccountForm.tsx`: no se tocan.
- Conservar el aviso al recargar; enviar el formulario solo; desactivar el botón (D-01).

## Criterios que pone en verde
Es la única tarea: la CI ejecuta el elemento completo (AC-01 a AC-07).

## Contexto técnico
- Contrato: `specs/US-025/plan.md`. Decisiones D-01 a D-03 de `specs/US-025/US-025.md`.
- Catálogo: `docs/design-catalog.md`.

## Superficie de cambio
Publicada en `specs/US-025/TASK-001.scope`.

## Restricciones y permisos
Sin dependencias nuevas. Supresiones (`eslint-disable`, `nosemgrep`) solo con aprobación humana. Antes de entregar, `aes-security-review`, con su sección en el informe (es la pantalla de inicio de sesión).

## Nota de diseño

### Piezas
| Pieza | Nueva o existente | Responsabilidad (una) |
|---|---|---|
| `src/web/src/LockoutNotice.tsx`, `LockoutNotice({ seconds, onElapsed })` | Nueva | Mostrar el aviso de espera con el tiempo que falta y avisar una vez, con `onElapsed`, cuando termina |
| `src/web/src/SignInForm.tsx` | Existente | Decidir cuándo hay espera: monta `LockoutNotice` con cada 429 y lo quita al terminar o con otra respuesta |
| `src/web/src/i18n/es.ts` | Existente | `signInLocked` se reemplaza por `signInLockedLead` («Demasiados intentos fallidos. Se puede intentar de nuevo en »), `signInLockedTime(seconds)` («1 segundo» / «N segundos») y `signInWaitOver` («Ya se puede intentar de nuevo.») |
| `src/web/src/styles.css` | Existente | `.visually-hidden`, agrupada con la regla `.status-empty` (mismas declaraciones), y `.countdown` con `font-variant-numeric: tabular-nums` |

**`LockoutNotice`:**
- Marcado: `<p role="alert" className="notice-text">{lead}<span aria-live="off" className="countdown">{time}</span>.</p>`
- Al montar fija la hora de fin: `Date.now() + seconds * 1000` (inicializador de `useState`). Tiempo que falta: `Math.ceil((fin - Date.now()) / 1000)`. El estado empieza en `seconds`.
- Un solo `useEffect` con una función `update`: si lo que falta es mayor que 0, lo guarda en el estado; si no, para el intervalo y llama a `onElapsed`. La ejecuta un `setInterval` cada 250 ms y el evento `visibilitychange` de `document`. La limpieza quita los dos.
- `onElapsed` se llama una sola vez por espera. Nunca se muestra 0 ni un número negativo.

**`SignInForm`:**
- `Notice` de tipo `locked` lleva además `id: number`, distinto en cada 429 (un contador en una ref), y es la `key` de `LockoutNotice`: así cada 429 inserta un `alert` nuevo, que se anuncia, y vuelve a fijar la hora de fin. `noticeText` deja de atender `locked`.
- Al enviar, el aviso se quita solo si **no** es `locked`; una espera en marcha sigue hasta la respuesta, también si falta un campo (D-03).
- Estado `waitOver` (booleano). `onElapsed` quita el aviso y pone `waitOver` en `true`; todo envío lo pone en `false`. `onElapsed` va en `useCallback` con dependencias vacías: si cambiara en cada render, escribir en un campo reiniciaría el intervalo.
- La región `<p className="visually-hidden" aria-live="polite">{waitOver ? texts.signInWaitOver : ''}</p>` está siempre dentro del formulario, al final.

### Patrón (nivel 2)
- **Ninguno.** Un componente propio basta: aísla el temporizador del formulario.

### Lo que no se hace
- Sin hook `useCountdown` ni contador genérico: hay un solo uso. El reloj de US-008 cuenta hacia arriba y se diseñará entonces.
- Sin restar 1 en cada vuelta del intervalo: se desvía en una pestaña dormida (AC-04).
- Sin `performance.now()`: puede detenerse con el equipo suspendido.
- Sin `role="timer"` ni `role="status"`: ya hay un `status` en `App`, y otras pruebas cuentan con uno solo.
- Sin `disabled` en el botón (D-01) y sin frenar envíos con un temporizador.
- Sin componente `Alert` genérico ni biblioteca de i18n.
- Sin mover el foco al terminar la espera.

### Pruebas que la tarea obliga a cambiar
| Prueba | Por qué cambia / por qué no | En la superficie |
|---|---|---|
| `src/web/src/SignInForm.test.tsx` | Casos nuevos. Los de bloqueo de hoy («1 segundo», «45 segundos») comparan el texto del `alert` y deben seguir pasando sin cambios | Sí |
| `src/web/src/App.test.tsx` | No cambia: usa `.status-empty` y un solo `status`, que siguen igual | No |
| `tests/acceptance/` | La prueba de US-002 que exigía un número fijo ya la dejó neutra QA en el PR de la historia | No (solo QA) |

### Nivel 1 donde no es obvio
El tiempo se lee solo en `LockoutNotice`. `api/signIn.ts` ya garantiza que `retryAfter` es un entero de al menos 1: no se valida otra vez.

### Bordes de la API
No hay rutas nuevas ni cambiadas.

### Comportamiento dinámico de la interfaz
| Transición | A dónde va el foco | Qué se anuncia | Anillo visible |
|---|---|---|---|
| Llega un 429 | No se mueve (como hoy) | El aviso entero, por el `alert` recién insertado | Regla global |
| Baja el número | No se mueve | Nada (`aria-live="off"`) | — |
| Llega a 0 | No se mueve | «Ya se puede intentar de nuevo.», en la región `polite` | — |
| Envío con un campo vacío en la espera | El primer campo con error (como hoy) | Lo de hoy; el `alert` no se vuelve a insertar | Regla global |
| Envío completo en la espera, en curso | No se mueve | Nada: la cuenta sigue | Regla global |
| Otro 429 | No se mueve | El aviso otra vez (`alert` nuevo) | Regla global |
| Fallo del servidor o de red en la espera | No se mueve | «No se pudo iniciar sesión. Intentar de nuevo.» | Regla global |

- **Regiones vivas:** la `polite` está montada, vacía, desde que se muestra el formulario; el `alert` se inserta con la respuesta.
- **Espacio reservado:** ninguno; la región oculta no ocupa espacio (`position: absolute`).

### Casos que cubren las pruebas técnicas
Con temporizadores falsos de Vitest (`vi.useFakeTimers`, que también controlan `Date`).
- **`LockoutNotice`:** empieza en `seconds`; baja de uno en uno; singular en 1; `onElapsed` una sola vez al llegar a 0; tras un salto del reloj (`vi.setSystemTime`) y `visibilitychange`, muestra lo que falta de verdad o termina; al desmontarse no queda ningún temporizador y no llama a `onElapsed`; el número está bajo `aria-live="off"`.
- **Propiedad** (sin biblioteca, con `it.each`): para `seconds` 1, 2, 59, 60 y 3600, justo antes de cada segundo entero el número es el anterior, y en `seconds * 1000` ms termina.
- **`SignInForm`:** al terminar, no hay `alert` y la región dice «Ya se puede intentar de nuevo.»; el siguiente envío la vacía; con un campo vacío la cuenta sigue y no hay petición; un segundo 429 crea otro `alert` y reinicia la cuenta; un 503 la reemplaza y no hay anuncio de fin después; escribir sin parar no detiene la cuenta.

### ¿Cambia el catálogo de diseño?
Sí, al cierre: el contador dentro de un aviso vivo y el tiempo calculado desde la hora de fin.

## Estados que introduce
| Estado | Lo crea | Lo quita |
|---|---|---|
| Espera en marcha (`notice` `locked`) | Un 429 | Llegar a 0, o la respuesta siguiente |
| Espera terminada (`waitOver`) | Llegar a 0 | El siguiente envío, también con un campo vacío |

## Comandos exactos de validación
```
npm --prefix src/web test -- --run src/LockoutNotice.test.tsx
npm --prefix src/web test -- --run src/SignInForm.test.tsx
bash .claude/scripts/aes-lock.sh servers -- npm --prefix tests/acceptance test -- --grep "@US-025(?![\w-])"
bash .claude/scripts/aes-lock.sh servers -- npm --prefix tests/acceptance test -- --grep "@US-002(?![\w-])"
bash ci/validate.sh
```

## Presupuesto
- **Production budget:** 100
- **Test budget:** 250

Estimación: `LockoutNotice` 45, `SignInForm` 30, textos y estilos 15.

## Plan de commits
1. `feat(US-025): aviso de espera con cuenta regresiva` — `LockoutNotice`, textos y estilo, su uso en `SignInForm` (AC-01, AC-02, AC-04), con sus pruebas
2. `feat(US-025): la cuenta sigue al reintentar y anuncia su final` — envíos durante la espera y región `polite` (AC-03, AC-05, AC-07), con sus pruebas

## Condición de finalización
Los siete criterios y la regresión de US-002 en verde, `bash ci/validate.sh` en verde, el guardián sin alertas y el informe con la sección de revisión de seguridad.
