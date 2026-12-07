# Mapa de funcionalidades — [nombre del proyecto]

Lo que el usuario puede hacer en el producto, **como el usuario lo llama** (AES 03 §6). Es el vocabulario común de los agentes y del humano: una historia, una prueba manual o un reporte de defecto dice «la pantalla de inicio de sesión» o «el filtro de tareas», y este mapa dice dónde vive y qué lo protege. El orquestador lo crea en la incepción y lo actualiza en cada cierre, a partir de los criterios del elemento.

| Funcionalidad (palabras del usuario) | Dónde (pantalla, ruta, comando) | Entregada por | Regresión (etiquetas o verificaciones) | Notas |
|---|---|---|---|---|
| [p. ej. Iniciar sesión con usuario y contraseña] | [`/login`, `POST /api/sessions`] | [US-002] | [`@US-002`, `specs/US-002/AC-03.verify`] | [p. ej. bloqueo de N s tras 5 fallos] |

## Reglas
- Una fila por cada cosa que el usuario puede hacer, no por componente ni por endpoint.
- Una funcionalidad que un elemento cambia conserva su fila: se actualiza «Dónde», se agrega el elemento a «Entregada por» y se mantiene su regresión.
- Una funcionalidad eliminada sale del mapa en el mismo cierre que la elimina.
- QA y el verificador parten de aquí para saber qué toca un elemento y qué podría romper.
