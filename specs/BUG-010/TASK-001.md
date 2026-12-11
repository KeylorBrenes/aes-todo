# TASK-001 — «Duró …» queda a la misma distancia que las demás líneas de datos

- **Historia/Enabler/Bug/Lote:** BUG-010
- **Track:** T1
- **Estado:** Ready
- **Agente asignado:** programador
- **Nivel de modelo:** claude
- **Datos que ve el rol:** solo código
- **Riesgo:** Low
- **Ciclos FAIL acumulados:** 0 / 3
- **Depends on:** none
- **Production budget:** 3
- **Test budget:** 0

## Objetivo y resultado esperado
En una tarea completada que se había iniciado, la línea «Duró …» queda a la misma distancia de
«Completada el …» que las otras líneas de datos entre sí, sin espacio extra debajo. Nada más cambia.

## Fuera de alcance
- `TaskItem.tsx` y cualquier otro componente: el marcado no cambia («Duró …» sigue siendo un `<p>`).
- Cualquier otra regla de `tasks.css`: tamaños, colores, el `gap` de `.task-body`.

## Criterios que deja en verde
Única tarea: sin `.criteria`; la CI ejecuta las pruebas de `@BUG-010` y la regresión.

## Superficie de cambio
`specs/BUG-010/TASK-001.scope`. Sin dependencias nuevas.

## Nota de diseño

### Causa
`.task-meta` (`src/web/src/styles/tasks.css`) no anula el margen por defecto del navegador para
`<p>` (1em arriba y abajo). Las fechas son `<time>`, en línea, sin margen; «Duró …» es el único
`<p className="task-meta">`, así que suma ese margen al `gap: 4px` de `.task-body`.

### Piezas
| Pieza | Nueva o existente | Responsabilidad | Producción |
|---|---|---|---|
| Regla `.task-meta` en `src/web/src/styles/tasks.css` | Existente | Añadir `margin: 0;` como primera declaración, igual que `.task-text` | 1 |

### Pruebas
| Prueba | Cambio |
|---|---|
| Vitest | Ninguno: jsdom no calcula márgenes ni posiciones, así que una prueba unitaria no podría ver el defecto. La comprobación es la prueba de aceptación `@BUG-010`, que mide la tarjeta en el navegador |
| Las demás | Sin cambios |

### Patrón (nivel 2)
**Ninguno.** Una declaración CSS en una regla existente.

### Lo que no se hace
- No se cambia `<p>` por `<time>` o `<span>`: «Duró …» no es una fecha, y la clase debe valer para
  cualquier elemento.
- No se toca el `gap` ni se añaden reglas nuevas.

### ¿Cambia el catálogo de diseño?
Sí, en el cierre: la fila del hueco de `.task-meta` (BUG-010) queda resuelta.

## Plan de commits
1. `fix(BUG-010): la línea «Duró …» no conserva el margen de un párrafo`

## Estados que introduce
Ninguno.

## Comandos de validación exactos
```
npm --prefix src/web run lint
bash .claude/scripts/aes-lock.sh servers -- npm --prefix tests/acceptance test -- --grep "@BUG-010(?![\w-])"
bash .claude/scripts/aes-lock.sh servers -- npm --prefix tests/acceptance test -- --grep "@US-009(?![\w-])"
bash ci/validate.sh
```
