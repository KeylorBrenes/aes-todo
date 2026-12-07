# Plan técnico — US-004

[Para los agentes (03 §1.2). Se elimina en el cierre.]

- **Historia:** [US-004](US-004.md)
- **Resumen estructural usado:** lectura de `src/server/src/` y `src/web/src/` en `fe0a858`

## Contrato de interfaz

### API (JSON, mismo origen que la web, bajo `/api/`)
| Ruta | Definición |
|---|---|
| `GET /api/tasks` | Con sesión → **200** `{"tasks":[{"id":<entero>,"text":"…"}]}`, la más reciente primero; sin tareas, `{"tasks":[]}` |
| `POST /api/tasks` | Con sesión y `{"text":"…"}` → **201** `{"id":<entero>,"text":"…"}`, con el texto tal como quedó guardado |
| Ambas | Sin cookie `aes_session`, o con una que no corresponde a ninguna sesión → **401** `unauthorized`, sea cual sea el cuerpo. No cambia la cookie |
| `POST`, texto | Antes de guardar: `\r\n` y `\r` pasan a `\n`, y se quitan los blancos Unicode de los extremos. Vacío → **400** `validation_failed`, `fields: {"text":"required"}`. Más de 500 caracteres (puntos de código) → **400**, `fields: {"text":"length"}` |
| `POST`, cuerpo | No es JSON, sin `text` o de otro tipo → **400** `invalid_body` |
| Ambas | Fallo de la base → **503** `database_unavailable` |
| Bordes | Otro método → 405 uniforme; `/api/tasks/` y `/api/tasks/<algo>` → 404 uniforme |

### Pantalla (lo que usan las pruebas: roles y nombres accesibles)
Solo con sesión, después de «Sesión iniciada como …» y «Cerrar sesión», que no cambian:

| Elemento | Definición |
|---|---|
| Campo | Cuadro de texto de varias líneas, con la etiqueta «Nueva tarea». Sin límite de escritura: no recorta |
| Botón | «Agregar tarea» |
| Error del campo | El campo queda `aria-invalid="true"` y su descripción accesible es el mensaje (AC-05, AC-06). Foco en el campo. El error se quita al volver a pulsar «Agregar tarea» |
| Aviso de fallo al agregar | `role="alert"`: «No se pudo agregar la tarea. Intentar de nuevo.» Foco en el botón. Se quita al volver a pulsar |
| Lista | Encabezado «Tareas» y una lista (`role="list"`, nombre accesible «Tareas») con un `listitem` por tarea, que muestra las líneas del texto como líneas. Sin tareas no hay lista |
| Aviso de fallo al cargar | `role="alert"`: «No se pudieron cargar las tareas.», y un botón «Reintentar» fuera del aviso. Al cargar bien, los dos desaparecen y el foco va al encabezado «Tareas» |

- Es un fallo al agregar todo lo que no sea 201 con el cuerpo esperado ni 401: otro estado, la red caída o un cuerpo inesperado. Igual al cargar, con 200.
- Un 401, al agregar o al cargar → «Iniciar sesión» con el foco en «Usuario» y sin avisos.
- Sigue habiendo un solo `role="status"` en la página («Conectado con el servidor»).
- Al cargar la página o al iniciar sesión, el foco se comporta como hasta ahora.

### Restricciones para las pruebas
- Parten de una cuenta creada con sesión iniciada. Helpers: `tests/acceptance/support/`.
- AC-02: el doble clic se prueba con la respuesta de `POST /api/tasks` retenida.
- AC-03: «otro navegador» es otro contexto.
- AC-07 y AC-10: se intercepta `/api/tasks` por método (500 y conexión abortada) y después se deja pasar. En AC-07, la tarea del fallo se comprueba también al recargar.
- AC-08: dos páginas del mismo contexto; se cierra sesión en una.
- AC-09: además de la pantalla, peticiones directas sin cookie y con una cookie ya cerrada.
- Toda ausencia se comprueba después de un ancla positiva.
- Ninguna prueba de otro elemento debería cambiar.

## Corte vertical
- **Migración:** tabla `task` con `id`, `text` y `created_at` (la fecha se guarda desde ya; se muestra en US-005).
- **Servidor:** regla del texto en `domain`, guardar y listar en `store`, las dos rutas y la exigencia de sesión en `http`.
- **Web:** dos módulos de API, la regla del texto, el formulario, el panel con la lista, su lugar en `App`, textos y estilos.

## Tareas (3 como máximo, 04 §3)
| ID | Resultado | Criterios que pone en verde | Depende de (04 §5) | Presupuesto de producción | Superficie | Agente | Nivel de modelo |
|---|---|---|---|---|---|---|---|
| TASK-001 | El servidor guarda y entrega las tareas a quien tiene sesión | `none` (pruebas técnicas de la nota) | none | 200 | `TASK-001.scope` | programmer | `claude:sonnet` (D-05) |
| TASK-002 | El dueño anota y ve sus tareas en la pantalla | Elemento completo (AC-01 a AC-11) | TASK-001 (contract) | 300 | `TASK-002.scope` | programmer | `claude:sonnet` (D-05) |

**Criterios que verifican el harness:** ninguno.

## Riesgos técnicos y preguntas abiertas
- CSRF: cubierto por `SameSite=Strict` y porque `POST` exige JSON.
- XSS: React escapa el texto; no se usa `dangerouslySetInnerHTML`.

## Para consolidar en el cierre
- Catálogo de diseño: el extractor de sesión, `unauthorized`, `TaskText`, el borrador en `App`.
- ADR: ninguno nuevo.
