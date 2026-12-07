# TASK-001 — El registro dice qué operación de sesión falló y los comentarios caben en 100 columnas

- **Historia/Enabler/Bug/Lote:** ST-002 (BUG-005, BUG-006)
- **Track:** T1
- **Estado:** Ready
- **Agente asignado:** programador
- **Nivel de modelo:** claude
- **Datos que ve el rol:** solo código
- **Riesgo:** Low
- **Ciclos FAIL acumulados:** 0 / 3
- **Depends on:** none
- **Production budget:** 20
- **Test budget:** 0

## Objetivo y resultado esperado
Si la base falla al cerrar la sesión, el registro del servidor dice «no se pudo cerrar la sesión». Ningún comentario de `src/server/src/` pasa de 100 columnas.

## Fuera de alcance
- Las respuestas HTTP, los códigos de error y el texto «La base de datos no responde».
- Los mensajes de registro de `login.rs`, `account.rs` y `health.rs` (`http/`).
- El contenido de los comentarios: solo se reparten en líneas.

## Criterios que deja en verde
Única y última tarea del lote: sin `.criteria`; la CI ejecuta BUG-004, BUG-005 y BUG-006 más la regresión.

## Superficie de cambio
`specs/ST-002/TASK-001.scope`. Sin dependencias nuevas.

## Nota de diseño

### Piezas
| Pieza | Nueva o existente | Responsabilidad | Producción |
|---|---|---|---|
| `http/session.rs` — `sign_out` | Existente | Registrar «no se pudo cerrar la sesión» con el error, en el `map_err` de `delete_session`, y devolver el mismo `ApiError::database_unavailable("La base de datos no responde")` | 6 |
| `http/session.rs` — `database_unavailable` | Existente, sin cambios | Queda solo para `get_session` | 0 |
| `domain/account.rs` — comentario de `credentials_match` | Existente | Mismo texto, repartido en líneas de 100 columnas o menos | 4 |
| `http/session_cookie.rs` — comentario de `clear_cookie` | Existente | Ídem | 2 |

### Patrón (nivel 2)
**Ninguno.** Un cierre en `map_err`, como en `login.rs`.

### Lo que no se hace
- No se añade un parámetro «operación» a `database_unavailable` ni un módulo común de errores de base: solo hay dos mensajes.
- No se añade una prueba técnica que capture el registro: lo comprueba la de aceptación `@BUG-006`.

### ¿Cambia el catálogo de diseño?
No.

## Plan de commits
1. `fix(ST-002): el registro distingue cerrar la sesión de consultarla (BUG-006)`
2. `struct(ST-002): comentarios en 100 columnas (BUG-005)`

## Estados que introduce
Ninguno.

## Comandos de validación exactos
```
cargo test --manifest-path src/server/Cargo.toml --test logout
npm --prefix tests/acceptance test -- --grep "@BUG-006(?![\w-])"
bash ci/run-verify.sh green HEAD specs/ST-002/BUG-005.verify
bash ci/validate.sh
```
