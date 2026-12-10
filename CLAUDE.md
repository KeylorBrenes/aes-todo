# [Proyecto] — instrucciones del proyecto

Proyecto gestionado con **AES 2.12.0** (https://github.com/KeylorBrenes/AES---Agent-Method).

## Al empezar cada sesión
- **Si no existe `docs/backlog.md`, el proyecto todavía no tiene planeamiento:** antes de cualquier otra cosa, usa la skill `aes-inception` y pregúntale al humano por la idea (por bloques de preguntas concretas). No escribas código ni crees historias sin eso.
- Si existe, sigue con lo que pida el humano; para avanzar un elemento del backlog, la skill `aes-cycle`.
- Idioma del proyecto: `AES_LANG` en `.claude/aes.env` (`es`). Todo lo que escriben tú y los roles (historias, planes, informes, backlog, mensajes al humano) va en ese idioma.

## Ramas
- `main`: lo liberado. `dev`: lo integrado y la base de todo el trabajo. A `main` solo llegan releases (`dev → main`) y hotfixes de defectos (`BUG-NNN`), y después de cada uno se hace un back-merge `main → dev` (merge commit).
- El checkout principal se queda en `dev`; cada rol trabaja en su propio worktree (`.claude/scripts/aes-wt.sh`). El orquestador nunca hace `cd` a un worktree: usa `aes-wt.sh run <rama> -- <comando>` o `git -C` (un hook lo bloquea).

## Roles
- La **sesión principal** es el orquestador AES, en el modelo más capaz disponible (es el diseñador senior): para avanzar un elemento del backlog, usa la skill `aes-cycle`. Un elemento por sesión.
- Los roles `qa`, `programmer`, `mechanic` y `verifier` siguen su propio contrato en `.claude/agents/`. Corren como subagentes de Claude Code o en OpenCode, según `AES_BIND_*` en `.claude/aes.env` (los de OpenCode se delegan con `.claude/scripts/aes-oc.sh`).
- Skills del núcleo de AES en `.claude/skills/`: `aes-inception` (orquestador, al empezar el proyecto o ante una idea que no cabe en el backlog), `aes-cycle` (orquestador), `aes-design-note`, `aes-stack` y `aes-harness` (orquestador), `aes-debugging` y `aes-security-review` (programador). Las de terceros están en `docs/aes/skills.lock`; si está impeccable, la interfaz sigue `DESIGN.md`, y cambiar la dirección visual es una decisión del humano. Ninguna skill de flujo de terceros (planes, ejecución, cierre de ramas) se instala junto a ellas.
- Hooks en `.claude/hooks/` restringen qué escribe cada rol. Si uno te bloquea, no lo rodees ni se lo pidas a otro agente: reporta BLOCKED para el humano.

## Estructura
- `src/server/`: servidor Rust (Axum + SQLx, SQLite), con sus pruebas en `src/server/tests/` y migraciones en `src/server/migrations/`. `src/web/`: web React + TypeScript + Vite, con pruebas Vitest junto al código (programador).
- `tests/acceptance/`: pruebas de aceptación (**solo QA**).
- `specs/<ID>/<ID>.md`: la historia, en lenguaje de cliente; se conserva. `specs/<ID>/plan.md`, `TASK-*`, `acceptance-test-plan.md`: el plan técnico, que se elimina en el cierre. `*.verify`: comandos de verificación, se conservan (**orquestador, QA y humano**).
- `docs/backlog.md`: única fuente del backlog; el tablero `.aes/board.html` se genera desde ahí, solo, tras cada `git pull` (hook local; a mano: `node .claude/scripts/aes-board.mjs`).
- `docs/`: brief, arquitectura, ADRs, catálogo de diseño, perfil, backlog (con severidad de defectos), mapa de funcionalidades (`docs/feature-map.md`), hallazgos, `docs/aes/` (DoR/DoD).

## Comandos
- Validaciones: `bash ci/validate.sh` (el adaptador del stack, `ci/stack.sh`: comentarios de 100 columnas como máximo, nombre de las migraciones (`AAAAMMDDHHMMSS_descripcion.sql`, en UTC) y `domain` sin Axum ni SQLx; servidor `cargo fmt --check`, `cargo clippy -D warnings`, `cargo test`; web lint con Prettier, typecheck, test, build). El formato de la web se corrige con `npm --prefix src/web run format`. Su contrato: `bash ci/stack-check.sh --tools`. Un ecosistema o lenguaje nuevo cambia primero el adaptador, en un PR `spec/` (skill `aes-stack`)
- Aceptación de un elemento (el candado da a cada corrida sus propios puertos, `AES_PORT_<default>`: varias pueden correr a la vez): `bash .claude/scripts/aes-lock.sh servers -- npm --prefix tests/acceptance test -- --grep "@US-001(?![\w-])"`
- CI de un PR: `bash .claude/scripts/aes-ci.sh <n>` (espera y dice verde o rojo; deja fuera `aes/verifier`, el resultado propio del verificador. No `gh pr checks --watch`, que lo espera para siempre). `--merged` sigue esperando hasta que se integra (en segundo plano tras pedir una aprobación). Salida 4: el PR tiene conflictos y GitHub no corre CI en él: `bash .claude/scripts/aes-sync.sh <rama>` (conserva las filas de ambos lados en las listas a las que cada elemento agrega; el resto va a su dueño)
- La lista de revisión del arnés (velocidad del CI, comprobaciones locales, pruebas inestables, colisiones): `bash .claude/scripts/aes-harness.sh` (también corre en cada actualización, release y cierre que excede el presupuesto; la skill `aes-harness` para el resto)
- Las tareas de un elemento juntas antes del último PR: `bash .claude/scripts/aes-integrate.sh <ID>` · cada commit compila por sí solo: `bash ci/aes-each-commit.sh [--now]`
- Grafo de tareas: `node .claude/scripts/aes-graph.mjs <ID>` · lista de revisión: `bash .claude/scripts/aes-ocr.sh rules|plan …`
- Guardián: `BASE_REF=origin/dev TASK_SCOPE_FILE=specs/<ID>/<TASK>.scope bash ci/aes-guard.sh` (grupo de integración: varios `.scope` separados por espacios)
- Análisis de seguridad (el Semgrep fijo del proyecto): `bash .claude/scripts/aes-semgrep.sh scan`
- Auditoría de dependencias: `bash ci/audit.sh` (una por ecosistema declarado en `ci/stack.sh`: npm y cargo; bloquea un PR solo si cambia dependencias; se corrige con un PR `chore/` T0, AES 04 §10)
- Compuerta de estabilización: `BASE=origin/dev bash ci/defect-gate.sh start <ID>`
- Pruebas manuales y la demo: `bash .claude/scripts/aes-servers.sh start [--web]` · `bash .claude/scripts/aes-probe.sh [--as <usuario>] <MÉTODO> <ruta> [--json …]` · `bash .claude/scripts/aes-probe.sh ui goto … fill … click … expect … shot …` · `bash .claude/scripts/aes-servers.sh stop` (del verificador y del orquestador; un comando corto por comprobación)
- Cuánto registra el ciclo (`AES_RECORD`: full o lean): `bash .claude/scripts/aes-record.sh` (el humano lo cambia con `… lean|full`: un T0 de una vez, sin agente)
- Fallos observados y sus controles: `bash .claude/scripts/aes-note.sh stats` · historial para la autonomía ganada: `node .claude/scripts/aes-trust.mjs`
- Actualizar AES: `bash .claude/scripts/aes-update.sh` (primero `--check` para ver qué haría; abre un PR T0, no toca este checkout)

## Rutas protegidas
`tests/acceptance/`, `specs/`, `ci/`, `.github/`, `.claude/`, `.opencode/`, `.opencodereview/`, `docs/ci/`, `opencode.json`, `CLAUDE.md`.

## Convenciones que el linter no detecta
- [Una línea por convención real del proyecto: formato de fechas y montos en la API, errores, patrones prohibidos.]
- Un valor guardado se compara con la misma normalización con la que se guardó (mayúsculas, acentos, reglas ASCII o Unicode).
- Commits: `struct:` (sin cambio de comportamiento) o `feat:` / `fix:` / `test:` / `docs:` / `chore:`. Nunca se mezclan.
- Historias atómicas y verticales, con título «Como… quiero… para…»; nada de código provisional ni «refactorizar después».
- Pruebas de aceptación: etiqueta del elemento y del criterio (`{ tag: ['@US-001', '@US-001-AC-03'] }`) y el ID del criterio al inicio del título.

## Fallos observados
[Una entrada por cada error real que valga la pena registrar (AES 09). Empieza vacío.]
