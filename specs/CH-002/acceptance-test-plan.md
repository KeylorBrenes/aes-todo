# Plan de pruebas de aceptación — CH-002

## Alcance

CH-002 es un *chore* (D-01): no cambia el comportamiento de la aplicación, sino el
`package-lock.json` de `src/web` para que la auditoría de dependencias vuelva a pasar.
El único criterio, **AC-01**, no se comprueba con una prueba de aceptación de Playwright
(no hay pantalla ni respuesta HTTP que observar), sino con un **comando de verificación**
(AES 05 §12): `specs/CH-002/CH-002.verify`.

No existe `specs/CH-002/plan.md` (contrato de interfaz): al no haber interfaz, el contrato
aplicable son `specs/CH-002/CH-002.md` (tabla de criterios), `specs/CH-002/TASK-001.md`
(alcance exacto del arreglo y versiones) y las decisiones D-02 y D-03 de la historia.

## Criterio → comprobación

| Criterio | Etiqueta | Comprobación | Qué exige |
|---|---|---|---|
| AC-01 | `@CH-002-AC-01` | `specs/CH-002/CH-002.verify` | En `src/web`, `npm --prefix src/web audit --audit-level=high` termina con código 0 y el lockfile resuelve `cross-spawn` >= 7.1.1 y `minimatch` >= 11.0.10 en **cada entrada donde aparezcan** (si un paquete deja de estar, no falla). |

La etiqueta `@CH-002-AC-01` es la que la aceptación del pipeline reconoce; el comando se
llama `CH-002.verify` porque la historia lo designa así en la columna «Comprobación» de
AC-01, y `ci/aes-ctx.sh` incluye `specs/<ID>/<ID>.verify` en `verify_green`.

El comando comprueba **solo lo que debe seguir siendo cierto después del cambio** (AES 03
§8). No compara con la rama base ni ejecuta `ci/validate.sh`:

- **Sin comparación con la base**: una comprobación de «solo cambian estos dos paquetes»
  fallaría si un elemento posterior actualiza legítimamente otra dependencia del lockfile.
  Que el diff solo toque el lockfile lo revisan el verificador y el humano.
- **Sin `ci/validate.sh`**: la CI ya lo ejecuta en el paso STACK antes de los comandos de
  verificación; repetirlo dentro del comando duplicaría el tiempo (perfil 05 §13).

## Pruebas de caracterización

Ninguna. No hay comportamiento previo que caracterizar: el elemento no toca código de la
aplicación, solo el lockfile de dependencias de desarrollo.

## Casos negativos y de frontera que cubre el comando

1. **Versiones mínimas (negativo)**: hoy `cross-spawn` está en 7.0.6 (< 7.1.1) y
   `minimatch` en 11.0.9 (< 11.0.10); el comando falla por ese motivo antes de la auditoría.
2. **Cada entrada donde aparezcan (frontera)**: recorre todas las entradas del lockfile
   (`packages` de lockfile v2/v3, incluidas copias anidadas como
   `node_modules/<paquete>/node_modules/minimatch`, y el árbol `dependencies` de v1). No
   basta con que una copia esté corregida.
3. **Ausencia permitida (frontera)**: si un elemento futuro deja de traer `cross-spawn` o
   `minimatch`, el comando **no** falla. Es un invariante hacia adelante, no una foto de la
   lista de dependencias actual.
4. **Comparación semver**: `x.y.z` con sufijo `-prerelease` opcional; una versión final es
   mayor que su prerelease. Una versión futura superior a la mínima sigue en verde.
5. **Resultado observable**: `npm --prefix src/web audit --audit-level=high` debe terminar
   con código 0; una versión que satisface el mínimo pero reintrodujera un aviso alto seguiría
   fallando por esta comprobación.

Lo que el comando **no** comprueba, a propósito:

- `package.json` ni el alcance exacto del diff: lo revisan el verificador y el humano.
- Versiones exactas ni `resolved`/`integrity`: `npm ci` y `npm audit` validan la integridad
  real, y una actualización legítima posterior no debe romper la regresión.
- `ci/validate.sh`: lo corre la CI en el paso STACK.

## RED confirmado

### Lo que aplica a este elemento

CH-002 no tiene pruebas de Playwright (no hay comportamiento de usuario que probar). Por
eso `ci/red-check.mjs` informa **0 pruebas**; el pipeline acepta explícitamente este caso
cuando la rama añade un comando de verificación (`VERIFY_RED` no vacío):

```
@CH-002 has no Playwright tests: its criteria are checked by verification command (previous step).
```

Salida real de la suite de Playwright del elemento (sin pruebas que ejecutar):

```
$ PLAYWRIGHT_JSON_OUTPUT_NAME="$TEMP/red-ch002.json" npm --prefix tests/acceptance test -- --grep "@CH-002(?![\w-])" --reporter=list,json
...
Error: No tests found
EXIT=1
```

Salida real de `ci/red-check.mjs` (no hay pruebas que poner en rojo; el RED del elemento es
el del comando de verificación, abajo):

```
$ node ci/red-check.mjs "$TEMP/red-ch002.json" CH-002 0 specs/CH-002/CH-002.md
Item: @CH-002 | tests found: 0 | run: 0
  ! global error: Error: No tests found
Traceability OK: 0 tests, all with a criterion from specs/CH-002/CH-002.md.
::error::No test of @CH-002 got to run. A build, configuration or startup error does not show RED. Check the global errors.
EXIT=1
```

### RED del comando de verificación contra el lockfile actual

El comando mantiene `# aes: no-red` (D-02): el arreglo del lockfile viaja en este mismo PR y
en el PR final el lockfile ya está corregido, de modo que `run-verify.sh red` no podría
exigirle que fallara. Aun así, ejecutado directamente contra el código actual falla por el
motivo esperado, las dos versiones sin actualizar:

```
$ bash specs/CH-002/CH-002.verify
AC-01 NO se cumple: «node_modules/cross-spawn» está en 7.0.6 y debe ser >= 7.1.1.
AC-01 NO se cumple: «node_modules/minimatch» está en 11.0.9 y debe ser >= 11.0.10.
AC-01 NO se cumple: el lockfile de la web no resuelve las versiones mínimas (arriba).
EXIT=1
```

Que el comando sea RED hoy es correcto: solo comprueba invariantes que el arreglo debe
satisfacer. El marcador `no-red` no exime de demostrar el rojo; lo que evita es que la CI lo
exija en el PR final, donde el propio arreglo hace que pase.

La causa raíz, la auditoría actual (código 1):

```
$ npm --prefix src/web audit --audit-level=high
# npm audit report

cross-spawn  7.0.0 - 7.1.0
Severity: critical
cross-spawn: Command injection on Windows when spawning batch files - https://github.com/advisories/GHSA-ghv9-86vm-4v8m
cross-spawn: Argument injection on Windows via backslashes before a double quote - https://github.com/advisories/GHSA-m6qr-m48x-3xhh
cross-spawn: Command injection on Windows when the command is not a plain program name or path - https://github.com/advisories/GHSA-w3gc-668g-rf8f
fix available via `npm audit fix`
node_modules/cross-spawn

minimatch  11.0.6 - 11.0.9
minimatch: Proto Key Bypasses Cache-Key Weighting in minimatch's Shared Matcher Cache - https://github.com/advisories/GHSA-3924-r96c-gp9w
fix available via `npm audit fix`
node_modules/minimatch

2 vulnerabilities (1 low, 1 critical)
EXIT=1
```

### GREEN comprobado sobre una copia temporal, sin tocar el repo

Se creó un repositorio git temporal fuera del árbol de trabajo con `package.json` y
`package-lock.json` originales, se aplicó el arreglo de TASK-001
(`npm update cross-spawn minimatch --package-lock-only --ignore-scripts`) y se ejecutó el
comando desde allí. El repo real no se modificó:

```
$ (en la copia temporal) bash specs/CH-002/CH-002.verify
Lockfile OK: cross-spawn >= 7.1.1 (1 entrada), minimatch >= 11.0.10 (1 entrada).
Ejecutando npm --prefix src/web audit --audit-level=high…
found 0 vulnerabilities
AC-01 OK: el lockfile resuelve cross-spawn >= 7.1.1 y minimatch >= 11.0.10 donde aparecen y npm audit está en 0.
EXIT=0
```

### Limitación del contenedor de trabajo para `run-verify.sh`

`ci/run-verify.sh` lee el comando desde una referencia de git (`git show HEAD:<ruta>`). El
archivo está sin commitear porque mi rol no commitea; por eso:

```
$ CI=1 bash ci/run-verify.sh red HEAD specs/CH-002/CH-002.verify
FAIL [verify] specs/CH-002/CH-002.verify does not exist in HEAD.
EXIT=1
```

Es un artefacto del estado sin commitear, no del comando. En cuanto el orquestador commitea
`qa/CH-002`, `ci/aes-ctx.sh` lo incluye en `verify_red` (es un `.verify` nuevo bajo
`specs/CH-002/`) y `run-verify.sh red` mostrará el `INFO … declares no RED` con la razón
citada arriba, sin ejecutarlo.

## Supuestos que necesitan una decisión

Ninguno es **visible** (el elemento no cambia lo que el usuario ve o hace). Todos son
**internos** (solo afectan a cómo se comprueba):

1. **Versiones mínimas, no exactas** — *interno*. El comando exige `>= 7.1.1` y
   `>= 11.0.10`, no 7.1.2/11.0.10 exactas (D-03). Así una actualización legítima posterior
   no rompe la regresión (AES 03 §8). Opción propuesta: dejarlo así.
2. **La ausencia del paquete no falla** — *interno*. Si un elemento futuro deja de traer
   `cross-spawn` o `minimatch`, el comando sigue en verde; no congela la lista de
   dependencias. Opción propuesta: dejarlo así.
3. **Cobertura de todas las entradas del lockfile** — *interno*. Recorre el mapa `packages`
   (v2/v3) y el árbol `dependencies` (v1), de modo que una copia anidada sin corregir también
   falla. Opción propuesta: dejarlo así.
4. **Solo se comprueba la versión, no `resolved`/`integrity`** — *interno*. `npm ci` y
   `npm audit` validan la integridad real y el diff del lockfile lo revisa el humano; fijar
   hashes aquí los volvería a romper en la siguiente actualización. Opción propuesta:
   dejarlo así.
5. **Se mantiene `# aes: no-red`** — *interno*. El arreglo del lockfile va en este mismo PR
   (D-02): en el PR final el comando pasa, así que la CI no puede exigirle RED en modo
   `verify_red`. El rojo se demuestra ejecutándolo directamente contra el lockfile actual
   (arriba). Opción propuesta: dejarlo así, como decidió D-02.

## Notas

- No hay `specs/CH-002/plan.md`; se documenta aquí porque el elemento es un *chore* sin
  interfaz.
- El arreglo del lockfile lo aplica el mecánico en `task/CH-002/TASK-001` y se trae a
  `qa/CH-002` con un merge commit (D-02). Este plan y el comando de verificación se escriben
  antes, en `qa/CH-002`.
- El comando ya no depende de la rama base ni duplica `ci/validate.sh`, por lo que no
  obstaculiza cambios legítimos de elementos posteriores (AES 03 §8).
