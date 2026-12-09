# Plan técnico — US-008

[Para los agentes (03 §1.2). Se elimina en el cierre.]

- **Historia:** [US-008](US-008.md)
- **Resumen estructural usado:** lectura de `src/server/src/` y `src/web/src/` en `b349f9c`

## Contrato de interfaz

### API
| Ruta | Definición |
|---|---|
| `GET /api/tasks` | Cada tarea suma `startedAt`: `{"id":7,"text":"…","createdAt":"2026-12-08T19:44:05.123Z","startedAt":null}`; con la tarea iniciada, `"startedAt":"2026-12-09T14:57:10.456Z"` |
| `POST /api/tasks` | El **201** devuelve la misma forma, con `startedAt: null` |
| `POST /api/tasks/{id}/start` | Sin cuerpo (si trae uno, se ignora). **200** con la tarea completa. Si ya estaba iniciada, **200** con su `startedAt` de siempre: no cambia (D-06). **404** `{"error":{"code":"not_found",…}}` si no hay tarea con ese `id`, también si `id` no es un entero positivo. **401** sin sesión, como las demás rutas. **503** `database_unavailable` si la base no responde. Otro método → **405** uniforme |

`startedAt` es ISO 8601 en UTC con milisegundos y `Z`, fijado por SQLite (el mismo formato que `createdAt`), o `null`.

### Pantalla
| Elemento | Definición |
|---|---|
| Tarea sin iniciar | Dentro del `listitem`, un `button` «Iniciar» (`type="button"`, clase `secondary-button`) con nombre accesible «Iniciar: <texto de la tarea>» (`aria-label`, texto visible «Iniciar»). A la derecha del texto en escritorio; debajo en 360 px |
| Iniciando | El mismo botón dice «Iniciando…», con `aria-disabled="true"` (no `disabled`, catálogo: pierde el foco); un segundo clic no hace nada |
| Tarea iniciada | Bajo «Creada el …», un segundo `<time className="task-meta">` con `datetime` igual a `startedAt` y el texto «Iniciada el 9 dic 2026, 08:57» (el `formatDateTime` de US-005). Sin botón |
| Fallo | Tras el tercer intento fallido, dentro del `listitem`, `<p role="alert">` «No se pudo iniciar la tarea. Intentar de nuevo.»; el botón vuelve a «Iniciar». El aviso se quita al volver a pulsarlo |
| Foco | Al iniciar bien, el foco pasa al `<time>` de inicio (`tabIndex={-1}`), en el mismo manejador que quita el botón (catálogo, EN-001). Si falla, se queda en el botón |

Reintentos (D-04, D-05, D-09): hasta 3 intentos, con esperas de 1000 ms y 2000 ms entre ellos, solo si el anterior terminó sin respuesta (red) o con 5xx. 401 → la sesión se perdió (como `addTask`), sin reintentar. Cualquier otra respuesta, o un 200 con un cuerpo que no es una tarea con `startedAt` → el aviso, sin reintentar.

Una tarea cuyo `startedAt` no es `null` ni una cadena que se lee como fecha es un cuerpo inesperado: fallo al cargar o al agregar, como en US-004.

### Restricciones para las pruebas
- Reloj: nada de esperas reales de 1 s y 2 s si se puede evitar; el reloj del navegador con `page.clock` (perfil, «Reloj»). Las horas fijas (AC-03) se ponen moviendo `task.started_at` en la base de la prueba (`tests/acceptance/support/database.ts`), sin simular la respuesta del servidor.
- AC-04 y AC-05: se hace fallar `POST /api/tasks/*/start` con `page.route` (abortar o responder 503) en los intentos que toque, y se cuentan las peticiones.
- AC-06: el primer intento llega al servidor (`route.fetch()`) y su respuesta se aborta; se compara la hora mostrada con `task.started_at` de la base y con la de la recarga.
- AC-07: se vence la sesión en la base (como en US-004) y se comprueba que hubo un solo intento.
- Cada ausencia («Iniciar», el aviso), tras un ancla positiva.
- **Pruebas de US-004 y US-005:** si alguna compara el texto completo de un `listitem` o la forma exacta de una tarea de la API, con esta historia fallaría (el botón «Iniciar» y `startedAt`). QA la deja neutral **en este PR**: verde hoy y después. Nada de lo nuevo se comprueba en `us-004.spec.ts` ni en `us-005.spec.ts`.

## Corte vertical
- **Migración:** `task.started_at TEXT NULL`.
- **Servidor:** la ruta de inicio y `startedAt` en la tarea.
- **Web:** la forma de la tarea, `startTask` con sus reintentos, el botón, la línea de inicio, el aviso, el foco y los estilos.

## Tareas (3 como máximo, 04 §3)
| ID | Resultado | Criterios que pone en verde | Depende de (04 §5) | Presupuesto de producción | Superficie | Agente | Nivel de modelo |
|---|---|---|---|---|---|---|---|
| TASK-001 | El dueño inicia una tarea y ve su hora de inicio; si falla, la app reintenta y avisa | Elemento completo (AC-01 a AC-08) | none | 230 | `TASK-001.scope` | programmer | `claude:sonnet` (D-07) |

**Criterios que verifican el harness:** ninguno.

## Para consolidar en el cierre
- Catálogo de diseño: acción por tarea con reintentos (`startTask`), aviso dentro del `listitem`, foco a la línea de inicio, `aria-disabled` mientras se intenta.
- `docs/feature-map.md`: fila «Iniciar una tarea».
- Backlog: US-027 (deshacer el inicio), D-03.
- ADR: ninguno nuevo.
