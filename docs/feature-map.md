# Mapa de funcionalidades — aes-todo

Lo que el usuario puede hacer en el producto, **como el usuario lo llama** (AES 03 §6). Es el vocabulario común de los agentes y del humano: una historia, una prueba manual o un reporte de defecto dice «la pantalla de inicio de sesión» o «el filtro de tareas», y este mapa dice dónde vive y qué lo protege. El orquestador lo crea en la incepción y lo actualiza en cada cierre, a partir de los criterios del elemento.

| Funcionalidad (palabras del usuario) | Dónde (pantalla, ruta, comando) | Entregada por | Regresión (etiquetas o verificaciones) | Notas |
|---|---|---|---|---|
| Saber si la app está conectada, y reintentar | Pantalla única (`/`), `GET /api/health` | EN-001, ST-001 | `@EN-001`, `@ST-001` | «Conectado con el servidor» o un aviso con «Reintentar» |
| Crear la cuenta | Pantalla única (`/`) sin cuenta, `POST /api/account` | US-001 | `@US-001` | Solo puede existir una cuenta |
| Iniciar sesión | Pantalla única (`/`) con cuenta y sin sesión, `POST /api/session` | US-002, US-025, US-026, BUG-007 | `@US-002`, `@US-025`, `@US-026`, `@BUG-007` | Espera de 1 minuto tras 5 fallos seguidos, con cuenta regresiva; el anuncio oculto del final no queda si un intento en curso falla (BUG-007); una sesión por navegador, que sigue abierta aunque se cierre el navegador |
| Cerrar sesión | Pantalla única (`/`) con sesión, `DELETE /api/session` | US-003 | `@US-003` | Solo la de ese navegador; si falla, se sigue dentro con un aviso |
| Anotar una tarea y verla en la lista | Pantalla única (`/`) con sesión, `GET` y `POST /api/tasks` | US-004, US-005 | `@US-004`, `@US-005` | Varias líneas, hasta 500 caracteres; la más reciente arriba, con su fecha de creación en la hora del equipo; un texto que no se pudo agregar no se pierde; sin tareas, «No hay tareas pendientes.» |
| Iniciar una tarea | Pantalla única (`/`) con sesión, botón «Iniciar» de cada tarea, `POST /api/tasks/{id}/start` | US-008, BUG-009, US-009 | `@US-008`, `@BUG-009`, `@US-009` | Muestra «Iniciada el …» en la hora del equipo; varias a la vez; iniciar de nuevo no cambia la hora; si falla, reintenta a 1 s y 2 s y después avisa; con la sesión vencida, vuelve a entrar; una tarea completada no se inicia (US-009) |
| Completar una tarea y ver cuánto duró | Pantalla única (`/`) con sesión, botón «Completar» de cada tarea pendiente, sección «Completadas», `POST /api/tasks/{id}/complete` | US-009 | `@US-009` | Iniciada o no; pasa a «Completadas» (la última completada arriba), tachada, con «Completada el …» y, si se inició, «Duró 1 d 2 h 3 min 4 s» sin las unidades en 0; completar de nuevo no cambia la hora; si falla, reintenta a 1 s y 2 s y después avisa; con la sesión vencida, vuelve a entrar; se puede editar, no iniciar |
| Editar el texto de una tarea | Pantalla única (`/`) con sesión, botón «Editar» de cada tarea, `PATCH /api/tasks/{id}` | US-006, BUG-009 | `@US-006`, `@BUG-009` | Mismas reglas que al agregar; «Guardar», «Cancelar» o Escape; la fecha de creación, la de inicio y el orden no cambian; varias en edición a la vez; si falla, sigue abierta con lo escrito; lo escrito sobrevive a la sesión vencida y «Cerrar sesión» lo descarta |
| Crear una etiqueta y ver mis etiquetas | Pantalla única (`/`) con sesión, sección «Etiquetas» debajo de las tareas, `GET` y `POST /api/labels` | US-018 | `@US-018` | Nombre de hasta 30 caracteres, sin repetir sin distinguir mayúsculas (los acentos sí distinguen); uno de 8 colores, Tomate marcado; píldoras en orden alfabético en español; sin etiquetas, «No hay etiquetas.» |

## Reglas
- Una fila por cada cosa que el usuario puede hacer, no por componente ni por endpoint.
- Una funcionalidad que un elemento cambia conserva su fila: se actualiza «Dónde», se agrega el elemento a «Entregada por» y se mantiene su regresión.
- Una funcionalidad eliminada sale del mapa en el mismo cierre que la elimina.
- QA y el verificador parten de aquí para saber qué toca un elemento y qué podría romper.
