# BUG-010 — Plan de pruebas de aceptación

Archivo: `tests/acceptance/tests/bug-010.spec.ts` (etiqueta `@BUG-010`). Este defecto no tiene
`plan.md`: la fuente es `specs/BUG-010/BUG-010.md` (criterio y reproducción). Solo se usa lo que ya
está a la vista (US-005, US-008, US-009): las líneas `<time>` «Creada el …», «Iniciada el …»,
«Completada el …» y la línea «Duró …» de una tarea de «Completadas».

## Pruebas

| Prueba | Qué mide |
|---|---|
| `BUG-010 en una tarea completada que se había iniciado, «Duró …» queda a la misma distancia …` | Escritorio (1280x800 por defecto): distancia vertical Creada→Iniciada, Iniciada→Completada, Completada→Duró (las tres iguales con 1 px de tolerancia) y márgenes calculados superior e inferior de «Duró …» en `0px`. |
| `BUG-010 en escritorio, …` y `BUG-010 en un celular de 360 px, …` | Lo mismo en las dos pantallas del proyecto (`VIEWPORTS`), y otra vez tras recargar. |

Cada prueba arranca su servidor con base vacía, crea su cuenta, su tarea con texto único, la inicia
y la completa por la API (punto de partida) y recarga. Ancla positiva: las cuatro líneas están a la
vista antes de medir. No hay pruebas de caracterización: ninguna describe algo que ya se cumpla
(la igualdad Creada→Iniciada = Iniciada→Completada sí se cumple hoy, pero va dentro de la misma
prueba, que falla por «Duró …»; protege «las demás líneas y su separación no cambian»).

## Casos límite
- Pantalla de 360 px (las líneas pueden envolver el texto; las distancias se miden entre cajas).
- Recarga: la medida es la misma al reabrir.
- Sin probar: tareas completadas sin iniciar y tareas pendientes (no tienen «Duró …», fuera de alcance).

## Confirmed RED

Contra el código actual de `dev` (`AES_RED=1 AES_EXPECT_TIMEOUT=3000`):

```
Item: @BUG-010 | tests found: 3 | run: 3
  - [failed] BUG-010 en una tarea completada que se había iniciado, «Duró …» queda a la misma distancia de «Completada el …» que las otras fechas entre sí (1 px) y no tiene margen propio, encima ni debajo  →  Error: Completada→Duró 17 px, Iniciada→Completada 4 px
  - [failed] BUG-010 en escritorio, «Duró …» queda a la misma distancia de «Completada el …» que las otras fechas entre sí (1 px) y sin margen propio, y se ve igual al recargar  →  Error: Completada→Duró 17 px, Iniciada→Completada 4 px
  - [failed] BUG-010 en un celular de 360 px, «Duró …» queda a la misma distancia de «Completada el …» que las otras fechas entre sí (1 px) y sin margen propio, y se ve igual al recargar  →  Error: Completada→Duró 17 px, Iniciada→Completada 4 px

| Criterion | Test | Result against the base | First line of the failure |
|---|---|---|---|
| BUG-010 | BUG-010 en una tarea completada que se había iniciado, «Duró …» queda a la misma distancia de «Completada el …» que las otras fechas entre sí (1 px) y no tiene margen propio, encima ni debajo | failed | Error: Completada→Duró 17 px, Iniciada→Completada 4 px |
| BUG-010 | BUG-010 en escritorio, «Duró …» queda a la misma distancia de «Completada el …» que las otras fechas entre sí (1 px) y sin margen propio, y se ve igual al recargar | failed | Error: Completada→Duró 17 px, Iniciada→Completada 4 px |
| BUG-010 | BUG-010 en un celular de 360 px, «Duró …» queda a la misma distancia de «Completada el …» que las otras fechas entre sí (1 px) y sin margen propio, y se ve igual al recargar | failed | Error: Completada→Duró 17 px, Iniciada→Completada 4 px |

Traceability OK: 3 tests, all with a criterion from specs/BUG-010/BUG-010.md.
RED confirmed: the 3 tests of @BUG-010 ran and failed. Check above that each one fails for the expected reason.
```

Las tres fallan por el motivo esperado: la distancia Completada→Duró es de 17 px contra 4 px entre
las otras fechas (los 13 px de más son el margen de párrafo, 1em con letra de 13 px). No se tocó
ninguna prueba de otro elemento; no hay comandos de verificación.

## Supuestos que necesitan decisión

| # | Supuesto | Tipo | Opción propuesta |
|---|---|---|---|
| 1 | «Distancia» entre líneas = distancia vertical entre la caja de una línea (`boundingBox`) y la siguiente, medida en el navegador. Hoy da 4 px entre fechas; tras el arreglo se espera ~4 px también en «Duró …». Si el arreglo deja la línea con otra altura de caja (p. ej. otro `line-height` que el de las `<time>`), la distancia entre cajas podría diferir más de 1 px aunque el margen sea 0. | interno | Mantener la medición entre cajas; si el programador necesita igualar alturas, es parte del arreglo (el criterio pide la misma distancia). |
| 2 | «No deja espacio extra debajo de sí dentro de la tarjeta» se comprueba con el margen inferior (y superior) calculado de «Duró …» en `0px`, no midiendo el borde inferior de la tarjeta (que depende de relleno y de otros elementos como los botones). | interno | Mantener margen calculado en `0px`. |
| 3 | La tarea se inicia y completa por la API y se recarga, en lugar de pulsar los botones: el defecto es de presentación y el flujo de pantalla ya lo cubre US-009. | interno | Mantener. |
