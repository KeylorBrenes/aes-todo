# TASK-001 — El servidor guarda y entrega las etiquetas a quien tiene sesión

- **Historia:** US-018
- **Track:** T2
- **Estado:** Ready
- **Agente asignado:** programmer
- **Nivel de modelo:** claude:sonnet — solo Claude, por decisión del humano (D-05)
- **Datos que ve el rol:** solo código
- **Riesgo:** Bajo
- **Depende de:** none
- **Ciclos FAIL acumulados:** 0 / 3

## Objetivo y resultado esperado
`GET` y `POST /api/labels` funcionan según el contrato de `specs/US-018/plan.md`, y solo con sesión.

## Alcance
La migración de la tabla `label`, el dominio del nombre y el color, el almacén, las dos rutas y sus pruebas.

## Fuera de alcance
- La web (TASK-002).
- Editar, eliminar o asignar etiquetas a tareas (US-019 a US-021). Ninguna relación con `task`.
- Ordenar por nombre en el servidor: la web ordena.

## Criterios que pone en verde
`none` (`TASK-001.criteria`): pone en verde las pruebas técnicas de esta nota, que cubren los bordes de la API. Las pruebas de aceptación de AC-09 deberían pasar ya con esta tarea (se corren abajo), pero la CI las exige con TASK-002, para que TASK-002 pueda programarse en paralelo contra el contrato.

## Contexto técnico
Contrato: `specs/US-018/plan.md`. Es el mismo corte que `domain/task.rs`, `store/task.rs` y `http/tasks.rs` (US-004): se copia su forma. El dominio no depende de Axum ni de SQLx (`check_layers`).

## Superficie de cambio
Publicada en `specs/US-018/TASK-001.scope`.

## Restricciones y permisos
Sin dependencias nuevas.

## Nota de diseño

### Piezas
| Pieza | Nueva o existente | Responsabilidad (una) |
|---|---|---|
| `migrations/20261209150143_label.sql` | Nueva | La tabla `label` |
| `domain/label.rs`, `LabelName` | Nueva | Nombre válido: `parse(raw: &str) -> Result<LabelName, LabelNameError>` quita los blancos Unicode de los extremos (`str::trim`), exige no vacío (`Required`) y 30 puntos de código como máximo (`TooLong`). `as_str()` y `key()`: el nombre en minúsculas (`str::to_lowercase`), la forma con que se compara |
| `domain/label.rs`, `LabelColor` | Nueva | `enum` de los 8 colores. `parse(raw: &str) -> Option<LabelColor>` acepta solo las claves exactas del contrato; `as_str()` devuelve la clave |
| `domain/label.rs`, `Label` | Nueva | Una etiqueta guardada: `id: i64`, `name: String`, `color: String` (la clave, tal como está en la base) |
| `domain/mod.rs` | Existente | `pub mod label;` |
| `store/label.rs`, `create` y `list` | Nueva | `create(pool, &LabelName, LabelColor) -> Result<Label, CreateLabelError>` con `INSERT … RETURNING id, name, color`; `CreateLabelError::Taken` si la base rechaza por la unicidad de `name_key`, `Database(sqlx::Error)` si no. `list(pool)` en orden `id ASC` |
| `store/mod.rs` | Existente | `pub mod label;` |
| `http/labels.rs` | Nueva | `list_labels` y `create_label`, con `SignedIn` primero, como `http/tasks.rs` |
| `http/mod.rs` | Existente | `.route("/labels", get(labels::list_labels).post(labels::create_label))` y el comentario del router |

**Migración.**
```sql
CREATE TABLE label (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT    NOT NULL,
  name_key   TEXT    NOT NULL UNIQUE,
  color      TEXT    NOT NULL CHECK (color IN ('tomato','amber','olive','teal','blue','violet','pink','slate')),
  created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
```
`created_at` no sale en la API: queda para el orden y lo que venga.

**Repetidos.** La unicidad la garantiza `UNIQUE (name_key)`, no una consulta previa: dos `POST` a la vez no pueden dejar dos. La violación se reconoce con `sqlx::Error::Database(e)` y `e.is_unique_violation()`.

**`create_label`.** Cuerpo `CreateLabelBody { name: String, color: String }` (un campo ausente o de otro tipo es `JsonRejection` → `invalid_body`). Valida nombre y color y junta los errores en un `BTreeMap` (`name` → `required`/`length`; `color` → `invalid`): si hay alguno, `validation_failed` sin tocar la base. `Taken` → `validation_failed` con `name` → `taken`. Otro error de la base → `database_unavailable`, con `tracing::error!`, como en tareas. Éxito → 201 con `LabelBody { id, name, color }`.

### Patrón (nivel 2)
- **Ninguno.** Las mismas tres capas que las tareas.

### Lo que no se hace
- Sin consulta «¿existe?» antes de insertar.
- Sin `COLLATE NOCASE`: solo cubre ASCII; la clave la calcula el dominio.
- Sin tipo propio de error HTTP nuevo: `validation_failed` ya da la forma.
- Sin generalizar `TaskText` y `LabelName` en un tipo común: reglas distintas (saltos de línea, largo).

### Pruebas que la tarea obliga a cambiar
| Prueba | Por qué cambia / por qué no | En la superficie |
|---|---|---|
| `src/server/tests/tasks.rs` | Sus `signed_in_app` y `error_code` locales pasan a `tests/common/mod.rs` (las usa también `labels.rs`; el guardián rechaza los helpers repetidos). Solo un commit `struct:` que borra las copias y las importa; ninguna aserción cambia (amplía la superficie con aprobación del humano, 2026-12-09) | Sí |
| Las demás de `tests/` | No cambian | No |
| `src/server/tests/common/mod.rs` | Recibe `signed_in_app` y `error_code`, y lo que haga falta para las pruebas de etiquetas; los existentes no cambian | Sí |

### Nivel 1 donde no es obvio
`name` y `name_key` salen de la misma `LabelName`: nunca se calcula la clave en otro lugar (convención de `CLAUDE.md`: se compara con la misma normalización con que se guardó).

### Bordes de la API
| Caso | Respuesta |
|---|---|
| Sin sesión, `GET` o `POST` (también con cuerpo inválido) | 401, y nada guardado |
| `{"name":"  Casa  ","color":"tomato"}` | 201 `{"id":…,"name":"Casa","color":"tomato"}` |
| Nombre de 30 puntos de código (también emoji) / de 31 | 201 / 400 `name: length` |
| Nombre `""`, `"   "`, `"　"` | 400 `name: required` |
| `"casa"` y `" CASA "` con «Casa» guardada; `"ÉXITO"` con «éxito» | 400 `name: taken` |
| `"Café"` con «Cafe» guardada | 201 |
| Color `"Tomato"`, `" tomato"`, `"red"`, `""` | 400 `color: invalid` |
| Nombre vacío y color inválido | 400 con los dos campos |
| Sin `name`, sin `color`, `color: 3`, cuerpo que no es JSON | 400 `invalid_body` |
| Campo desconocido (`"id": 99`) | Se ignora |
| `GET` | 200, todas, `id` ascendente, con los nombres tal como se guardaron |
| Base caída | 503 `database_unavailable` |

### Casos que cubren las pruebas técnicas
- **Dominio (`#[cfg(test)]`):** cada fila de nombre y color de la tabla de bordes; `key()` de «Casa», «CASA» y «casa» es la misma y la de «Café» y «Cafe» no; las 8 claves se leen y `as_str` devuelve la misma.
- **HTTP (`src/server/tests/labels.rs`):** cada fila de la tabla de bordes, comprobando en la base que nada se guardó en los rechazos.

### ¿Cambia el catálogo de diseño?
Sí, al cierre: la unicidad por `name_key` calculada en el dominio, y las claves de color en la API.

## Comandos exactos de validación
```
cargo test --manifest-path src/server/Cargo.toml --test labels
cargo test --manifest-path src/server/Cargo.toml --lib
bash .claude/scripts/aes-lock.sh servers -- npm --prefix tests/acceptance test -- --grep "@US-018-AC-09(?![\w-])"
bash ci/validate.sh
```

## Presupuesto
- **Production budget:** 180
- **Test budget:** 300
