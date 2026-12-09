# Plan técnico — US-005

[Para los agentes (03 §1.2). Se elimina en el cierre.]

- **Historia:** [US-005](US-005.md)
- **Resumen estructural usado:** lectura de `src/server/src/` y `src/web/src/` en `9ce8e3c`

## Contrato de interfaz

### API
Solo cambia la forma de una tarea; lo demás del contrato de US-004 sigue igual.

| Ruta | Definición |
|---|---|
| `GET /api/tasks` | Cada tarea es `{"id":<entero>,"text":"…","createdAt":"2026-12-08T19:44:05.123Z"}` |
| `POST /api/tasks` | El **201** devuelve la misma forma. `createdAt` lo fija el servidor; si el cuerpo lo trae, se ignora |

`createdAt` es ISO 8601 en UTC con milisegundos y `Z`: el valor guardado en `task.created_at`.

### Pantalla
| Elemento | Definición |
|---|---|
| Fecha | Dentro de cada `listitem`, después del texto, un elemento `<time>` con `datetime` igual a `createdAt` y el texto «Creada el 8 dic 2026, 19:44». Va en su propia línea |
| Formato | Día sin cero, mes abreviado en español (`ene feb mar abr may jun jul ago sept oct nov dic`), año; coma; hora `00`–`23` y minutos, con dos cifras. Los segundos se cortan. Zona horaria del navegador |
| Lista vacía | El texto «No hay tareas pendientes.», después del encabezado «Tareas», solo si la carga terminó bien y no hay tareas. No es una región viva. Sin tareas sigue sin haber lista |

Una tarea sin `createdAt`, o con uno que no es una fecha, es un cuerpo inesperado: fallo al cargar o al agregar, como en US-004.

### Restricciones para las pruebas
- Fechas fijas (AC-01, AC-03): mover `task.created_at` en la base de la prueba (`tests/acceptance/support/database.ts`, como `moveLockoutEnd`), sin simular la respuesta del servidor. Zona: `timezoneId` del contexto.
- AC-02: se compara con `createdAt` de la respuesta del 201, no con el reloj de la prueba.
- AC-05: se retiene o se hace fallar `GET /api/tasks`. Toda ausencia, tras un ancla positiva.
- **Pruebas de US-004:** varias esperan que el texto de un `listitem` sea exactamente el de la tarea, y una que las tareas de la API tengan solo `id` y `text`. Con esta historia fallarían. QA las deja neutrales **en este PR**: deben estar verdes hoy (sin fecha) y después (con fecha), y seguir comprobando texto, orden y cantidad. Nada de lo nuevo se comprueba en `us-004.spec.ts`.

## Corte vertical
- **Migración:** ninguna; `created_at` existe desde US-004.
- **Servidor:** leer y entregar la fecha.
- **Web:** la forma de la tarea, el formato de la fecha, la línea de fecha, el texto de lista vacía y sus estilos.

## Tareas (3 como máximo, 04 §3)
| ID | Resultado | Criterios que pone en verde | Depende de (04 §5) | Presupuesto de producción | Superficie | Agente | Nivel de modelo |
|---|---|---|---|---|---|---|---|
| TASK-001 | Las tareas se ven con su fecha de creación, y la lista vacía lo dice | Elemento completo (AC-01 a AC-06) | none | 90 | `TASK-001.scope` | programmer | `claude:sonnet` (D-04) |

**Criterios que verifican el harness:** ninguno.

## Para consolidar en el cierre
- Catálogo de diseño: formato de fechas en `i18n/es/dateTime.ts`, línea de fecha, lista vacía, sin biblioteca de i18n (D-05); quitar «se decide en US-005» de `docs/architecture.md`.
- Brief: supuesto de la zona horaria confirmado (D-02).
- ADR: ninguno nuevo.
