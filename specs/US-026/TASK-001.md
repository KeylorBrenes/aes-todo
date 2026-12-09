# TASK-001 — La sesión sobrevive al cierre del navegador

- **Historia:** US-026
- **Track:** T2
- **Estado:** Ready
- **Agente asignado:** programmer
- **Nivel de modelo:** claude:sonnet — solo Claude, por decisión del humano (D-03)
- **Datos que ve el rol:** solo código
- **Riesgo:** Medio
- **Depende de:** none
- **Ciclos FAIL acumulados:** 0 / 3

## Objetivo y resultado esperado
La cookie de la sesión dura 400 días en el navegador, y cada carga de la app con una sesión válida renueva ese plazo.

## Alcance
La caducidad de la cookie y su renovación en `GET /api/session`.

## Fuera de alcance
- La web, las migraciones, `domain/` y `store/`: no se tocan.
- Caducidad de las sesiones en el servidor, rotación del valor, `Secure` (EN-003).

## Criterios que pone en verde
Es la única tarea: la CI ejecuta el elemento completo (AC-01 a AC-05).

## Contexto técnico
- Contrato: `specs/US-026/plan.md`. Decisiones D-01 a D-03 de `specs/US-026/US-026.md`. ADR-002 y ADR-003.

## Superficie de cambio
Publicada en `specs/US-026/TASK-001.scope`.

## Restricciones y permisos
Sin dependencias nuevas. Supresiones (`allow(clippy…)`, `nosemgrep`) solo con aprobación humana. Antes de entregar, `aes-security-review`, con su sección en el informe.

## Nota de diseño

### Piezas
| Pieza | Nueva o existente | Responsabilidad (una) |
|---|---|---|
| `src/server/src/http/session_cookie.rs`, `set_cookie` | Existente | Agrega `; Max-Age=34560000` al final, desde una constante `MAX_AGE_SECONDS: u32 = 400 * 24 * 60 * 60`, cuyo comentario dice que 400 días es el máximo de los navegadores. El comentario de `set_cookie` deja de decir «sin `Max-Age` ni `Expires`» |
| `src/server/src/http/session.rs`, `get_session` | Existente | Con una sesión válida, agrega a la respuesta `Set-Cookie` con `session_cookie::set_cookie(&token)`, del token que llegó. En los demás casos, la respuesta de hoy. Su comentario dice que renueva la cookie |

`get_session` devuelve `Result<(Option<[(header::HeaderName, String); 1]>, Json<SessionBody>), ApiError>`: en Axum, `Option` de unas cabeceras no agrega nada si es `None`. El token se conserva para armar la cabecera solo cuando `username` es `Some`.

`login.rs` y `account.rs` no cambian: ya usan `set_cookie`.

### Patrón (nivel 2)
- **Ninguno.** Son dos funciones que ya existen.

### Lo que no se hace
- Sin middleware ni capa que renueve en cada petición: basta `GET /api/session`, que la web llama en cada carga.
- Sin renovar en `SignedIn` (`/api/tasks`).
- Sin `Expires`: `Max-Age` basta y no depende del reloj del servidor.
- Sin columnas nuevas en `session`, ni fecha de último uso, ni token nuevo al renovar.
- Sin variable de entorno para la duración, ni parámetros en `set_cookie`, ni biblioteca de cookies.
- Sin reenviar la cookie si la sesión no es válida: sería dar por buena una cookie ajena.

### Pruebas que la tarea obliga a cambiar
| Prueba | Por qué cambia / por qué no | En la superficie |
|---|---|---|
| `src/server/tests/account.rs` (líneas 165-169) | Exige que la cookie termine en `Path=/` y no tenga `Max-Age`: pasa a exigir el final `; HttpOnly; SameSite=Strict; Path=/; Max-Age=34560000`, sin `Expires` ni `Secure` | Sí |
| `src/server/tests/login.rs` (líneas 48-52) | Lo mismo | Sí |
| `src/server/tests/logout.rs`, `tasks.rs`, `common/mod.rs` | No cambian: usan el par `nombre=valor` de la cookie o la cookie que la borra | No |

### Nivel 1 donde no es obvio
El formato de la cookie sigue solo en `session_cookie.rs`. La cookie se devuelve al navegador solo después de que la base confirmó su hash, así que su valor siempre es uno que generó el servidor.

### Bordes de la API
Ninguna ruta nueva; los métodos, errores y cuerpos no cambian.

### Comportamiento dinámico de la interfaz
Ninguno: la interfaz no cambia.

### Casos que cubren las pruebas técnicas
`src/server/tests/session_renewal.rs`, nuevo, con los helpers de `common`:
- con una sesión válida → 200, el cuerpo de siempre y un solo `Set-Cookie`, exactamente `<el par que llegó>; HttpOnly; SameSite=Strict; Path=/; Max-Age=34560000`;
- sin cookie, con una cookie desconocida y con una sesión ya cerrada → 200 sin `Set-Cookie`;
- con cookie y sin cuenta creada → 200 sin `Set-Cookie`;
- con la base caída (pool cerrado) y una cookie válida → 503 sin `Set-Cookie`;
- renovar no crea ni borra filas en `session`.

### ¿Cambia el catálogo de diseño?
Sí, al cierre: la fila de la cookie de sesión.

## Estados que introduce
Ninguno.

## Comandos exactos de validación
```
cargo test --manifest-path src/server/Cargo.toml --test session_renewal
bash .claude/scripts/aes-lock.sh servers -- npm --prefix tests/acceptance test -- --grep "@US-026(?![\w-])"
bash .claude/scripts/aes-lock.sh servers -- npm --prefix tests/acceptance test -- --grep "@US-003(?![\w-])"
bash ci/validate.sh
```

## Presupuesto
- **Production budget:** 40
- **Test budget:** 120

## Plan de commits
1. `feat(US-026): la cookie de sesión dura 400 días` — `set_cookie`, con los cambios en `account.rs` y `login.rs`
2. `feat(US-026): abrir la app renueva la sesión` — `get_session`, con `session_renewal.rs`

## Condición de finalización
Los criterios AC-01 a AC-05 en verde, la regresión de US-003 en verde, `bash ci/validate.sh` en verde, el guardián sin alertas y el informe con la sección de revisión de seguridad.
