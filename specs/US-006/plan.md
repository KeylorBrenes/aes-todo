# Plan técnico — US-006

[Para los agentes (03 §1.2). Se elimina en el cierre.]

- **Historia:** [US-006](US-006.md)
- **Resumen estructural usado:** lectura de `src/server/src/` y `src/web/src/` en `b349f9c`

## Contrato de interfaz

### API
Lo demás del contrato de US-004 y US-005 sigue igual.

| Ruta | Definición |
|---|---|
| `PATCH /api/tasks/{id}` | Cuerpo `{"text":"…"}`. **200** con la tarea guardada, `{"id","text","createdAt"}`: `text` normalizado como al crear (`TaskText`), `id` y `createdAt` sin cambios; cualquier otro campo del cuerpo se ignora |
| | **400** `validation_failed` con `fields.text` = `required` o `length`, como `POST`; **400** `invalid_body` si el cuerpo no es ese JSON |
| | **401** `unauthorized` sin sesión, antes de leer el cuerpo (extractor `SignedIn`) |
| | **404** `not_found` si no hay tarea con ese `id`, o si `{id}` no es un entero positivo |
| | **503** `database_unavailable` si la base no responde |

Guardar el mismo texto es válido (200). `GET /api/tasks` entrega después el texto nuevo, en el mismo orden.

### Pantalla
Dentro de cada `listitem` de la lista «Tareas»:

| Elemento | Definición |
|---|---|
| Vista | El texto, la línea `<time>` de US-005 y un botón «Editar» (nombre accesible exacto) |
| En edición | En lugar del texto, un campo de varias líneas con nombre accesible «Texto de la tarea» y el texto guardado como valor inicial; botones «Guardar» y «Cancelar». La línea `<time>` sigue visible |
| Errores de regla | Los textos de US-004 («Escribir el texto de la tarea.», «El texto de la tarea no puede pasar de 500 caracteres.») como descripción del campo (`aria-describedby`, `aria-invalid`), sin llamar a la API; el foco vuelve al campo |
| Fallo al guardar | Un `role="alert"` dentro del `listitem` con «No se pudo guardar la tarea. Intentar de nuevo.»; el campo sigue con lo escrito. Al volver a guardar, el aviso desaparece |
| Éxito | Vuelve la vista con el texto de la respuesta del 200; «Tarea guardada» en una región `aria-live="polite"` oculta, sin `role` (sigue habiendo un solo `role="status"`), montada siempre y **fuera de los `listitem`** |
| Foco | «Editar» → el campo. «Guardar» con éxito, «Cancelar» o Escape en el campo → el «Editar» de esa tarea |
| Sin cambios | Guardar con el texto normalizado igual al guardado cierra la edición sin `PATCH` |
| Sesión vencida | Un 401 al guardar lleva a la pantalla de inicio de sesión; lo escrito en cada tarea en edición se conserva y, al volver a entrar, esas tareas se ven en edición con lo escrito. «Cerrar sesión» lo descarta. Nunca en el almacenamiento del navegador |
| Varias | Cada `listitem` tiene su propia edición; guardar o cancelar una no cambia las demás |

### Restricciones para las pruebas
- La sesión vencida (AC-06) se provoca como en US-004 (la sesión borrada en la base de la prueba, o el helper que use la suite de US-004), sin simular la respuesta del servidor.
- El fallo al guardar (AC-05) se provoca reteniendo o haciendo fallar el `PATCH` con `page.route`; el reintento, quitando la ruta.
- «No se guardó nada» (AC-03, AC-04) se comprueba con `GET /api/tasks` o al recargar, tras un ancla positiva.
- La fecha de creación (AC-01) se compara con el `createdAt` del 201 de la tarea, no con el reloj de la prueba.
- **Pruebas de US-004 y US-005:** el `listitem` tendrá además el botón «Editar», y en edición un segundo campo de texto (con otro nombre accesible). Si alguna prueba de esas suites compara el texto completo de un `listitem` o cuenta los botones o campos de la pantalla, QA la deja neutral **en este PR** (verde hoy y después, sin perder lo que comprueba) y lo nuevo se comprueba solo en `us-006.spec.ts`. Esas regresiones deben seguir verdes en la rama.

## Corte vertical
- **Migración:** ninguna; la tabla `task` ya tiene `text`.
- **Servidor:** `store::task::update`, el handler `PATCH` y su ruta.
- **Web:** el módulo de API `updateTask`, la tarjeta editable, los textos del catálogo y lo escrito en `App` para sobrevivir a la sesión vencida.

## Tareas (3 como máximo, 04 §3)
| ID | Resultado | Criterios que pone en verde | Depende de (04 §5) | Presupuesto de producción | Superficie | Agente | Nivel de modelo |
|---|---|---|---|---|---|---|---|
| TASK-001 | El servidor guarda el texto nuevo de una tarea | `none` (pruebas técnicas de la nota) | none | 80 | `TASK-001.scope` | programmer | `claude:sonnet` (D-05) |
| TASK-002 | El dueño edita, guarda o cancela desde la lista | Elemento completo (AC-01 a AC-09) | TASK-001 (contrato) | 220 | `TASK-002.scope` | programmer | `claude:sonnet` (D-05) |

**Criterios que verifican el harness:** ninguno.

## Riesgos técnicos y preguntas abiertas
- Dos pestañas que guardan la misma tarea: gana la última (fuera de alcance).

## Para consolidar en el cierre
- Catálogo de diseño: `PATCH` con 404 para un `id` inexistente; la tarjeta editable; lo escrito en edición guardado en `App` por `id`.
- Mapa de funcionalidades: «Editar una tarea».
- ADR: ninguno nuevo.
