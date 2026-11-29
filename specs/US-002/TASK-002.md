# TASK-002 — Con la cuenta creada y sin sesión, la pantalla «Iniciar sesión» deja entrar y avisa de cada problema

- **Historia:** US-002
- **Track:** T2
- **Estado:** Ready
- **Agente asignado:** programmer
- **Nivel de modelo:** estándar
- **Datos que ve el rol:** solo código
- **Riesgo:** Medio
- **Depende de:** TASK-001 (contrato)
- **Presupuesto de producción:** 230 líneas
- **Ciclos FAIL acumulados:** 0 / 3

## Objetivo y resultado esperado
Quien abre la app con la cuenta creada y sin sesión ve «Iniciar sesión» en lugar de «La cuenta ya está creada.». Con el usuario y la contraseña correctos entra y ve «Sesión iniciada como …». Los campos vacíos, los datos incorrectos, el bloqueo y los fallos del servidor tienen su aviso, y la pantalla es accesible y usable con teclado y en 360 px.

## Alcance
Solo la web: módulo de API para iniciar sesión, el formulario «Iniciar sesión», su lugar en `App` y sus textos.

## Fuera de alcance
- El servidor: no se toca (TASK-001).
- `CreateAccountForm.tsx`, `accountRules.ts`, `api/account.ts`, `api/session.ts` y `styles.css`: no se tocan.
- Cerrar sesión (US-003), recuperar la contraseña (US-024), cuenta regresiva que se actualiza sola.

## Criterios que pone en verde
Es la última tarea: la CI ejecuta el elemento completo (AC-01 a AC-08 de US-002) y la regresión de US-001 con su prueba de AC-05 actualizada (D-05).

## Contexto técnico
- Contrato: `specs/US-002/plan.md` (API de TASK-001, textos exactos y la pantalla). Decisiones D-01 a D-05 de `specs/US-002/US-002.md`.
- Catálogo: `docs/design-catalog.md` (un módulo por llamada a la API, textos en `i18n/es.ts`, errores por campo como descripción, `role="alert"` sin controles dentro, foco tras un cambio de vista asíncrono, sin `disabled` en el botón de envío, `.action-button` / `.secondary-button`).
- Mientras TASK-001 no esté integrada, las pruebas de la web simulan `fetch`; el PR se abre tras su integración.

## Superficie de cambio
Publicada en `specs/US-002/TASK-002.scope`. Desde el 2026-11-29 incluye también la superficie de TASK-001, porque la rama de esta tarea integra TASK-001 con un merge commit: la regresión de AC-05 de US-001 solo pasa con las dos. Lo decidió GG_WellCoded. El programador de esta tarea no toca los archivos del servidor; los trae TASK-001, ya verificada aparte.

## Restricciones y permisos
Sin dependencias nuevas. Supresiones (`eslint-disable`) solo con aprobación humana.

## Nota de diseño

### Piezas
| Pieza | Nueva o existente | Responsabilidad (una) |
|---|---|---|
| `src/web/src/api/signIn.ts`, `signIn(username, password): Promise<SignInResult>` | Nueva | Llamar a `POST /api/session` y traducir la respuesta: 200 con `username` texto → `{ kind: 'signedIn', username }`; 401 → `{ kind: 'rejected' }`; 429 con `error.retryAfter` entero ≥ 1 → `{ kind: 'locked', retryAfter }`; cualquier otra cosa (otro estado, red caída, cuerpo inesperado o que no es JSON, 429 sin `retryAfter` válido) → `{ kind: 'failed' }`. `credentials: 'same-origin'`, como `createAccount` |
| `src/web/src/SignInForm.tsx`, `SignInForm({ onSignedIn, focusOnMount })` | Nueva | El formulario «Iniciar sesión»: campos, «Mostrar / Ocultar contraseña», errores de campo vacío y el aviso del resultado |
| `src/web/src/App.tsx` | Existente | Con cuenta y sin sesión muestra `SignInForm` en lugar de `texts.accountExists`; `onSignedIn` → `showSession({ accountExists: true, username })`. `focusOnMount` es `true` solo si se llegó por el `onExists` de `CreateAccountForm` (un estado booleano que pone `onExists`); en la carga inicial es `false` |
| `src/web/src/i18n/es.ts` | Existente | Agrega `signInHeading` («Iniciar sesión»), `signInButton` («Iniciar sesión»), `usernameRequired` («Escribir el usuario.»), `passwordRequired` («Escribir la contraseña.»), `signInRejected` («Usuario o contraseña incorrectos.»), `signInLocked(seconds)` («Demasiados intentos fallidos. Se puede intentar de nuevo en N segundos.», con «1 segundo»), `signInFailed` («No se pudo iniciar sesión. Intentar de nuevo.»). Quita `accountExists`, que deja de usarse |

Detalle de `SignInForm`:
- Ids `signin-username` y `signin-password`; etiquetas `texts.usernameLabel` y `texts.passwordLabel`; `autoComplete` `username` y `current-password`; el usuario con `autoCapitalize="none"` y `spellCheck={false}`. Sin `maxLength` ni `required`; el formulario con `noValidate`.
- «Mostrar contraseña» es un `type="button"` `.secondary-button` entre el campo de contraseña y el botón de envío, como en «Crear la cuenta».
- Al enviar, solo se comprueba que cada campo no esté vacío (cadena vacía, sin recortar). Con alguno vacío: errores junto al campo (`<p id="signin-username-error" class="field-error">`, ídem para la contraseña), `aria-invalid` y `aria-describedby` con solo los ids presentes, sin llamar a la API.
- Una ref `submitting` ignora un segundo envío mientras hay uno en curso (sin `disabled`).
- Un único estado `notice` (`null | 'rejected' | 'locked' | 'failed'`, con los segundos para `locked`), que se pone en `null` al empezar cada envío.
- `rejected` y `locked`: el campo de contraseña se vacía; el usuario se conserva. `failed`: se conserva todo.
- El aviso es `<p role="alert" className="notice-text">` dentro del formulario, después del botón de envío, como en «Crear la cuenta».

### Patrón (nivel 2)
- **Ninguno nuevo.** Se aplican los del catálogo: un módulo por llamada, errores como descripción, aviso `role="alert"`, foco tras un cambio de vista asíncrono.

### Lo que no se hace
- No se crean componentes `Field` o `PasswordInput` compartidos con `CreateAccountForm`, ni una biblioteca de formularios: la señal del catálogo («el formulario de inicio de sesión con los mismos campos») llegó, pero los campos no son los mismos: el de crear tiene dos contraseñas, indicador y reglas; el de iniciar, una sola sin reglas. Compartirlos exigiría opciones para cada diferencia. Se revisa con un tercer formulario con contraseña (por ejemplo, cambiarla).
- No se valida el usuario con `accountRules.ts` (D-04): solo «vacío».
- No se agrega un enrutador ni un contexto de sesión: `App` sigue decidiendo con `session` (catálogo).
- No se actualiza el número de segundos del bloqueo mientras pasa el tiempo, ni se deshabilita el botón durante el bloqueo.
- No se guarda nada en `localStorage` ni se lee la cookie desde la web (es `HttpOnly`).

### Pruebas que la tarea obliga a cambiar
| Prueba | Por qué cambia | En la superficie |
|---|---|---|
| `src/web/src/App.test.tsx`, «con cuenta y sin sesión muestra «La cuenta ya está creada.» sin formulario» | Ahora muestra «Iniciar sesión»: pasa a comprobar el encabezado y los dos campos | Sí |
| `src/web/src/App.test.tsx`, «si la cuenta ya existía al enviar muestra «La cuenta ya está creada.» y lo enfoca» | Ahora muestra «Iniciar sesión» con el foco en «Usuario» | Sí |
| `src/web/src/App.test.tsx`, la prueba que usa `queryByText(texts.accountExists)` (línea ~267) | La clave `accountExists` desaparece: usa el encabezado «Iniciar sesión» | Sí |
| `src/web/src/CreateAccountForm.test.tsx` | No cambia: `onExists` sigue igual | — |
| `tests/acceptance/tests/us-001.spec.ts`, pruebas de AC-05 | Las actualiza QA en el PR de la historia (D-05), no esta tarea | — |

### Plan de commits
1. `feat(US-002)`: `api/signIn.ts` con `api/signIn.test.ts` (200, 200 con cuerpo inesperado, 401, 429 con y sin `retryAfter` válido, 500, 503, red caída, cuerpo que no es JSON).
2. `feat(US-002)`: `SignInForm.tsx` y sus textos con `SignInForm.test.tsx` (AC-01, AC-03, AC-04, AC-05, AC-06 y las transiciones de foco de la tabla).
3. `feat(US-002)`: `App.tsx` muestra `SignInForm` con cuenta y sin sesión, quita `accountExists`, y las pruebas de `App.test.tsx` (AC-02, el 409 al crear y las tres que cambian).

### Nivel 1 donde no es obvio
- `signIn.ts` es la única pieza que conoce la URL, los estados y la forma del cuerpo; `SignInForm` solo ve `SignInResult`.
- `SignInForm` no sabe de `session`: avisa con `onSignedIn(username)` y `App` decide qué mostrar.

### Comportamiento dinámico de la interfaz
| Transición (qué la causa) | A dónde va el foco | Qué se anuncia y en qué región | Anillo de foco visible |
|---|---|---|---|
| Carga con cuenta y sin sesión | No se mueve | Nada nuevo; la región `status` de EN-001 dice «Conectado con el servidor» | — |
| Llega desde «Crear la cuenta» por un 409 (`focusOnMount`) | Campo «Usuario», en un `useEffect` al montar | Nada; el campo se lee al recibir el foco | Sí (campo de texto) |
| Envío con algún campo vacío | Primer campo vacío | Su error, como descripción del campo (sin región viva) | Sí |
| `rejected` | Campo «Contraseña» (vacío) | «Usuario o contraseña incorrectos.» en el `role="alert"` | Sí |
| `locked` | Botón «Iniciar sesión» (no se mueve) | «Demasiados intentos fallidos. Se puede intentar de nuevo en N segundos.» en el `role="alert"` | Solo con teclado (`:focus-visible`) |
| `failed` | Botón «Iniciar sesión» (no se mueve) | «No se pudo iniciar sesión. Intentar de nuevo.» en el `role="alert"` | Solo con teclado (`:focus-visible`) |
| Nuevo envío con un aviso visible | Según el resultado del nuevo envío | El aviso anterior desaparece al empezar el envío | — |
| `signedIn` | «Sesión iniciada como …» (`tabIndex={-1}`), con el mecanismo existente de `App` (`changedByForm` + `useEffect`) | El texto se lee al recibir el foco | No: elemento de estado |
| «Mostrar / Ocultar contraseña» | No se mueve | El nombre del botón cambia | Solo con teclado |

- **Regiones vivas:** la `status` de EN-001 sigue siempre montada y sin cambios; el `role="alert"` del formulario se inserta con su texto (patrón ya aceptado en «Crear la cuenta»).
- **Anillo de foco:** el de `DESIGN.md`, sin estilos nuevos.
- **Espacio reservado:** los errores y el aviso no reservan espacio vacío (como en «Crear la cuenta»).
- **Respuestas que cubren las pruebas técnicas:** todas las de `signIn` de la tabla de piezas, incluido un 200 con cuerpo inesperado (→ `failed`).

### ¿Cambia el catálogo de diseño?
Sí, en el cierre: `SignInForm` y su `focusOnMount`; el «no» a `Field` / `PasswordInput` con su nueva señal; foco a la contraseña tras un rechazo.
