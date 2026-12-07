# ST-002 — Plan de pruebas de aceptación

Lote T1 sin `plan.md`: el contrato está en la sección «Contrato para las pruebas» de `ST-002.md`.

## Qué comprueba cada defecto

| Defecto | Comprobación | Dónde |
|---|---|---|
| BUG-004 | Comando de verificación (`no-red`, el arreglo es de QA y va en este PR) | `specs/ST-002/BUG-004.verify`; el arreglo está en `specs/CH-001/CH-001.verify` |
| BUG-005 | Comando de verificación (RED confirmado) | `specs/ST-002/BUG-005.verify` |
| BUG-006 | Prueba de aceptación `@ST-002 @BUG-006` (RED confirmado) y una de caracterización | `tests/acceptance/tests/st-002.spec.ts`, `tests/acceptance/tests/us-003.spec.ts` |

### BUG-004
- Arreglo: `CH-001.verify` pide el candado `servers` al principio (se vuelve a ejecutar dentro de `aes-lock.sh servers --`) y, ya con él, mide. La espera no cuenta en los 2 minutos, y como el candado queda tomado el `npm test` interior no espera y no comparte el puerto con otra corrida. Si el candado ya está tomado (`ci/run-verify.sh` lo hace), no vuelve a pedirlo.
- `BUG-004.verify` no corre la suite: monta un repositorio de juguete sin `fixtures/app.ts` (ahí `CH-001.verify` termina en seguida con «no existe»), deja el candado en manos de otro proceso vivo y comprueba que, mientras lo tiene, `CH-001.verify` no empieza a comprobar, y que al liberarse empieza y termina. Dura unos 9 s. Probado a mano contra la versión anterior de `CH-001.verify`: falla («empezó a comprobar con el candado ocupado»); contra la nueva pasa.
- Evidencia de una sola vez para el PR: 10 corridas seguidas de `bash specs/CH-001/CH-001.verify` con la suite de US-001 (13 pruebas, unos 25 s cada una): las 10 con código de salida 0.

### BUG-005
- Recorre `src/server/src/**/*.rs` y mide en caracteres (no bytes) toda línea con comentario (`//`, `///`, `//!`, `/* */` y comentarios al final de una línea de código, fuera de cadenas de texto). El código y las firmas largas no cuentan.

### BUG-006
- `st-002.spec.ts`: con la sesión iniciada, se renombra la tabla `session` desde fuera (con `node:sqlite`, ayudante `support/database.ts`) y se pide `DELETE /api/session` con la cookie: 503 con `error.code = database_unavailable` y el registro contiene «no se pudo cerrar la sesión» (ancla positiva) y no «no se pudo consultar la sesión».
- Cada prueba tiene su propio servidor y su propia base: no hay datos compartidos ni totales globales.

## Pruebas de caracterización
- `us-003.spec.ts`, `BUG-006 si la base falla al consultar la sesión…`, etiqueta `@US-003` (la consulta de la sesión es de US-003; no lleva `@ST-002` ni `@BUG-006` porque pasa antes del arreglo y rompería el RED del lote). Con la misma rotura de la base, `GET /api/session` responde 503 `database_unavailable` y el registro dice «no se pudo consultar la sesión», no «no se pudo cerrar la sesión». Protege la otra mitad del criterio: que el arreglo no cambie el mensaje de la consulta.

## Casos negativos y de frontera
- BUG-006: la respuesta no cambia (503 + código) y la ausencia del mensaje equivocado se comprueba después de ver el correcto.
- BUG-005: se cuenta en caracteres; el comentario de `account.rs:78` mide 117 caracteres (120 bytes) y el de `session_cookie.rs:30`, 104.

## Cambios en pruebas existentes (revisar línea por línea)
- `fixtures/app.ts`: `AppHandle` gana `logs()` (el registro del servidor de la prueba). Solo añade; ninguna prueba anterior lo usa.
- `support/session.ts`: `apiLogin()` pasa de `us-003.spec.ts` a los ayudantes compartidos (se necesita en dos suites). `us-003.spec.ts` lo importa; el cuerpo es el mismo. Es un cambio `struct:` aparte de la prueba nueva.
- `us-003.spec.ts`: una prueba nueva de caracterización; ninguna aserción anterior cambia.
- Regresión: `@US-002` y `@US-003` completas en verde (33 pruebas).

## Confirmed RED

```
Item: @ST-002 | tests found: 1 | run: 1
  - [failed] BUG-006 si la base falla al cerrar la sesión, el registro dice «no se pudo cerrar la sesión» y no «no se pudo consultar la sesión», y la respuesta sigue siendo 503 database_unavailable  →  Error: expect(received).toContain(expected) // indexOf

| Criterion | Test | Result against the base | First line of the failure |
|---|---|---|---|
| BUG-006 | BUG-006 si la base falla al cerrar la sesión, el registro dice «no se pudo cerrar la sesión» y no «no se pudo consultar la sesión», y la respuesta sigue siendo 503 database_unavailable | failed | Error: expect(received).toContain(expected) // indexOf |

Traceability OK: 1 tests, all with a criterion from specs/ST-002/ST-002.md.
RED confirmed: the 1 tests of @ST-002 ran and failed. Check above that each one fails for the expected reason.
```

Motivo del fallo (esperado): el registro recibido era `ERROR aes_todo_server::http::session: no se pudo consultar la sesión error=… no such table: session`; esperaba «no se pudo cerrar la sesión».

Verificaciones (`ci/run-verify.sh red`, con los archivos en el índice porque aún no hay commit):

```
INFO [verify] specs/ST-002/BUG-004.verify declares no RED: el arreglo (specs/CH-001/CH-001.verify) es de QA y va en este mismo PR; lo aprueba el humano (D-02).  (requires explicit human approval)
── specs/ST-002/BUG-005.verify (red)
   │ BUG-005 NO se cumple: hay comentarios de más de 100 columnas:
   │   - src\server\src\domain\account.rs:78: comentario de 117 columnas
   │   - src\server\src\http\session_cookie.rs:30: comentario de 104 columnas
OK   [verify] specs/ST-002/BUG-005.verify (code 1)
AES verify (red): OK
```

## Supuestos que necesitan una decisión

| # | Supuesto | Tipo | Propuesta |
|---|---|---|---|
| 1 | `BUG-004.verify` declara `no-red`: su RED es el arreglo de `CH-001.verify` en este mismo PR. Se comprobó a mano que falla con la versión anterior. | interno (requiere aprobación humana de `no-red`, ya prevista en D-02) | Aprobar |
| 2 | Para romper la base desde fuera se usa `node:sqlite` (Node 22.13 o posterior, sin banderas). Si la CI usara un Node 22 anterior, habría que cambiar el ayudante `support/database.ts` (otro cliente SQLite) | interno | Mantener; la acción de la CI usa Node 22 |
| 3 | El registro se lee de la salida estándar y de error del servidor por la clave del mensaje («no se pudo cerrar la sesión»), sin depender del formato de `tracing` | interno | Mantener |
| 4 | BUG-005 cuenta como comentario también el comentario al final de una línea de código, y mide la línea completa en caracteres. Hoy no hay ninguno de ese tipo, así que no cambia el resultado | interno | Mantener |
| 5 | `.gitattributes` fija `eol=lf` para `*.sh` y `*.mjs` pero no para `*.verify`. En Windows con `autocrlf` un `.verify` podría salir con CRLF y fallar en bash. Está fuera de mi alcance (`.gitattributes` no es de QA) | interno | Añadir `*.verify text eol=lf` en un `chore/` aparte |
| 6 | La prueba de caracterización lleva solo `@US-003` y título `BUG-006…`; la tarea corre `@BUG-006` y no la verá. Si se quiere que la ejecute esa orden, habría que ponerle `@BUG-006`, pero entonces rompe el RED del lote si la CI lo busca por esa etiqueta | interno | Mantener como está |

Ningún supuesto es visible (no cambia lo que ve ni hace el usuario).
