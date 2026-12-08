# TASK-001 — Las pruebas del bloqueo no dependen de lo que tarde la base

- **Historia/Enabler/Bug/Lote:** BUG-008
- **Track:** T1
- **Estado:** Ready
- **Agente asignado:** programador
- **Nivel de modelo:** claude
- **Datos que ve el rol:** solo código
- **Riesgo:** Low
- **Ciclos FAIL acumulados:** 0 / 3
- **Depends on:** none
- **Production budget:** 10
- **Test budget:** 25

## Objetivo y resultado esperado
Las pruebas de `store::login_attempts` pasan aunque la base tarde unos segundos en responder, y el redondeo se comprueba con valores fijos.

## Fuera de alcance
- El comportamiento del bloqueo: `locked_for` devuelve lo mismo que hoy. La consulta SQL, `record_failure` y `clear` no cambian.
- `src/server/tests/` y cualquier otro archivo.

## Criterios que deja en verde
Única tarea: sin `.criteria`; la CI ejecuta `BUG-008.verify` y la regresión.

## Superficie de cambio
`specs/BUG-008/TASK-001.scope`. Sin dependencias nuevas.

## Nota de diseño

### Piezas
| Pieza | Nueva o existente | Responsabilidad | Producción |
|---|---|---|---|
| `fn remaining_seconds(millis: i64) -> Option<u64>` | Nueva, privada del módulo | Pasar los milisegundos que faltan a segundos, redondeados hacia arriba; `None` si son 0 o negativos. Es el cálculo que hoy está al final de `locked_for`, sin reloj ni base. `.max(1)` sobra, porque un valor mayor que 0 ya da al menos 1: se quita | 7 |
| `locked_for` | Existente | Consultar y devolver `remaining_millis.and_then(remaining_seconds)`. Su comentario de documentación sigue valiendo | 1 |

### Pruebas
| Prueba | Cambio |
|---|---|
| `los_segundos_que_faltan_se_redondean_hacia_arriba_y_valen_al_menos_uno` | Pasa a ser un `#[test]` sin base que llama a `remaining_seconds`: 1, 200, 999 y 1000 ms → `Some(1)`; 1001, 1500 y 2000 ms → `Some(2)` |
| Nueva: sin tiempo por delante no hay bloqueo | `remaining_seconds` con 0, -1 e `i64::MIN` → `None` |
| `el_quinto_fallo_bloquea_y_reinicia_el_contador` | El rango pasa de `59..=LOCKOUT` a `30..=LOCKOUT`. El margen de 30 s tolera una base lenta, y el mínimo sigue detectando un error de unidades |
| Las demás | Sin cambios: usan bloqueos de 60 s o ya vencidos, o no consultan el tiempo |

### Patrón (nivel 2)
**Ninguno.** Una función privada.

### Lo que no se hace
- No se añade un trait de reloj ni un parámetro «ahora» a `locked_for`: la hora la sigue poniendo SQLite.
- No se mueve la función a `domain/`: solo la usa este módulo.
- No se añaden esperas, reintentos ni `#[ignore]` a las pruebas.

### ¿Cambia el catálogo de diseño?
No.

## Plan de commits
1. `struct(BUG-008): el redondeo de los segundos de bloqueo, en una función sin reloj`
2. `test(BUG-008): las pruebas del bloqueo no dependen de lo que tarde la base`

## Estados que introduce
Ninguno.

## Comandos de validación exactos
```
cargo test --locked --manifest-path src/server/Cargo.toml store::login_attempts
bash ci/run-verify.sh green HEAD specs/BUG-008/BUG-008.verify
bash ci/validate.sh
```
