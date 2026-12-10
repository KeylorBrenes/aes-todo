# TASK-001 — El número de una tarea en la dirección solo vale en su forma decimal de siempre

- **Historia/Enabler/Bug/Lote:** BUG-009
- **Track:** T1
- **Estado:** Ready
- **Agente asignado:** programador
- **Nivel de modelo:** claude
- **Datos que ve el rol:** solo código
- **Riesgo:** Low
- **Ciclos FAIL acumulados:** 0 / 3
- **Depends on:** none
- **Production budget:** 10
- **Test budget:** 10

## Objetivo y resultado esperado
`POST /api/tasks/{id}/start` y `PATCH /api/tasks/{id}` responden 404 `not_found` («La tarea no
existe») cuando `{id}` no está escrito como `[1-9][0-9]*` (por ejemplo `+1`, `01`, `001`, `+01`),
sin tocar la tarea. Con `1` siguen como hoy.

## Fuera de alcance
- Cualquier otra función de `tasks.rs`, `http/mod.rs`, el dominio, el almacén y la web.
- Los mensajes, los códigos de error y el resto de respuestas no cambian.

## Criterios que deja en verde
Única tarea: sin `.criteria`; la CI ejecuta las pruebas de `@BUG-009` y la regresión.

## Superficie de cambio
`specs/BUG-009/TASK-001.scope`. Sin dependencias nuevas.

## Nota de diseño

### Causa
`task_id` en `src/server/src/http/tasks.rs` usa `raw.parse::<i64>()`, que acepta un `+` delante y
ceros a la izquierda; después solo filtra `id > 0`.

### Piezas
| Pieza | Nueva o existente | Responsabilidad | Producción |
|---|---|---|---|
| `task_id` en `src/server/src/http/tasks.rs` | Existente | Antes de convertir, exige que `raw` empiece por un dígito de `1` a `9` y que todos sus bytes sean dígitos ASCII (`u8::is_ascii_digit`); si no, `task_not_found()`. Después, `parse::<i64>()` como hoy (un número demasiado grande sigue dando 404). El filtro `> 0` sobra con esa regla: se quita. Su comentario dice la regla nueva (`[1-9][0-9]*`) | ~6 |

Las dos rutas ya llaman a `task_id`: no se toca ningún manejador.

### Pruebas
| Prueba | Cambio |
|---|---|
| `src/server/tests/task_start.rs`, `an_id_that_does_not_exist_or_is_not_a_positive_integer_returns_404` | Añadir `"+1"`, `"01"`, `"001"` y `"+01"` a `ids` (la tarea 1 existe; sigue `started_rows == 0`). Sin el arreglo, `+1` da 200 (RED) |
| `src/server/tests/tasks.rs`, `patching_a_missing_or_invalid_id_returns_404` | Añadir los mismos cuatro valores a la lista (el texto de la tarea 1 sigue siendo `antes`) |
| Las demás | Sin cambios |

### Patrón (nivel 2)
**Ninguno.** Una validación dentro de una función existente.

### Lo que no se hace
- No se cambia el tipo del extractor (`Path<String>`) ni se crea un tipo nuevo para el número.
- No se redirige ni se normaliza: una forma distinta no existe.

### ¿Cambia el catálogo de diseño?
No.

## Plan de commits
1. `fix(BUG-009): el número de una tarea solo vale en su forma decimal de siempre` (la función y
   sus pruebas)

## Estados que introduce
Ninguno.

## Comandos de validación exactos
```
cargo test --manifest-path src/server/Cargo.toml --test task_start --test tasks
bash .claude/scripts/aes-lock.sh servers -- npm --prefix tests/acceptance test -- --grep "@BUG-009(?![\w-])"
bash ci/validate.sh
```
