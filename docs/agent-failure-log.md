# Agent Failure Log — aes-todo

Registro de fallos observados en agentes y de los controles añadidos para evitarlos (AES 09). Se registran hechos observables, no juicios sobre el modelo.

## Patrones activos
| Patrón | Entradas | Control aplicado | Capa | Estado |
|---|---|---|---|---|
| **BLOCKED por una preparación de la tarea que no anticipa lo que el rol necesita.** El rol hace bien su trabajo, pero topa con algo que el orquestador no previó al preparar la tarea: un archivo que debe cambiar y no está en la superficie, una herramienta que falta en el entorno, o una lectura fuera del worktree. Cada caso cuesta una ida y vuelta con el humano (enmienda, instalación o permiso) y una segunda delegación. Señal para mejorar la metodología: el control debe estar en la preparación (nota de diseño, `aes-doctor`, plantillas), no en el rol | FL-005 (lectura fuera del worktree), FL-006 (superficie, dos veces: TASK-001 y TASK-002 de US-001), hallazgo del 2026-11-21 19:19 de EN-001 TASK-001 (enlazador MSVC) | Entorno: `aes-doctor` con `AES_DOCTOR_CHECKS` (aplicado tras EN-001). Lectura: `aes-oc.sh` copia `.aes/` al worktree (AES 2.0). Superficie: el de FL-006 | Skill `aes-design-note` y plantilla de tarea | Entorno y lectura: Aprobado. Superficie: Propuesto |
| **Tareas demasiado grandes para que el humano las revise.** El presupuesto de diff del perfil es orientativo y nada lo hace cumplir: el orquestador lo supera con una justificación, la estimación se queda corta y el PR llega con miles de líneas en pocos commits grandes. La revisión humana, que es una compuerta de AES, se vuelve impracticable aunque la CI y el verificador estén en verde | FL-007 | Propuesto por el humano: tareas más atómicas y **un commit por criterio o por prueba**, que se pueda revisar por separado. Ver FL-007 | Plantilla de tarea, skill `aes-design-note`, contrato del programador y, quizá, la CI | Propuesto |

---

## FL-001 — 2026-11-21
- **Agente / harness / modelo:** qa / opencode v2.2.7
- **Tarea / historia:** EN-001
- **Síntoma:** aes-oc.sh pasa --dir a 'opencode run', flag que esta versión ya no reconoce; OpenCode imprime la ayuda, jq falla y el script sale con 5 (no 4) sin ejecutar el rol
- **Detectado por:** Orquestador (log vacío, worktree sin cambios)
- **Causa probable:** —
- **Control propuesto:** Quitar --dir (el script ya hace cd al worktree) y validar la versión de opencode en el arranque; tratar la salida no-JSON como código 4
- **Aprobado por / fecha:** —
- **Verificado en:** —

## FL-002 — 2026-11-21
- **Agente / harness / modelo:** programmer / opencode/deepseek-v4.1-flash-free
- **Tarea / historia:** EN-001
- **Síntoma:** El proveedor cortó la sesión a los 7 min con 429 FreeUsageLimitError (reintento en ~12 min); 3 commits hechos, sin reporte final ni compuerta; aes-oc.sh salió con 2 (fallo de jq al escribir) en vez de 4
- **Detectado por:** Orquestador (eventos jsonl)
- **Causa probable:** —
- **Control propuesto:** aes-oc.sh: tratar cualquier evento type=error como código 4 antes de procesar con jq; prever límite del plan gratuito
- **Aprobado por / fecha:** —
- **Verificado en:** —

## FL-003 — 2026-11-22
- **Agente / harness / modelo:** programmer / opencode/deepseek-v4.1-flash-free
- **Tarea / historia:** EN-001 / TASK-001 (R2, ciclo 1)
- **Síntoma:** Segundo corte por 429 FreeUsageLimitError durante R2 (ciclo 1); dejó el commit 86eafaa (sqlx 0.9, libsqlite3-sys 0.40, sin rsa) sin reporte ni compuerta; reintento en ~17 h
- **Detectado por:** aes-oc.sh (código 4)
- **Causa probable:** —
- **Control propuesto:** No depender del plan gratuito para tareas con compilación larga; binding alternativo acordado con el humano
- **Aprobado por / fecha:** —
- **Verificado en:** —

## FL-004 — 2026-11-24
- **Agente / harness / modelo:** orquestador / aes-oc.sh (Windows)
- **Tarea / historia:** EN-001
- **Síntoma:** aes-oc.sh salió con 2 tras un rol terminado: 'jq -r ... | head -n1' falla con 'writing output failed: Invalid argument' al cerrar head el pipe (pipefail + set -e); no se ejecutó la compuerta ni se registró el costo
- **Detectado por:** Orquestador (log, jsonl con step_finish stop)
- **Causa probable:** —
- **Control propuesto:** Usar 'jq ... | sed -n 1p' o 'jq -r first(...)' sin head; el orquestador ejecutó la compuerta a mano (OK) y extrajo el reporte del jsonl
- **Aprobado por / fecha:** —
- **Verificado en:** —

## FL-005 — 2026-11-24
- **Agente / harness / modelo:** mechanic / deepseek/deepseek-flash (OpenCode)
- **Tarea / historia:** EN-001 (cierre)
- **Síntoma:** BLOCKED en el cierre: opencode.json niega external_directory, así que no pudo leer .aes/*-pending.md del checkout principal (ruta absoluta de la plantilla M1); además la compuerta de fin de rol falló por servidores de la demo vivos en 5080/5173
- **Detectado por:** Mecánico (reporte BLOCKED)
- **Causa probable:** —
- **Control propuesto:** Con OpenCode, copiar .aes/*-pending.md al worktree (ignorado por git) antes de M1; pedir al humano detener los servidores de la demo antes del cierre
- **Aprobado por / fecha:** —
- **Verificado en:** —

## FL-006 — 2026-11-25
- **Agente / harness / modelo:** programmer / Claude Code (subagente) / claude-sonnet (nivel alto)
- **Tarea / historia:** US-001 TASK-001
- **Síntoma:** BLOCKED con todo lo demás en verde: `src/server/tests/health.rs:97` (prueba de EN-001) afirma exactamente 1 migración aplicada, la `0002_account.sql` que pide la tarea la deja en 2 y `cargo test` falla. El archivo figuraba en «Pruebas de regresión afectadas» de la tarea, pero no en su `.scope`, así que el programador no lo podía tocar
- **Detectado por:** Programador (reporte BLOCKED), antes de publicar
- **Causa probable:** Hueco de la nota de diseño del orquestador, no del rol. La nota listó las pruebas de regresión afectadas, pero no revisó cuáles **tienen que cambiar** por la tarea. Una prueba que afirma un conteo o una lista global (migraciones, rutas, textos del catálogo, tablas) se rompe con cualquier elemento nuevo de ese tipo
- **Control propuesto:** En la skill `aes-design-note` (revisión antes de publicar) y en la plantilla de tarea: cada archivo de «Pruebas de regresión afectadas» va en el `.scope` con la línea exacta que puede cambiar, o se justifica por qué no cambia. Antes de cerrar la nota, el orquestador busca en las pruebas existentes aserciones sobre conteos o listas globales de lo que la tarea agrega (`grep` de `migrat`, rutas, claves del catálogo). En el propio proyecto, estas aserciones comparan con el total real (`sqlx::migrate!(…).iter().count()`), no con un número fijo
- **Aprobado por / fecha:** — (lo pidió registrar GG_WellCoded, 2026-11-25, para tenerlo en cuenta en futuras mejoras de la metodología)
- **Verificado en:** —
- **Repetición (2026-11-26, US-001 TASK-002, programmer / opencode deepseek-flash):** el mismo BLOCKED en la tarea siguiente. `src/web/src/App.test.tsx:357` envía el formulario vacío para simular un 409. Con la validación del cliente de TASK-002, ese envío ya no llama a la API. El archivo estaba en «Pruebas de regresión afectadas» y no en `TASK-002.scope`. TASK-002 se escribió antes de registrar FL-006, así que el control no llegó a aplicarse. Esta vez no fue una aserción sobre un conteo global: fue una prueba cuyo **camino** depende de un comportamiento que la tarea cambia. El control propuesto se amplía: revisar cada prueba que ejercita el componente que la tarea modifica, no solo los conteos.

## FL-007 — 2026-11-25
- **Agente / harness / modelo:** orquestador / Claude Code / claude-opus-5-5 (preparación de la tarea); programmer / claude-sonnet (ejecución)
- **Tarea / historia:** US-001 TASK-001 (PR #22)
- **Síntoma:** El PR llegó con 2075 líneas en 4 commits: producción ~720 (perfil 300; la nota estimó 420), pruebas ~1185 (perfil 400) y `Cargo.lock` 171. No hay código fuera de la nota de diseño y la CI está en verde, pero el responsable del producto lo encontró muy difícil de revisar. Cada commit mezcla varias piezas y varios criterios (por ejemplo, `6b46c6f` trae los dos handlers, la cookie, los errores y 21 pruebas)
- **Detectado por:** Humano (revisión del PR)
- **Causa probable:** (1) El presupuesto de diff es orientativo y ningún control lo hace cumplir. El orquestador lo superó con una justificación y su estimación no contó los dos extremos de una función nueva (servidor y web) ni la lista obligatoria de casos de prueba de la nota. (2) La CI exige que cada tarea, salvo la última, ponga en verde criterios de aceptación. Como una tarea solo de servidor no puede poner en verde un criterio con interfaz, el servidor y la web quedaron en una sola tarea. (3) Ni la plantilla ni el contrato del programador piden commits pequeños y revisables.
- **Control propuesto** (propuesta del humano):
  - **Tareas más atómicas.** Que el presupuesto del perfil sea un límite de verdad: la nota estima por pieza, y si pasa el límite, se parte. Para que una tarea de una sola capa sea posible, AES debería admitir tareas que pongan en verde **pruebas técnicas declaradas en la nota** en lugar de un criterio de aceptación (hoy `aes-ctx.sh` exige criterios en un `.criteria` o corre el elemento completo).
  - **Un commit por criterio o por prueba,** que se pueda revisar por separado: el contrato del programador y la plantilla de tarea lo piden, y la nota de diseño lista el orden de los commits (por ejemplo: migración, reglas del dominio y sus pruebas, cada handler con sus pruebas, cada vista con las suyas).
  - Opcionalmente, una alerta del guardián cuando la producción pase el presupuesto, o un commit pase de N líneas.
- **Aprobado por / fecha:** — (lo pidió registrar GG_WellCoded, 2026-11-25, para la revisión futura de la metodología)
- **Verificado en:** —
- **Evidencia adicional (2026-11-26):** el PR #22 se integró con merge commit, no con squash, así que los commits de TASK-001 que mezclan cambios estructurales y de comportamiento (renombre de `.retry` a `.action-button`, `ApiError::new`) quedaron tal cual en `dev` (hallazgo F-1 del verificador). En cambio, en TASK-002 el programador separó `test:` y `feat:` en cuatro commits, y el verificador no encontró mezcla.

## FL-008 — 2026-11-29
- **Agente / harness / modelo:** US-002 qa / orchestrator
- **Tarea / historia:** US-002
- **Síntoma:** D-05 hizo que QA cambiara en el PR #30 dos pruebas de AC-05 de US-001 para que esperen «Iniciar sesión». Al integrarlo, la regresión de dev quedó en rojo (run 46312884748: 2 fallos, 23 pasan) hasta que TASK-002 implemente la pantalla
- **Detectado por:** Una prueba de regresión cambiada en un PR qa/ deja dev en rojo; debería cambiarla la tarea que cambia el comportamiento, o marcarse como pendiente de esa tarea
- **Causa probable:** —
- **Control propuesto:** —
- **Aprobado por / fecha:** —
- **Verificado en:** —

## FL-009 — 2026-11-29
- **Agente / harness / modelo:** US-002/TASK-001 / orchestrator
- **Tarea / historia:** US-002
- **Síntoma:** Bloqueo circular por D-05: la CI del PR #32 (run 46320537983) falla solo en la regresión AC-05 de US-001, que espera la pantalla de TASK-002; TASK-002 depende de TASK-001 (contrato) y su PR se abre tras integrar TASK-001
- **Detectado por:** Las pruebas de regresión cambiadas en qa/ deben ir con la última tarea, no antes
- **Causa probable:** —
- **Control propuesto:** —
- **Aprobado por / fecha:** —
- **Verificado en:** —

## FL-010 — 2026-11-29
- **Agente / harness / modelo:** US-002 inicio / harness
- **Tarea / historia:** US-002
- **Síntoma:** El perfil no tenía la sección «Feedback speed» (05 §13) y el ciclo arrancó igual: el doctor solo lo menciona, y el humano creía que ya estaba. Hubo que parar US-002 para hacer CH-001
- **Detectado por:** Control: aes-doctor.sh o defect-gate start fallan (no avisan) si falta una sección obligatoria del perfil; el paso 0.7 de aes-cycle pasa de propuesta a compuerta
- **Causa probable:** —
- **Control propuesto:** —
- **Aprobado por / fecha:** —
- **Verificado en:** —

## FL-011 — 2026-11-29
- **Agente / harness / modelo:** US-002/TASK-001 / programmer
- **Tarea / historia:** US-002
- **Síntoma:** El programador entregó sin correr la skill aes-security-review que la nota exige (revisión «por inspección»); hubo que delegar de nuevo solo ese paso
- **Detectado por:** Control: el informe del programador lleva una sección obligatoria «Revisión de seguridad» con la salida de la herramienta cuando la nota la pide, y el guardián o la puerta de fin de rol de aes-oc.sh la exige; recordarlo en el contrato programmer.md
- **Causa probable:** —
- **Control propuesto:** —
- **Aprobado por / fecha:** —
- **Verificado en:** —

## FL-012 — 2026-11-29
- **Agente / harness / modelo:** US-002 / harness OpenCode
- **Tarea / historia:** US-002
- **Síntoma:** Al programador en OpenCode le niegan semgrep (permission.rejected), igual que en US-001 (P3); el de Claude lo instaló con pip por su cuenta en un venv. La SAST local depende de quién corre la tarea
- **Detectado por:** Control: semgrep fijado como herramienta del proyecto (en .aes/tools/ como Open Code Review) y permitido en opencode.json para el programador; aes-doctor lo comprueba
- **Causa probable:** —
- **Control propuesto:** —
- **Aprobado por / fecha:** —
- **Verificado en:** —

## FL-013 — 2026-11-29
- **Agente / harness / modelo:** US-002/TASK-002 / harness
- **Tarea / historia:** US-002
- **Síntoma:** Un worktree nuevo no trae node_modules: la aceptación en la rama combinada falló con «playwright is not recognized» hasta correr npm ci a mano en tests/acceptance y src/web
- **Detectado por:** Control: aes-wt.sh open/delegate instala las dependencias (npm ci) o enlaza las del checkout principal; o el fixture lo comprueba y da un mensaje claro
- **Causa probable:** —
- **Control propuesto:** —
- **Aprobado por / fecha:** —
- **Verificado en:** —

## FL-014 — 2026-11-29
- **Agente / harness / modelo:** US-002/TASK-001 / CI
- **Tarea / historia:** US-002
- **Síntoma:** La segunda revisión (Open Code Review) no dejó comentario en el PR #32 aunque el paso salió en verde; no se sabe si corrió o se saltó por falta de token
- **Detectado por:** Control: el paso de la CI imprime de forma explícita «second review skipped: <motivo>» y deja un comentario de que no corrió
- **Causa probable:** —
- **Control propuesto:** —
- **Aprobado por / fecha:** —
- **Verificado en:** —

## FL-015 — 2026-11-29
- **Agente / harness / modelo:** US-002/TASK-001 / orchestrator (nota de diseño)
- **Tarea / historia:** US-002
- **Síntoma:** La nota pedía comparar el usuario con to_lowercase (Unicode) mientras US-001 lo guarda con reglas ASCII: el signo Kelvin entraba como «k» (F-2 del verificador, ciclo FAIL 1). El error fue de la especificación
- **Detectado por:** Control: en aes-design-note, regla «toda comparación de un dato guardado usa la misma normalización con la que se guardó», y una línea en las convenciones de CLAUDE.md
- **Causa probable:** —
- **Control propuesto:** —
- **Aprobado por / fecha:** —
- **Verificado en:** —

## FL-016 — 2026-11-29
- **Agente / harness / modelo:** US-002 / orchestrator
- **Tarea / historia:** US-002
- **Síntoma:** La shell del orquestador hizo cd a un worktree dos veces (Permission denied al cerrarlo, cambio de directorio de trabajo), contra la regla «nunca cd al worktree» de aes-cycle
- **Detectado por:** Control: un hook PreToolUse que rechaza Bash con cd hacia .claude/worktrees/ en la sesión del orquestador; o repetir la regla en CLAUDE.md
- **Causa probable:** —
- **Control propuesto:** —
- **Aprobado por / fecha:** —
- **Verificado en:** —

## FL-017 — 2026-11-29
- **Agente / harness / modelo:** US-002 / CH-001 / pruebas
- **Tarea / historia:** US-002
- **Síntoma:** CH-001.verify falló de forma intermitente en local mientras el verificador y el orquestador corrían pruebas a la vez (F-3), aunque en la CI pasa; también hubo un choque en el puerto 5080
- **Detectado por:** Control: with-servers.sh y toda corrida de aceptación pasan por aes-lock.sh servers sin excepción; el verificador lo tiene en su contrato y CLAUDE.md lo dice para cualquier rol
- **Causa probable:** —
- **Control propuesto:** —
- **Aprobado por / fecha:** —
- **Verificado en:** —

## FL-018 — 2026-11-29
- **Agente / harness / modelo:** US-002 integración / CI (CRÍTICO)
- **Tarea / historia:** US-002
- **Síntoma:** Con dev en rojo (regresión de AC-05 de US-001 desde #30), ningún PR hacia dev puede integrarse: la protección exige el check aes en verde y el humano no puede saltársela. El PR #34 (solo especificación) quedó bloqueado, y con él la integración de US-002. Costó varias horas de idas y vueltas
- **Detectado por:** Control: una compuerta de CI que impida integrar un PR qa/ si deja en rojo la regresión de otro elemento ya aceptado (correr la regresión también en qa/); y una regla en aes-cycle: las aserciones de regresión que una historia reemplaza se reescriben neutras (el invariante que sigue valiendo) y la nueva aserción va en la suite de la historia nueva
- **Causa probable:** —
- **Control propuesto:** —
- **Aprobado por / fecha:** —
- **Verificado en:** —

## FL-019 — 2026-11-29
- **Agente / harness / modelo:** US-002 / harness (CRÍTICO)
- **Tarea / historia:** US-002
- **Síntoma:** aes-wt.sh open devolvió como worktree una carpeta sobrante sin .git (.claude/worktrees/qa-US-002, con solo settings.local.json): los comandos git -C sobre esa ruta caían en el checkout principal en dev. Por suerte el comando falló antes de cambiar nada
- **Detectado por:** Control: aes-wt.sh open/delegate comprueban que la ruta es un worktree real (git rev-parse --show-toplevel = la ruta) y si no, la limpian o se detienen; aes-wt.sh close borra la carpeta entera aunque Windows falle
- **Causa probable:** —
- **Control propuesto:** —
- **Aprobado por / fecha:** —
- **Verificado en:** —

## FL-020 — 2026-11-29
- **Agente / harness / modelo:** US-002 / proceso (CRÍTICO)
- **Tarea / historia:** US-002
- **Síntoma:** Resumen para la retrospectiva: la historia lleva más tiempo en bloqueos del harness y de integración (D-05, bloqueo circular, guardián de una sola superficie, presupuesto, etiqueta quitada por commit nuevo, protección de dev, worktrees a medio borrar) que en código; el humano lo describe como confuso y crítico
- **Detectado por:** Priorizar estos controles en la primera iteración de mejora tras US-002, antes de la siguiente historia
- **Causa probable:** —
- **Control propuesto:** —
- **Aprobado por / fecha:** —
- **Verificado en:** —

## FL-021 — 2026-12-05
- **Agente / harness / modelo:** CH-002 orquestador / claude-opus-5-5
- **Tarea / historia:** CH-002
- **Síntoma:** La app de escritorio niega Write en .claude/worktrees/qa-CH-002 (lo toma por el worktree de otra sesión): el orquestador no puede escribir specs/ en el worktree que abre aes-wt.sh
- **Detectado por:** Herramienta Write
- **Causa probable:** —
- **Control propuesto:** —
- **Aprobado por / fecha:** —
- **Verificado en:** —

## FL-022 — 2026-12-07
- **Agente / harness / modelo:** US-004 orquestador / claude-opus-5-5
- **Tarea / historia:** US-004
- **Síntoma:** aes-verified.sh da 403: la app de los agentes no puede escribir estados de commit, así que aes/verifier no se registra y el merge automático de una tarea nunca se activa
- **Detectado por:** HTTP 403 al registrar el PASS del PR #74
- **Causa probable:** —
- **Control propuesto:** [script] aes-doctor.sh comprueba el permiso «Commit statuses: write» de la app
- **Aprobado por / fecha:** —
- **Verificado en:** —

## FL-023 — 2026-12-08
- **Agente / harness / modelo:** Programador / Claude Sonnet (BUG-008/TASK-001)
- **Tarea / historia:** BUG-008
- **Síntoma:** Comentario de 103 columnas en login_attempts.rs: rompe BUG-005.verify. ci/validate.sh no mide el ancho de los comentarios, y el programador no lo vio en local
- **Detectado por:** Orquestador, al ejecutar BUG-005.verify sobre la rama
- **Causa probable:** El ancho solo lo mide `BUG-005.verify`, que no forma parte de las validaciones de la tarea
- **Control propuesto:** [lint] Comprobar el ancho de los comentarios en ci/validate.sh, para que falle en local
- **Aprobado por / fecha:** GG_WellCoded, con el PR de CH-020
- **Verificado en:** CH-020

## FL-024 — 2026-12-08
- **Agente / harness / modelo:** aes-flow / harness
- **Tarea / historia:** US-005
- **Síntoma:** Si dev entra en un PR de tarea mientras el verificador trabaja, aes-verified.sh --sha marca el commit anterior y la cabeza se queda en pending: el PR aprobado no se integra (#99)
- **Detectado por:** orquestador
- **Causa probable:** —
- **Control propuesto:** [script] aes-verified.sh registra también el PASS en la cabeza del PR cuando aes-own-diff.sh confirma que solo entró dev
- **Aprobado por / fecha:** —
- **Verificado en:** —
