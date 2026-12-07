# TASK-001 — El dueño cierra su sesión, de punta a punta

- **Historia:** US-003
- **Track:** T2
- **Estado:** Ready
- **Agente asignado:** programmer
- **Nivel de modelo:** claude:sonnet — solo Claude, por decisión del humano (D-05)
- **Datos que ve el rol:** solo código
- **Riesgo:** Medio
- **Depende de:** none
- **Ciclos FAIL acumulados:** 0 / 3

## Objetivo y resultado esperado
Con la sesión iniciada se ve «Cerrar sesión». Al pulsarlo, el servidor borra esa sesión, el navegador pierde la cookie y se ve «Iniciar sesión». Si no se pudo, el dueño sigue dentro y ve un aviso.

## Alcance
`DELETE /api/session` en el servidor, y en la web su módulo de API, el botón con su aviso, su lugar en `App` y los textos.

## Fuera de alcance
- `SignInForm.tsx`, `CreateAccountForm.tsx`, `styles.css`, `api/session.ts` y `api/signIn.ts`: no se tocan.
- Migraciones, `domain/`, el inicio de sesión y la caducidad de la cookie (US-026).
- Cerrar otras sesiones, sincronizar pestañas, pedir confirmación.

## Criterios que pone en verde
Es la única tarea: la CI ejecuta el elemento completo (AC-01 a AC-07).

## Contexto técnico
- Contrato: `specs/US-003/plan.md`. Decisiones D-01 a D-05 de `specs/US-003/US-003.md`. ADR-002 (sesión).
- Catálogo: `docs/design-catalog.md` (un módulo por llamada a la API, textos en `i18n/es.ts`, `role="alert"` sin controles dentro, sin `disabled` en un envío en curso, `SignInForm` con `focusOnMount`).

## Superficie de cambio
Publicada en `specs/US-003/TASK-001.scope`.

## Restricciones y permisos
Sin dependencias nuevas. Supresiones (`eslint-disable`, `allow(clippy…)`, `nosemgrep`) solo con aprobación humana. Antes de entregar, `aes-security-review`, con su sección en el informe.

## Nota de diseño

### Piezas
| Pieza | Nueva o existente | Responsabilidad (una) |
|---|---|---|
| `src/server/src/store/account.rs`, `delete_session(pool, token_hash: &[u8; 32]) -> Result<(), sqlx::Error>` | Nueva función, junto a `create_session` | Borrar la fila de `session` con ese hash. Que no exista no es un error |
| `src/server/src/http/session_cookie.rs`, `clear_cookie() -> String` | Nueva función, junto a `set_cookie` | El `Set-Cookie` que borra la cookie: los mismos atributos que `set_cookie`, valor vacío y `Max-Age=0` (texto exacto en el plan). El comentario de `set_cookie` deja de decir «dura hasta US-003» y dice «dura hasta cerrarla» |
| `src/server/src/http/session.rs`, `sign_out` | Nuevo handler, junto a `get_session` | `DELETE /api/session`: lee la cookie con `session_cookie::read`; si viene, `account::delete_session` con su hash; responde 204 con `clear_cookie()`. Un error de la base → el `database_unavailable` que ya existe en ese archivo, sin `Set-Cookie` |
| `src/server/src/http/mod.rs` | Existente | `.delete(session::sign_out)` en la ruta `/session` |
| `src/web/src/api/signOut.ts`, `signOut(): Promise<boolean>` | Nueva | `fetch('/api/session', { method: 'DELETE', credentials: 'same-origin' })`: `true` solo con estado 204; cualquier otro estado o la red caída → `false`. No lee el cuerpo |
| `src/web/src/SignOutButton.tsx`, `SignOutButton({ onSignedOut })` | Nueva | El botón «Cerrar sesión» (`type="button"`, `.secondary-button`) y, después de él, como hermano, el aviso `<p role="alert" className="notice-text">`. Devuelve un fragmento: el espacio lo da el `gap` de `.card` |
| `src/web/src/App.tsx` | Existente | En la vista con sesión, `SignOutButton` después de «Sesión iniciada como …», con `onSignedOut={showSignIn}` (la función ya existe: vista sin sesión y foco en «Usuario») |
| `src/web/src/i18n/es.ts` | Existente | `signOutButton` («Cerrar sesión») y `signOutFailed` («No se pudo cerrar la sesión. Intentar de nuevo.») |

`SignOutButton`: estado `failed` (booleano) y una ref `submitting` que ignora un segundo clic en curso, como en `SignInForm`. Al pulsar: `setFailed(false)`, llamar a `signOut()`, `submitting` a `false`; con `true` → `onSignedOut()`, con `false` → `setFailed(true)`.

### Patrón (nivel 2)
- **Ninguno nuevo.** Se aplican los del catálogo.

### Lo que no se hace
- Sin módulo `store/session.rs` ni archivo `http/logout.rs`: la sesión ya vive en esos archivos y son pocas líneas.
- Sin tipo de resultado para `signOut` (`{ kind }`): solo hay dos resultados.
- Sin generalizar `set_cookie` con parámetros ni biblioteca de cookies (catálogo).
- Sin cliente HTTP genérico ni componente `Button` o `Alert` (catálogo).
- Sin exigir sesión ni devolver 401: cerrar una sesión que ya no existe es un éxito (AC-06).
- Sin borrar la cookie desde JavaScript: es `HttpOnly`.
- Sin estado «Cerrando…» ni `disabled`.
- Sin estilos nuevos.

### Pruebas que la tarea obliga a cambiar
| Prueba | Por qué cambia / por qué no | En la superficie |
|---|---|---|
| `src/server/tests/account.rs` (línea 517) | Espera 405 en `DELETE /api/session`: quitar solo ese caso | Sí |
| `src/server/tests/login.rs` (línea 508) | Recorre `PUT`, `DELETE` y `PATCH` esperando 405: quitar solo `DELETE` | Sí |
| `src/web/src/App.test.tsx` | `stubServer` no conoce `DELETE`: agregarle una ruta `signOut` y los casos nuevos. Los existentes no cambian | Sí |
| `src/server/tests/health.rs`, `SignInForm.test.tsx`, `CreateAccountForm.test.tsx` | No cambian: no tocan esas piezas | No |

### Nivel 1 donde no es obvio
El SQL solo en `store`; el handler no conoce SQL ni el formato de la cookie. La sesión se busca por `SessionToken::hash()`, la misma función con la que se guardó. La web no llama a `fetch` fuera de `api/`.

### Bordes de la API
| Ruta | Método no permitido | Ruta desconocida y barra final | Cuerpo de error | Qué lo cubre |
|---|---|---|---|---|
| `/api/session` | `PUT`, `PATCH` → 405 uniforme | `/api/session/` → 404 uniforme, como hoy | `{"error":{"code","message"}}` | Los fallbacks que ya existen en `http/mod.rs` |

El 204 no lleva cuerpo. Un cuerpo en la petición se ignora (el handler no lo extrae).

### Comportamiento dinámico de la interfaz
| Transición | A dónde va el foco | Qué se anuncia | Anillo visible |
|---|---|---|---|
| Carga con sesión | No se mueve | Lo de hoy | — |
| Iniciar sesión o crear la cuenta | «Sesión iniciada como …», como hoy; el siguiente Tab llega a «Cerrar sesión» | Lo de hoy | Regla global |
| «Cerrar sesión», en curso | Se queda en el botón | Nada | Regla global |
| Cerrada | «Usuario» de `SignInForm` (`focusOnMount`) | La etiqueta del campo enfocado | Regla global (un campo de texto lo muestra siempre) |
| Falló | Se queda en «Cerrar sesión» | El aviso, por su `role="alert"` | Regla global |
| Segundo fallo | Se queda en «Cerrar sesión» | El aviso otra vez: se desmonta al pulsar y se vuelve a montar | Regla global |

- **Regiones vivas:** el `role="status"` de `App` no cambia; el `alert` se inserta con el fallo y no contiene el botón.
- **Espacio reservado:** el aviso no ocupa espacio cuando no está.

### Casos que cubren las pruebas técnicas
- **Servidor** (`src/server/tests/logout.rs`, nuevo, con el estilo de `login.rs`): 204 sin cuerpo y con el `Set-Cookie` exacto; después, `GET /api/session` con la cookie vieja da `username: null` y `accountExists: true`; la fila ya no está en `session`; otra sesión sigue valiendo; sin cookie, con una cookie desconocida y repetido → el mismo 204; con la base caída (pool cerrado) → 503 uniforme sin `Set-Cookie`; después de cerrar se puede iniciar sesión de nuevo.
- **Web:** `signOut` (204 → `true`; 200, 500, 503 y red caída → `false`; método y `credentials`); `SignOutButton` (éxito, fallo con aviso y foco en el botón, reintento que quita el aviso, doble clic → una sola llamada); `App` (cerrar sesión lleva a «Iniciar sesión» vacío con el foco en «Usuario»; volver a entrar funciona; sin sesión no está el botón).

### ¿Cambia el catálogo de diseño?
Sí, al cierre: `DELETE /api/session` idempotente y `clear_cookie`.

## Estados que introduce
| Estado | Lo crea | Lo quita |
|---|---|---|
| Aviso de fallo al cerrar | Una respuesta distinta de 204 o la red caída | Volver a pulsar «Cerrar sesión» |

## Comandos exactos de validación
```
cargo test --manifest-path src/server/Cargo.toml --test logout
npx --prefix src/web vitest run src/SignOutButton.test.tsx
bash .claude/scripts/aes-lock.sh servers -- npm --prefix tests/acceptance test -- --grep "@US-003(?![\w-])"
bash ci/validate.sh
```

## Presupuesto
- **Production budget:** 110
- **Test budget:** 380

Estimación: servidor, 35; web, 60.

## Plan de commits
1. `feat(US-003): DELETE /api/session cierra la sesión` — `store`, cookie, handler y ruta, con `tests/logout.rs` y los dos casos de 405
2. `feat(US-003): botón «Cerrar sesión»` — `api/signOut.ts`, `SignOutButton`, textos y `App`, con sus pruebas

## Condición de finalización
Los siete criterios en verde, `bash ci/validate.sh` en verde, el guardián sin alertas y el informe con la sección de revisión de seguridad.
