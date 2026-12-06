# TASK-001 — El lockfile de la web resuelve `cross-spawn` 7.1.2 y `minimatch` 11.0.10

- **Story/Enabler/Bug/Batch:** CH-002
- **Track:** T1
- **Status:** Ready
- **Assigned agent:** mechanic
- **Model level:** standard
- **Data the role sees:** code only
- **Depends on:** none
- **Risk:** Low
- **Accumulated FAIL cycles:** 0
- **Production budget:** 0
- **Test budget:** 0

## Goal and expected result
En `src/web`, `npm audit --audit-level=high` termina con código 0 y `bash ci/validate.sh` sigue en verde.

## Scope
Actualizar solo dos paquetes del lockfile, sin tocar `package.json`, desde `src/web`:

```
npm update cross-spawn minimatch --package-lock-only --ignore-scripts
```

El diff esperado son 6 líneas añadidas y 6 quitadas en `src/web/package-lock.json`: `version`, `resolved` e `integrity` de `node_modules/cross-spawn` (7.0.6 → 7.1.2) y de `node_modules/minimatch` (11.0.9 → 11.0.10). Después, `npm ci` en `src/web` para que `node_modules` coincida con el lockfile antes de validar.

## Out of scope
- `src/web/package.json` y cualquier otro paquete del lockfile.
- `npm audit fix` (puede tocar más de lo pedido) y cualquier cambio en la CI.

## Criteria it turns green
AC-01 (es la última tarea: no lleva `.criteria`, corre todo el elemento).

## Change surface
`specs/CH-002/TASK-001.scope`:

```
src/web/package-lock.json
```

## Constraints and permissions
Dependencias autorizadas por el humano (D-02 y D-03 de CH-002): solo esas dos versiones. Si el diff sale distinto del esperado, BLOCKED.

## Exact validation commands
```
npm --prefix src/web audit --audit-level=high
bash ci/validate.sh
git diff --stat origin/dev -- src/web
```

## Commit plan
Un commit: `chore(CH-002): actualizar cross-spawn y minimatch en el lockfile de la web`.
