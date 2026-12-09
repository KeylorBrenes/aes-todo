# Pruebas de aceptación

Pruebas de punta a punta con Playwright. Cada prueba se deriva de un criterio aprobado de
`specs/<ID>/<ID>.md` y habla con la app solo a través de su contrato de interfaz
(`specs/<ID>/plan.md`).

## Requisitos

Desde esta carpeta (`tests/acceptance`):

- Node.js y las dependencias: `npm ci`
- El navegador de Playwright: `npx playwright install chromium`
- Rust (`cargo`) y, si existe, la web compilada (`src/web`). El fixture compila el servidor una
  sola vez por corrida (`cargo build --locked --manifest-path src/server/Cargo.toml`) y arranca
  el binario `src/server/target/debug/aes-todo(.exe)` en cada prueba.

## Ejecutar

```bash
npm test -- --grep "@EN-001(?![\w-])"
```

El fixture (`fixtures/app.ts`) arranca **un servidor por prueba**, en el puerto de su worker
(ver abajo), con `DATABASE_URL` apuntando a un archivo inexistente en una carpeta temporal,
`APP_ADDR` y `WEB_DIST` como define el contrato de EN-001. El servidor y, si existe la web
(`src/web/package.json`), la web se compilan **una sola vez por corrida**, en el `globalSetup`
(`fixtures/global-setup.ts`), antes de que empiecen los workers; cada prueba arranca el
binario ya compilado `src/server/target/debug/aes-todo(.exe)`, nunca `cargo run`. Al terminar
cada prueba, detiene su servidor y borra su carpeta temporal.

Así cada prueba parte de una base vacía (sin cuenta), que es lo que exigen las pruebas de
US-001. Las pruebas son independientes en sus datos: ninguna depende de lo que cree otra ni
compara totales globales, y ninguna espera tiempo real (`waitForTimeout`).

## Paralelo y puertos

La suite corre con 4 workers (`--workers` lo cambia) y `fullyParallel`. `support/ports.ts`
calcula el puerto de cada worker, y solo ahí: el worker 0 usa `AES_PORT_5080` (5080 por
defecto, el que el candado da a cada corrida) y el worker `i` (`TEST_PARALLEL_INDEX`) usa
el puerto por defecto + 100 × (`AES_SERVER_SLOT` − 1) + i, un rango fijo por turno. Dos corridas desde dos
worktrees no chocan.

## Etiquetas

- `@<ID>`: la del elemento (p. ej. `@EN-001`), la que usa la CI para ejecutar el elemento.
- `@<ID>-AC-NN`: la del criterio que demuestra la prueba.
- El título empieza por el ID del criterio (`AC-01 …`), como exige `ci/red-check.mjs`.
