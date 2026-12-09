# Plan técnico — US-026

[Para los agentes: orquestador, QA, programador y verificador (03 §1.2). Se elimina en el cierre.]

- **Historia:** [US-026](US-026.md)
- **Resumen estructural usado:** lectura de `src/server/src/http/{session,session_cookie,login,account}.rs`, `src/server/src/store/account.rs` y `src/server/tests/` en `9ce8e3c`

## Contrato de interfaz

### API
| Tipo | Definición |
|---|---|
| API | La cookie de la sesión pasa a ser `aes_session=<valor>; HttpOnly; SameSite=Strict; Path=/; Max-Age=34560000` (400 días, el máximo que aceptan los navegadores). La envían `POST /api/account` (201) y `POST /api/session` (200), como hasta ahora |
| API | `GET /api/session` con la cookie de una sesión guardada: el mismo 200 y el mismo cuerpo, y además ese `Set-Cookie`, con **el mismo valor** que llegó (renueva el plazo) |
| API | `GET /api/session` sin cookie, o con una que no corresponde a ninguna sesión guardada → igual que hoy, **sin** `Set-Cookie`. Con la base caída → el 503 de hoy, **sin** `Set-Cookie` |
| API | `DELETE /api/session` y `/api/tasks`: sin cambios, y no renuevan la cookie |

La base no cambia: las sesiones guardadas ya no caducan en el servidor.

### Pantalla
Sin cambios. La web ya llama a `GET /api/session` cada vez que se carga.

### Restricciones para las pruebas
- «Cerrar el navegador por completo» es cerrar un `launchPersistentContext` de Chromium y abrir otro con **la misma carpeta de datos** (temporal, de cada prueba, borrada al final). Cerrar una página o crear un contexto nuevo no sirve: no borra ni conserva las cookies como un navegador real.
- El contexto persistente no hereda `baseURL`: usar `BASE_URL`, el del worker.
- Antes de confiar en el método, QA comprueba fuera de la suite que distingue los dos casos: una cookie con caducidad sobrevive al cierre y una sin caducidad no.
- AC-03: se pone en el navegador la cookie de una sesión válida con una caducidad corta (una hora), se abre la app y se lee la caducidad de la cookie: unos 400 días desde ahora, con un margen de un día, y el mismo valor.
- AC-04: se pone la cookie de una sesión válida **sin** caducidad, que es lo que tenían las sesiones de antes.
- AC-05: se entra, se cierra el navegador, se vuelve a abrir con `GET /api/session` interceptado (500), se quita la interceptación y se recarga.
- AC-06 ya se cumple hoy: es una prueba de caracterización. Va en `us-003.spec.ts`, con las etiquetas `@US-003` y `@US-003-AC-02`, y debe estar en verde desde el principio. Los helpers del navegador persistente van en `tests/acceptance/support/`.
- Ninguna otra prueba aceptada debería cambiar. Ninguna espera tiempo real.

## Corte vertical
- **Migración y web:** ninguna.
- **Servidor:** la caducidad de la cookie, y su renovación en `GET /api/session`.

## Tareas (3 como máximo, 04 §3)
| ID | Resultado | Criterios que pone en verde | Depende de (04 §5) | Presupuesto de producción | Superficie | Agente | Nivel de modelo |
|---|---|---|---|---|---|---|---|
| TASK-001 | La sesión sobrevive al cierre del navegador | Elemento completo (AC-01 a AC-05) | none | 40 | `TASK-001.scope` | programmer | `claude:sonnet` (D-03) |

**Criterios que verifican el harness:** ninguno.

## Riesgos técnicos y preguntas abiertas
- Dos pruebas técnicas (`tests/account.rs` y `tests/login.rs`) exigen hoy una cookie sin `Max-Age`: cambian en TASK-001.
- Una respuesta de `GET /api/session` que llegue tarde, después de cerrar la sesión en otra pestaña, puede dejar en el navegador la cookie de una sesión ya borrada. No da acceso: el servidor la rechaza y se ve «Iniciar sesión».

## Para consolidar en el cierre
- Catálogo de diseño: la fila de la cookie (caducidad y renovación).
- ADR-003 (va en el PR de la historia).
