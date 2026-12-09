# Plan técnico — US-018

[Para los agentes (03 §1.2). Se elimina en el cierre.]

- **Historia:** [US-018](US-018.md)
- **Resumen estructural usado:** lectura de `src/server/src/` y `src/web/src/` en `b349f9c`

## Contrato de interfaz

### API
Rutas nuevas, con sesión (`SignedIn`), con el formato de errores del proyecto (`{"error":{"code","message","fields"?}}`).

| Ruta | Definición |
|---|---|
| `GET /api/labels` | **200** `{"labels":[{"id":<entero>,"name":"Casa","color":"tomato"}, …]}`, en orden de `id` ascendente (la web ordena). **401** `unauthorized` sin sesión. **503** `database_unavailable` |
| `POST /api/labels` | Cuerpo `{"name":"…","color":"…"}`. **201** con la etiqueta guardada (`{"id","name","color"}`, el nombre ya normalizado). **400** `invalid_body` si el cuerpo no es JSON o le falta `name` o `color`, o no son cadenas. **400** `validation_failed` con `fields`: `name` → `required` (vacío tras quitar blancos), `length` (más de 30), `taken` (repetido); `color` → `invalid` (no es de la paleta). Si fallan los dos, vienen los dos. **401** sin sesión, sin guardar nada. **503** si la base no responde. Campos desconocidos se ignoran |

- **Colores:** las claves `tomato`, `amber`, `olive`, `teal`, `blue`, `violet`, `pink`, `slate`, exactas (minúsculas, sin blancos). Cualquier otra cadena es `invalid`.
- **Nombre:** se quitan los blancos Unicode de los extremos; el largo cuenta puntos de código (30 como máximo). Repetido = mismo nombre normalizado pasado a minúsculas con las reglas Unicode (`str::to_lowercase`); los acentos distinguen. El servidor decide; la web solo comprueba antes vacío y largo.

### Pantalla
| Elemento | Definición |
|---|---|
| Sección | `<section>` con `aria-labelledby` a un `<h2>` «Etiquetas» (rol `region`, nombre «Etiquetas»), después de la sección de tareas, solo con la sesión iniciada |
| Campo | `<input type="text">` con etiqueta «Nueva etiqueta», sin `maxLength` (AC-05 escribe 31). Con error: `aria-invalid="true"` y `aria-describedby` al mensaje |
| Colores | `<fieldset>` con `<legend>` «Color» y 8 `<input type="radio">` del mismo grupo, en el orden de la paleta, cada uno con su nombre visible y accesible: Tomate, Ámbar, Oliva, Verde azulado, Azul, Violeta, Rosa, Pizarra. Tomate marcado al entrar y tras crear. Flechas para moverse, como cualquier grupo de radios |
| Botón | «Crear etiqueta» (`type="submit"`) |
| Lista | `<ul>` con `aria-labelledby` al encabezado; cada `<li>` lleva `data-color="<clave>"` y es una píldora: un punto del color (`aria-hidden`) y el nombre. Orden alfabético en español sin mayúsculas ni acentos; a igualdad, por `id` |
| Lista vacía | «No hay etiquetas.», solo si la carga terminó bien y no hay ninguna |
| Mensajes del campo | «Escribir el nombre de la etiqueta.» · «El nombre de la etiqueta no puede pasar de 30 caracteres.» · «Ya hay una etiqueta con ese nombre.» |
| Avisos | Crear falla: `role="alert"` «No se pudo crear la etiqueta. Intentar de nuevo.». Cargar falla: `role="alert"` «No se pudieron cargar las etiquetas.» y botón «Reintentar», ambos dentro de la sección. Crear bien: región viva oculta «Etiqueta creada» |

### Restricciones para las pruebas
- Toda búsqueda de AC de esta historia va **dentro de la región «Etiquetas»**: la página ya tiene otra lista, otro «Reintentar» y otros avisos.
- El color se comprueba por `data-color` del `li`, y que el nombre se vea.
- AC-07 y AC-10: se hace fallar `POST`/`GET /api/labels` (ruta del navegador o servidor detenido), como en US-004.
- AC-08: cerrar la sesión con otra pestaña del mismo contexto, como en US-004 AC-08.
- AC-09 es solo de la API (`request`), y comprueba después, con sesión, que no se guardó nada.
- **Pruebas de otras historias** (03 §8): con la sección nueva, una búsqueda en toda la página de `alert`, `listitem`, `list`, `button` «Reintentar» o `status` puede volverse ambigua (por ejemplo, si un servidor detenido hace fallar también la carga de etiquetas). QA revisa `us-001` a `us-005`, `us-025` y `us-026`, y las que lo necesiten las acota a la sección de tareas o a la tarjeta **en este PR**: verdes hoy y después, comprobando lo mismo. Nada de lo nuevo se comprueba en ellas.

## Corte vertical
- **Migración:** la tabla `label`.
- **Servidor:** el dominio del nombre y el color, el almacén y las dos rutas.
- **Web:** la API, las reglas del nombre y el orden, la sección con su formulario y su lista, textos y estilos.

## Tareas (3 como máximo, 04 §3)
| ID | Resultado | Criterios que pone en verde | Depende de (04 §5) | Presupuesto de producción | Superficie | Agente |
|---|---|---|---|---|---|---|
| TASK-001 | El servidor guarda y entrega etiquetas | `none` (pruebas técnicas de la nota) | none | 180 | `TASK-001.scope` | programmer |
| TASK-002 | El cliente de la API, las reglas del nombre y del orden, y los textos | `none` (pruebas técnicas de la nota) | TASK-001 (contract) | 150 | `TASK-002.scope` | programmer |
| TASK-003 | La sección «Etiquetas» en la web | AC-01 a AC-11 (el elemento completo) | TASK-002 | 320 | `TASK-003.scope` | programmer |

El 2026-12-09 la TASK-002 original (toda la web, 290) llegó a 455 líneas de producción: se partió por capa en TASK-002 y TASK-003. TASK-001 sumó `src/server/tests/tasks.rs` a su superficie, con aprobación del humano, para mover dos helpers repetidos al módulo común.

**Criterios que verifican el arnés:** ninguno.

## Riesgos técnicos y preguntas abiertas
- La comparación de nombres: solo el servidor la hace (columna `name_key` única). La web no repite esa regla.
- `trim()` de JavaScript quita también U+FEFF y Rust no: un nombre de solo U+FEFF pasa la comprobación de la web y el servidor lo acepta. No cambia nada visible; se anota.

## A consolidar en el cierre
- Catálogo de diseño: claves de color en la API y su nombre en la web; unicidad con `name_key`; orden con `Intl.Collator`; píldora de etiqueta; acotar las pruebas a su sección.
- ADR: ninguno.
