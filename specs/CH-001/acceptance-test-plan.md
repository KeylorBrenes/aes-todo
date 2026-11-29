# Plan de pruebas de aceptación — CH-001

- **Elemento:** [CH-001](CH-001.md) — chore T1 (presupuesto y reglas de velocidad en el perfil + fixture de aceptación que arranca el servidor ya compilado)
- **Contrato de interfaz:** no hay `plan.md`: es un chore sin contrato de interfaz. La fuente es la historia y sus decisiones D-01, D-02 y D-03.
- **Preparado por:** QA / diseñador de pruebas
- **Estado:** Listo para revisión (pendiente la ejecución de `run-verify.sh red` después de que el orquestador comprometa la rama; ver «Confirmado RED»).

## Fuente contractual

- `specs/CH-001/CH-001.md`: criterios AC-01 y AC-02, fuera de alcance y decisiones.
- `docs/aes/AES-CORE.md` 05 §12 (comandos de verificación y exención `# aes: no-red`) y 05 §13
  (presupuesto de retroalimentación).
- `ci/run-verify.sh` (regla de la exención) y `.github/workflows/aes.yml` (paso que ejecuta los
  comandos de verificación).
- `docs/project-profile.md`, sección «Feedback speed (05 §13)» (AC-02): ya escrita por el
  orquestador en el commit de documentación de la rama. La revisa el humano en el PR.

## Trazabilidad

No hay pruebas de Playwright nuevas ni etiquetas `@CH-001`: el elemento se comprueba con un
comando de verificación (`ci/red-check.mjs` solo aplica a pruebas de Playwright).

| Criterio | Comprobación | Tipo |
|---|---|---|
| AC-01 | `specs/CH-001/CH-001.verify` | Comando de verificación con `# aes: no-red` (D-02); lo aprueba el humano en el PR |
| AC-02 | Revisión del humano en el PR | Documentación, sin comando |

## Cambios en la suite de aceptación

El arreglo del chore es el fixture, así que entra en este PR (ruta de QA):

- `tests/acceptance/fixtures/app.ts`:
  - compila el servidor con `cargo build --locked --manifest-path src/server/Cargo.toml` **una
    sola vez por corrida** (bandera de módulo), igual que ya hacía con la web;
  - cada prueba arranca el binario ya compilado `src/server/target/debug/aes-todo(.exe)`, nunca
    `cargo run`;
  - conserva lo que no cambia: carpeta temporal y base nueva que no existía en cada prueba
    (`mkdtempSync` + `existsSync(dbPath)`), `DATABASE_URL`, `APP_ADDR`, `WEB_DIST`, el puerto
    fijo 5080, el tope de un worker y la opción `loginLockoutSeconds` de US-002
    (`LOGIN_LOCKOUT_SECONDS`);
  - `AppHandle`, `BASE_URL` y las opciones no cambian: ninguna prueba de US-001, US-002, EN-001
    ni ST-001 se toca.
- `tests/acceptance/README.md`: describe el fixture nuevo (compilación única y binario), sin
  mencionar `cargo run`.

## Pruebas de caracterización

Ninguna: AC-01 describe un cambio que hoy no existe (el fixture actual arranca `cargo run`) y
AC-02 es documentación que revisa el humano. No se inventan etiquetas que la CI no ejecute.

## Escenarios

### AC-01 — suite de US-001 en verde en menos de 2 min con el servidor ya compilado

Precondiciones y datos: el comando compila el servidor y la web **fuera de la medida** (D-03),
como hace la CI. Playwright arranca un servidor por prueba con una base SQLite nueva en una
carpeta temporal; ninguna prueba comparte datos ni compara totales.

Acción (solo el contrato del fixture y la suite existente):

```bash
bash specs/CH-001/CH-001.verify
# dentro: npm --prefix tests/acceptance test -- --grep "@US-001(?![\w-])" --reporter=list,json
```

Resultado esperado:

1. Contrato del fixture (lo que el tiempo no demuestra solo; ver A-03):
   - no arranca el servidor con `cargo run`;
   - arranca `src/server/target/debug/aes-todo(.exe)`;
   - compila el servidor con `cargo build --locked`;
   - cada prueba parte de una base nueva (`mkdtempSync` + `existsSync(dbPath)`);
   - conserva `loginLockoutSeconds` y `LOGIN_LOCKOUT_SECONDS`.
2. La corrida completa son **14 pruebas** (se comprueba contra `playwright test --list`, para que
   una corrida parcial no pueda pasar).
3. Ningún fallo inesperado. Los dos fallos de AC-05 de US-001 que D-05 de US-002 cambió para
   exigir la pantalla «Iniciar sesión» se toleran mientras US-002 no esté implementado (A-01).
4. Menos de 120 s (medidos con `date +%s`; 120 s exactos no cumplen, A-04).

Limpieza: Playwright detiene el servidor de cada prueba y borra su carpeta temporal; el comando
borra su carpeta temporal.

### AC-02 — sección «Feedback speed (05 §13)» en el perfil

Comprobación humana en el PR: presupuesto (prueba enfocada < 30 s, suite del elemento < 2 min,
CI de una tarea < 5 min) y reglas de este stack (compilación en la CI, fixture, corridas
enfocadas, un worker, candado de servidores y pendiente de `CARGO_TARGET_DIR`). Sin comando.

## Casos negativos y de borde

- El fixture vuelve a `cargo run`: el comando falla por la comprobación `['"]run['"]`.
- El fixture no arranca el binario compilado: falla por `target.*debug.*aes-todo`.
- El fixture deja de compilar el servidor: falla por `build --locked`.
- El fixture comparte la base entre pruebas o deja de partir de una base inexistente: falla la
  comprobación de carpeta temporal y, sobre todo, las pruebas de US-001 que exigen base vacía.
- Se pierde la opción `loginLockoutSeconds` de US-002: falla la comprobación estática (y, cuando
  US-002 esté implementado, sus pruebas de AC-05).
- Una corrida parcial (menos de 14 pruebas): falla la comparación con `playwright test --list`.
- Un fallo distinto de los dos conocidos (incluido `skipped` o `notRun`): falla.
- La suite tarda 120 s o más: falla el presupuesto.
- La compilación previa del servidor o de la web falla: el comando falla con el motivo.

## Seguridad y autorización

No aplica: el chore no cambia la app ni el contrato. El fixture no relaja nada —sigue con un
servidor por prueba, base nueva en carpeta temporal, puerto fijo y sin compartir estado entre
pruebas— y no introduce secretos.

## Regresión relevante

- `@US-001`: es la suite que mide AC-01 (14 pruebas).
- `@US-002`: usa el mismo fixture; su AC-05 depende de `loginLockoutSeconds`, que se conserva.
  Hoy está en RED hasta que se implementen sus tareas (CH-001 se integra antes).
- `@EN-001` y `@ST-001`: usan `AppHandle` y `BASE_URL` sin cambios; comprobadas contra el fixture
  nuevo en esta rama: `@EN-001` 6/6 en verde (8,4 s) y `@ST-001` 5/5 en verde (7,1 s).

## Automatización y entorno

- Comando: `bash specs/CH-001/CH-001.verify` (desde la raíz; en la CI lo ejecuta
  `ci/run-verify.sh`).
- Dependencias: Rust (`cargo`), Node y `npm`, Playwright con Chromium. Si faltan
  `tests/acceptance/node_modules` o `src/web/node_modules`, el comando ejecuta `npm ci` (A-06).
- Medida: compilación fuera de la medida (D-03); después, la corrida completa de Playwright,
  que incluye la recompilación incremental del fixture. Presupuesto 120 s (05 §13).
- La compilación única es por worker: Playwright recicla el worker después de una prueba fallida,
  así que mientras los dos fallos de US-002 estén ahí repite una compilación incremental
  (`cargo build` ~0,4 s y web ~0,2 s); en una corrida verde compila una sola vez (A-02).
- `ci/run-verify.sh` da 300 s por comando; en una máquina fría la primera compilación de Rust
  puede acercarse a ese tope. En la CI el paso STACK ya compiló (`cargo build --locked`), así que
  la corrida medida ronda el minuto.

## Supuestos que necesitan una decisión

| ID | Tipo | Supuesto | Opción propuesta |
|---|---|---|---|
| A-01 | interno (cambia cómo se observa AC-01; el orquestador decide y el humano puede vetarlo en el PR) | AC-01 dice «pasa en verde», pero hoy dos pruebas `@US-001-AC-05` están en rojo porque D-05 de US-002 las cambió para exigir la pantalla «Iniciar sesión», que US-002 aún no ha implementado, y CH-001 se integra **antes** de sus tareas. El comando tolera exactamente esos dos fallos (por título) y falla con cualquier otro; cuando US-002 esté, pasarán y la lista quedará sin uso. | Aceptar. La alternativa estricta haría AC-01 inverificable hasta US-002 y contradiría el orden que fija la historia. Si el orquestador prefiere la lectura estricta, que lo lleve al humano antes de integrar (D-02). |
| A-02 | interno | «Compila una sola vez por corrida» se cumple con una bandera de módulo; Playwright reinicia el worker tras una prueba fallida, por lo que con los dos fallos de A-01 la compilación se repite (incremental, < 1 s). En verde, una sola vez. | Aceptar; el coste es despreciable y no cambia el presupuesto. |
| A-03 | interno | El presupuesto de 2 min por sí solo no distingue el arreglo en una máquina rápida (con el fixture anterior la misma suite tardó 104 s en esta máquina, incluida la primera compilación). Por eso el comando comprueba también en el código del fixture lo que AC-01 exige: binario compilado, no `cargo run`, `cargo build --locked`, base nueva y `loginLockoutSeconds`. | Aceptar; son las condiciones literales del criterio, no una interpretación. |
| A-04 | interno | La medida usa `date +%s` con resolución de 1 s y exige `< 120` (120 s exactos fallan). Incluye la compilación incremental del fixture y excluye la compilación previa (D-03). | Aceptar (D-03 ya lo decidió; el orquestador puede vetarlo). |
| A-05 | interno | «La suite completa» se comprueba contando las pruebas con `playwright test --list` y exigiendo el mismo número en el informe JSON (14), para que una corrida parcial no pase el presupuesto. | Aceptar. |
| A-06 | interno | Si faltan las dependencias de Node, el comando ejecuta `npm ci` para poder correrlo en local; en la CI ya están instaladas. | Aceptar. |
| A-07 | interno (CI) — **resuelto: el orquestador lo renombró a `CH-001.verify` (D-04 de la historia)** | El archivo se llamaba `CH-001-AC-01.verify`, como fijaba la historia. En una rama `spec/CH-001-close`, el paso de aceptación de `.github/workflows/aes.yml` exige, para la etiqueta del elemento, un `CH-001.verify` o una prueba `@CH-001`; con este nombre podría responder «There are no acceptance tests for @CH-001». En la rama `qa/CH-001` no aplica (solo corre el RED de `run-verify.sh`, exento). | El orquestador decide al cerrar: renombrar a `CH-001.verify` (toca el nombre aprobado en la historia), añadir un `CH-001.verify` que delegue (repite la corrida), o ajustar la CI en otro elemento. Si no hay rama de cierre para chores, no hay nada que hacer. |

## Confirmado RED

El criterio se comprueba con un comando de verificación, y su RED está **exento por diseño**
(D-02): el arreglo va en este mismo PR, así que no puede fallar antes de él.

- Comando que ejecuta la CI en `qa/CH-001` y que hay que repetir al comprometer la rama:

  ```bash
  bash ci/run-verify.sh red HEAD specs/CH-001/CH-001.verify
  ```

- Estado en este worktree: **no ejecutado todavía por una limitación de la herramienta**, no del
  comando. `run-verify.sh` lee el archivo del ref con `git show "$ref:$path"`; QA no hace commits
  y el archivo aún no está en `HEAD`, así que `git show HEAD:specs/CH-001/CH-001.verify`
  no existe. Mi intento de crear un ref temporal (commit desechable) fue **denegado por
  permisos**; no lo reintento. El orquestador debe comprometer la rama y ejecutar el comando.
  Salida esperada (la exención):

  ```text
  INFO [verify] specs/CH-001/CH-001.verify declares no RED: el arreglo (el fixture de aceptación) va en este mismo PR; lo aprueba el humano (D-02).  (requires explicit human approval)
  AES verify (red): OK
  ```

- La regla de la exención, aplicada al archivo con el mismo `sed` que usa `run-verify.sh`, ya
  devuelve el motivo:

  ```text
  $ head -n 5 specs/CH-001/CH-001.verify | sed -n 's/^#[[:space:]]*aes:[[:space:]]*no-red[[:space:]]*//p' | head -n1
  el arreglo (el fixture de aceptación) va en este mismo PR; lo aprueba el humano (D-02).
  ```

### Corrida en verde contra el fixture nuevo (extracto literal)

```text
Fixture OK: arranca el binario ya compilado (no «cargo run»), compila el servidor y la web una vez por corrida, cada prueba parte de una base nueva y conserva loginLockoutSeconds.
Compilando el servidor y la web una vez, fuera de la medida (D-03)…
Midiendo la suite completa de @US-001 (presupuesto: menos de 120 s)…
Running 14 tests using 1 worker
  ok  1 [chromium] › tests\us-001.spec.ts:85:1 › AC-01 sin cuenta, la app muestra «Crear la cuenta» con sus campos, el botón de mostrar, el indicador de largo («Faltan 12 caracteres» desde vacío) y «Crear cuenta» @US-001 @US-001-AC-01 (2.6s)
  ok  2 [chromium] › tests\us-001.spec.ts:108:1 › AC-02 con un usuario y una contraseña válidos se crea la cuenta, el dueño entra con su sesión, ve el usuario en minúsculas y sigue dentro al recargar @US-001 @US-001-AC-02 (1.9s)
  ok  3 [chromium] › tests\us-001.spec.ts:135:1 › AC-02 con el usuario mínimo (3 caracteres) y la contraseña mínima (12) se crea la cuenta @US-001 @US-001-AC-02 (1.9s)
  ok  4 [chromium] › tests\us-001.spec.ts:153:1 › AC-02 con el usuario máximo (32 caracteres) y la contraseña máxima (128) se crea la cuenta @US-001 @US-001-AC-02 (1.8s)
  ok  5 [chromium] › tests\us-001.spec.ts:170:1 › AC-02 una contraseña de 12 caracteres Unicode (emojis) es válida: se cuentan puntos de código, no bytes @US-001 @US-001-AC-02 (1.8s)
  ok  6 [chromium] › tests\us-001.spec.ts:186:1 › AC-03 con datos inválidos no se crea la cuenta, cada campo con problema muestra qué corregir y lo escrito se conserva @US-001 @US-001-AC-03 (1.5s)
  ok  7 [chromium] › tests\us-001.spec.ts:293:1 › AC-04 «Mostrar contraseña» muestra el texto y cambia a «Ocultar contraseña»; desde vacío el indicador dice «Faltan 12 caracteres», cuenta los que faltan y desaparece al llegar a 12 @US-001 @US-001-AC-04 (1.0s)
  x   8 [chromium] › tests\us-001.spec.ts:334:1 › AC-05 con la cuenta ya creada, quien abre la app sin sesión ve «Iniciar sesión» sin el formulario de crear cuenta y no puede crear otra por la API @US-001 @US-001-AC-05 (16.3s)
  ok  9 [chromium] › tests\us-001.spec.ts:382:1 › AC-05 dos peticiones simultáneas con la base vacía crean una sola cuenta: una recibe 201 y la otra 409 @US-001 @US-001-AC-05 (3.2s)
  x  10 [chromium] › tests\us-001.spec.ts:426:1 › AC-05 si la cuenta se crea mientras se llena el formulario, al pulsar «Crear cuenta» se ve «Iniciar sesión» sin el formulario de crear cuenta @US-001 @US-001-AC-05 (16.5s)
  ok 11 [chromium] › tests\us-001.spec.ts:459:1 › AC-06 si el servidor falla, se ve «No se pudo crear la cuenta. Intentar de nuevo.», lo escrito se conserva, no queda cuenta a medias y al reintentar se crea @US-001 @US-001-AC-06 (3.5s)
  ok 12 [chromium] › tests\us-001.spec.ts:514:1 › AC-08 en escritorio la pantalla vacía y con errores no tiene incumplimientos WCAG 2.2 AA @US-001 @US-001-AC-08 (1.7s)
  ok 13 [chromium] › tests\us-001.spec.ts:533:1 › AC-08 en un celular de 360 px la pantalla vacía, con errores y con el aviso de fallo no tiene incumplimientos WCAG 2.2 AA ni desplazamiento horizontal @US-001 @US-001-AC-08 (2.1s)
  ok 14 [chromium] › tests\us-001.spec.ts:576:1 › AC-08 todo el alta de la cuenta se puede hacer solo con el teclado @US-001 @US-001-AC-08 (2.0s)
  2 failed
  12 passed (60.0s)
Tiempo de la corrida completa: 62 s (presupuesto: < 120 s).
  - fallo conocido, pendiente de US-002 (D-05): AC-05 con la cuenta ya creada, quien abre la app sin sesión ve «Iniciar sesión» sin el formulario de crear cuenta y no puede crear otra por la API
  - fallo conocido, pendiente de US-002 (D-05): AC-05 si la cuenta se crea mientras se llena el formulario, al pulsar «Crear cuenta» se ve «Iniciar sesión» sin el formulario de crear cuenta
Suite de @US-001: 14 pruebas, 12 en verde, 2 fallo(s) conocido(s) de US-002 pendiente.
AC-01 OK: el fixture arranca el binario ya compilado y la suite de US-001 pasa en verde en 62 s (< 120 s).
```

Los dos fallos son los esperados: `getByRole('heading', { name: 'Iniciar sesión' })` no existe
porque US-002 aún no está implementado. Ninguno es un error del fixture ni de la prueba.

### El comando distingue el fixture anterior

Aplicando las comprobaciones del comando al `app.ts` de `HEAD` (el fixture con `cargo run`) y al
nuevo, respectivamente:

```text
== HEAD:tests/acceptance/fixtures/app.ts
  OK   ['"]run['"]
  FALTA target.*debug.*aes-todo
  FALTA build --locked
  OK   mkdtempSync
  OK   existsSync\(dbPath\)
  OK   loginLockoutSeconds
  OK   LOGIN_LOCKOUT_SECONDS
== tests/acceptance/fixtures/app.ts
  FALTA ['"]run['"]
  OK   target.*debug.*aes-todo
  OK   build --locked
  OK   mkdtempSync
  OK   existsSync\(dbPath\)
  OK   loginLockoutSeconds
  OK   LOGIN_LOCKOUT_SECONDS
```

## Protección

- Ubicación de la suite visible: `tests/acceptance/**` (ruta protegida, solo QA).
- Suite holdout: no hay para un chore sin comportamiento de producto.
- Commit/rama de confianza: `dev`; el comando se ejecuta desde la copia protegida
  (`run-verify.sh` toma el archivo del ref).
- Mecanismo (L3): rutas protegidas + CODEOWNERS + la CI ejecuta la copia del elemento desde la
  rama protegida, nunca la del programador.
- Quién aprueba cambios: el humano, en el PR (D-02: la exención `no-red` requiere aprobación
  explícita).

## Aprobación

- QA: este plan y el comando `specs/CH-001/CH-001.verify`.
- Humano que aprueba los criterios **y la exención `no-red`**: GG_WellCoded, en el PR.
- Fecha/commit de base: `dev` = `face453`; rama `qa/CH-001` = `6b6be7c` + los cambios de QA.
