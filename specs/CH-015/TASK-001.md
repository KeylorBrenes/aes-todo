# TASK-001 — Las pruebas del servidor no esperan el reloj y la web de desarrollo usa el puerto de su corrida

- **Chore:** CH-015
- **Track:** T1
- **Estado:** Ready
- **Agente:** programmer
- **Nivel de modelo:** claude:sonnet
- **Datos que ve el rol:** solo código
- **Depends on:** none
- **Riesgo:** Bajo
- **Ciclos FAIL acumulados:** 0 / 3

## Objetivo y resultado
Ninguna prueba del servidor duerme, y el proxy de `npm run dev` apunta al servidor de la misma corrida. `specs/CH-015/CH-015.verify` queda en verde.

## Fuera de alcance
Código de producción, `package.json`, `Cargo.toml`, `tsconfig.json`, `tests/acceptance/`, `src/server/tests/common/` y las demás pruebas.

## Criterios que pone en verde
La parte que falta de AC-02 y AC-04. Es la única tarea: no lleva `.criteria`.

## Nota de diseño

### Piezas
**`src/server/tests/login.rs`**, prueba `after_the_lock_expires_the_correct_password_signs_in`: en vez de bloquear 1 s y dormir 1,3 s, arranca con `LOCKOUT_SECONDS`, comprueba el 429 igual que hoy, y vence el bloqueo en la base con `app.pool`:
`UPDATE login_attempts SET locked_until = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 seconds') WHERE id = 1`.
Después sigue igual: la contraseña correcta da 200. El nombre y las aserciones no cambian. Desaparece `use std::time::Duration` si queda sin uso.

**`src/web/vite.config.ts`**: `defineConfig` pasa a recibir una función `({ mode }) => ({ … })`, y el destino del proxy de `/api` sale de `loadEnv(mode, '.', 'AES_PORT_').AES_PORT_5080`, con 5080 por defecto. `loadEnv` se importa de `vite` y `defineConfig` sigue viniendo de `vitest/config`. El número 5080 y `AES_PORT_5080` quedan en la misma línea (lo comprueba `CH-015.verify`). Lo demás no cambia; el puerto 5173 ya lo cambia `--port`.

### Patrón
Ninguno.

### Lo que no se hace
- No se usa `process.env` en `vite.config.ts`: exigiría `@types/node`, una dependencia nueva.
- No se inyecta un reloj en el servidor: la hora del bloqueo es la de SQLite, y la base de la prueba ya permite moverla.
- No se crea un helper: se usa una sola vez (el de `login_attempts.rs` es privado de sus pruebas unitarias).

## Superficie
`specs/CH-015/TASK-001.scope`

## Pruebas que la tarea obliga a cambiar
Solo `after_the_lock_expires_the_correct_password_signs_in`.

## Comportamiento que probará el verificador
- `npm --prefix src/web run dev` con `AES_PORT_5080=<otro puerto>` envía `/api` a ese puerto; sin la variable, a 5080.
- La prueba de `login.rs` falla si el servidor ignora que el bloqueo venció (por ejemplo, si se quita el `UPDATE`).

## Comandos de validación
```
cargo test --locked --manifest-path src/server/Cargo.toml --test login
bash ci/validate.sh
bash specs/CH-015/CH-015.verify
```

## Presupuesto
- **Production budget:** 20
- **Test budget:** 15

## Plan de commits
1. `test(CH-015): el fin del bloqueo se prueba sin esperar` — `src/server/tests/login.rs`
2. `chore(CH-015): el proxy de desarrollo usa el puerto de la corrida` — `src/web/vite.config.ts`

## Condición de término
`CH-015.verify`, `ci/validate.sh` y el guardián en verde.
