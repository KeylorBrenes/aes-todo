# Plan técnico — US-003

[Para los agentes: orquestador, QA, programador y verificador (03 §1.2). Se elimina en el cierre.]

- **Historia:** [US-003](US-003.md)
- **Resumen estructural usado:** lectura de `src/server/src/http/{mod,session,session_cookie,login,error}.rs`, `src/server/src/store/account.rs`, `src/web/src/{App,SignInForm}.tsx`, `src/web/src/api/` e `i18n/es.ts` en `49f2838`

## Contrato de interfaz

### API (JSON, mismo origen que la web, bajo `/api/`)
| Tipo | Definición |
|---|---|
| API | `DELETE /api/session`, sin cuerpo: borra de la base la sesión de la cookie `aes_session` → **204** sin cuerpo y `Set-Cookie` que borra la cookie: `aes_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0` |
| API | Es idempotente: sin cookie, o con una cookie que no corresponde a ninguna sesión guardada → el mismo 204 con el mismo `Set-Cookie`. Nunca responde 401 |
| API | Fallo de la base → 503 `database_unavailable`, **sin** `Set-Cookie` |
| API | `GET` y `POST /api/session`: sin cambios. Las demás sesiones guardadas siguen valiendo. `PUT` y `PATCH` → 405, como hasta ahora |

### Pantalla (lo que usan las pruebas: roles y nombres accesibles)
| Estado | Lo que hay en la tarjeta |
|---|---|
| Con sesión | «Sesión iniciada como <usuario>», igual que hasta ahora, y debajo un botón «Cerrar sesión» |
| Con sesión, tras un fallo al cerrarla | Lo anterior y, debajo del botón, el aviso «No se pudo cerrar la sesión. Intentar de nuevo.» (`role="alert"`) |
| Sesión cerrada | «Iniciar sesión», igual que en US-002, con «Usuario» y «Contraseña» vacíos, sin avisos, y el foco en «Usuario» |
| Los demás estados | Sin cambios |

- La línea «Conectado con el servidor» de EN-001 sigue visible.
- Cualquier respuesta que no sea 204 (500, 503, 200, red caída) es un fallo: la pantalla sigue con la sesión y muestra el aviso; el foco se queda en «Cerrar sesión».
- El aviso desaparece al volver a pulsar «Cerrar sesión».
- Al cargar la página, el foco no se mueve.

### Restricciones para las pruebas
- Parten de una cuenta creada con sesión iniciada en el navegador de la prueba.
- AC-03: se copia la cookie `aes_session` antes de cerrar, y se pone en un contexto de navegador nuevo después.
- AC-04: dos contextos de navegador. AC-06: dos páginas del mismo contexto.
- AC-05: se intercepta `DELETE /api/session` en el navegador (500 y conexión abortada), y después se deja pasar.
- Toda ausencia se comprueba después de un ancla positiva («Iniciar sesión» o «Conectado con el servidor» visibles).
- Ninguna prueba de otro elemento debería cambiar.

## Corte vertical
- **Migración:** ninguna; la tabla `session` ya existe.
- **Servidor:** borrar una sesión por el hash de su token en `store`; `DELETE /api/session`; el `Set-Cookie` que borra la cookie.
- **Web:** módulo de API para cerrar sesión, el botón con su aviso, su lugar en `App` y los textos.

## Tareas (3 como máximo, 04 §3)
| ID | Resultado | Criterios que pone en verde | Depende de (04 §5) | Presupuesto de producción | Superficie | Agente | Nivel de modelo |
|---|---|---|---|---|---|---|---|
| TASK-001 | El dueño cierra su sesión, de punta a punta | Elemento completo (AC-01 a AC-07) | ninguna | 110 | `TASK-001.scope` | programmer | `claude:sonnet` (D-05) |

**Criterios que verifican el harness:** ninguno.

## Riesgos técnicos y preguntas abiertas
- Dos pruebas técnicas del servidor exigen hoy 405 para `DELETE /api/session` (`tests/account.rs` y `tests/login.rs`): cambian en TASK-001.
- CSRF: cubierto por `SameSite=Strict`, y porque otro origen no puede enviar `DELETE` sin una verificación previa (CORS) que el servidor no concede.

## Para consolidar en el cierre
- Catálogo de diseño: `DELETE /api/session` idempotente y el borrado de la cookie.
- ADR: ninguno nuevo (ADR-002 ya prevé el cierre en US-003).
