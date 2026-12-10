# Plan de pruebas de aceptación — US-007

[Para los agentes (03 §1.2). Se elimina en el cierre.]

- **Historia:** [US-007](US-007.md) · **Contrato:** [plan.md](plan.md)
- **Suite:** `tests/acceptance/tests/us-007.spec.ts` (40 pruebas, todas con `@US-007` y `@US-007-AC-NN`).
- **Ayudantes nuevos:** `tests/acceptance/support/delete.ts` (rutas, localizadores del botón, el diálogo y el aviso, `seedStates`, `pressDelete`, `pressUndoDelete`, `deleteWithKeyboard`, `expireNotice`…).
- **Ayudantes compartidos tocados (aditivos, sin cambiar lo que ya hacían):** `task-action.ts` (`'delete'` y `'restore'` en `TaskAction`), `tasks.ts` (`deletedAt?` en `Task`), `database.ts` (`taskRow`, `taskDeletedAt`), `clock.ts` (`timersOf`, `expectTimer`), `screen.ts` (`watchAnnouncement`, `announcementRoles`, generalizados desde `edit.ts`) y `edit.ts` (`watchSavedAnnouncement` y `savedAnnouncementRoles` ahora delegan en los de `screen.ts`; mismas firmas y mismo comportamiento: `@US-006` sigue verde, 27 de 27).

## Pruebas por criterio

| Criterio | Pruebas | Qué comprueban |
|---|---|---|
| AC-01 | 6 | «Eliminar» en toda tarjeta, al final de las acciones y con los mismos colores que «Editar»; eliminar una iniciada y una completada (orden de las demás, base con `deleted_at` y el resto igual, recarga y otro navegador); eliminar una sin iniciar; la API `delete` (200, cuerpo ignorado, fila intacta, lista sin ella); 404/401/405 de `delete` y de `restore` |
| AC-02 | 4 | «Cancelar», Escape e Intro (foco inicial) cierran sin petición, el foco vuelve a «Eliminar», la tarea sigue tras recargar; Escape con una completada |
| AC-03 | 2 | «Deshacer» de una iniciada y de una completada: texto, fechas, duración, lugar, fila igual, recarga; la API `restore` (200, `deletedAt` null, lista igual, sin eliminar → 200 sin cambios) |
| AC-04 | 3 | A los 8 s justos desaparece el aviso (7999 ms aún está) y la tarea sigue eliminada; el aviso pasa a la segunda tarea y cuenta 8 s desde ahí; solo se deshace la última |
| AC-05 | 3 | Última pendiente (con y sin completadas) → «No hay tareas pendientes.»; última completada → desaparece «Completadas» |
| AC-06 | 3 | Primer intento falla (red / 503): «Eliminando…», `aria-disabled`, segundo clic sin efecto, reintento a 1 s; respuesta perdida: el reintento deja la misma `deletedAt` |
| AC-07 | 5 | Tres fallos (3 combinaciones) a 1 s y 2 s: aviso junto a la tarea, diálogo cerrado, foco en «Eliminar», sin cuarto intento, y reintento manual; 404 y 200 sin tarea: aviso sin reintentar |
| AC-08 | 4 | Tres fallos al deshacer (3 combinaciones) con el aviso a 6 s: «Deshaciendo…» sin vencer, aviso de fallo, «Deshacer» otra vez disponible y funciona; otros 8 s tras el fallo (D-09) |
| AC-09 | 1 | Sesión vencida: pantalla de entrar, un solo intento, sin esperas; al entrar la tarea sigue |
| AC-10 | 1 | En edición con texto cambiado: «Eliminar» después de «Guardar» y «Cancelar»; se va con lo escrito y vuelve con su texto guardado, sin campo ni `PATCH` |
| AC-11 | 2 | Eliminada antes por la API: la pantalla la quita sin aviso de error y conserva la primera `deletedAt`; la API repetida da 200 sin cambios |
| AC-12 | 6 | En escritorio y en 360 px: lista con diálogo cerrado y abierto (axe, sin scroll horizontal, dentro de la pantalla); aviso a la vista (ancho, márgenes, sin tapar el último elemento ni el campo, axe); solo teclado: eliminar, anuncio, foco a «Deshacer», vencer → tarea siguiente / anterior / campo, recuperar → «Eliminar» de la recuperada |

## Pruebas de caracterización

Ninguna: nada de lo que describe la historia lo hace ya el código. Una aserción de la prueba de AC-01 de `delete`/`restore` (404 con un id que no existe o mal formado) ya se cumple hoy porque la ruta no existe; la prueba entera falla antes, en el 401.

## Casos negativos y de frontera

- 8000 ms exactos del aviso (7999 sigue, 8000 se va), con y sin reemplazo por otra eliminación (la espera vieja no cuenta).
- «Deshacer» a 6 s con tres intentos (1 s + 2 s): el aviso habría vencido a los 8 s y no puede.
- Id inexistente, `0`, `-1`, `abc`, `1.5` y desbordado: 404; sin cookie, cookie desconocida y sesión cerrada: 401; GET, PUT, PATCH y DELETE: 405.
- Eliminar dos veces: 200 y `deletedAt` sin cambiar (por la API y desde otra pestaña).
- Palabra de 500 letras en 360 px con el diálogo y con el aviso.
- Respuesta perdida (el servidor ya eliminó): el reintento no da error.

## Regresión de lo aceptado

Revisé a mano las suites de US-004, US-005, US-006, US-008, US-009, US-018, US-025 y US-027 buscando lo que el plan advierte (FL-US-006-1): un ayudante que busca «el único botón», cuenta botones o compara el texto entero de una tarjeta. **No hay ninguno que se rompa con «Eliminar» en todas las tarjetas**: los botones se localizan con nombre (`startButton`, `completeButton`, `unstartButton`, `editButton`, `saveButton`, `cancelButton`, todos con el nombre del botón), los textos de tarea se leen sin botones, diálogos ni avisos (`readItems`), y las comprobaciones de «todos los botones dentro de la pantalla» (`taskItems(page).getByRole('button')`, US-008 y US-009) pasarán si «Eliminar» cabe en 360 px, que es el contrato. El orden de Tab (US-006, US-008, US-009) sube unas paradas por tarjeta pero sigue dentro de los límites de `tabTo`. Por eso **no cambié ninguna aserción de otro elemento**; solo hice aditivo lo compartido (arriba). `@US-006` corrido completo: 27 de 27 verde.

Riesgos que dejo anotados para el programador y el verificador (no son cambios míos):
- Las pruebas que comparan la tarea entera (`us-006:533`, `us-008:577`, `us-009:886`, `us-027:412` y `:661`) esperan que **todas** las respuestas que devuelven una tarea (crear, iniciar, completar, deshacer inicio, editar, listar) lleven `deletedAt` o ninguna; el contrato dice que la lista trae `"deletedAt":null`, y las demás respuestas salen de la misma estructura.
- La región viva de «Tarea eliminada.» no debe existir en la pantalla de entrar: `support/lockout.ts` busca `[aria-live="polite"]:not([role="status"])` en esa pantalla (US-025, BUG-007) y fallaría por ambigüedad. En US-006 hay un solo `role="status"` («Conectado con el servidor»): el aviso nuevo no puede usarlo (el contrato ya lo dice).

## Confirmed RED

Comando (desde la raíz de la copia de trabajo, contra el código actual, sin servidor ni web de US-007):

```
AES_RED=1 AES_EXPECT_TIMEOUT=3000 PLAYWRIGHT_JSON_OUTPUT_NAME="$TEMP/red.json" bash .claude/scripts/aes-lock.sh servers -- npm --prefix tests/acceptance test -- --grep "@US-007(?![\w-])" --reporter=list,json
node ci/red-check.mjs "$TEMP/red.json" US-007 0 specs/US-007/US-007.md
```

Salida de `ci/red-check.mjs` (la matriz criterio → prueba → resultado es la que la herramienta imprime):

```
Item: @US-007 | tests found: 40 | run: 40
  [las 40 pruebas, todas «failed»]

Traceability OK: 40 tests, all with a criterion from specs/US-007/US-007.md.
RED confirmed: the 40 tests of @US-007 ran and failed. Check above that each one fails for the expected reason.
  40 failed
```

Motivo de cada fallo (leído del JSON de la corrida, no solo de la primera línea):

| Pruebas | Fallo | ¿Esperado? |
|---|---|---|
| 34 de pantalla (AC-01 ×3, AC-02 ×4, AC-03, AC-04 ×3, AC-05 ×3, AC-06 ×3, AC-07 ×5, AC-08 ×4, AC-09, AC-10, AC-12 ×6) | `expect(getByRole('button', { name: /^Eliminar: / })).toBeVisible()` (o `toHaveCount(1)`): no hay botón «Eliminar» en la tarjeta | Sí: falta el elemento |
| AC-01 API `delete` | `no such column: deleted_at` (la base no tiene la columna) | Sí |
| AC-01 `delete` y `restore` 404/401/405 | 404 donde se espera 401 (la ruta no existe) | Sí |
| AC-03 API `restore`, AC-11 ×2 | 404 donde se espera 200 (la ruta no existe) | Sí |

Corridas de regresión: `@US-006` completo, verde (27 de 27) tras el refactor de `edit.ts` y los cambios aditivos de ayudantes.

`BASE_REF=origin/dev bash ci/aes-guard.sh --helpers`: `AES guard (tests): OK` (incluye el trabajo sin confirmar).

No hay comandos de verificación (`*.verify`): todos los criterios se comprueban con pruebas de aceptación.

## Criterios que propongo (huecos, no los escribí como pruebas)

1. **Sesión vencida al deshacer** (regla de contexto: «La tarea sigue como estaba: sin eliminar o, al deshacer, eliminada»). AC-09 solo cubre la eliminación. Propuesta de AC-13: *Dado que la sesión venció y hay un aviso «Tarea eliminada.» / Cuando el dueño pulsa «Deshacer» / Entonces vuelve a la pantalla de entrar, sin reintentos, y al entrar la tarea sigue eliminada.*
2. **Una tarea eliminada no se edita ni cambia de estado** (contrato: `PATCH`, `start`, `complete` y `unstart` responden 404 y no la cambian). No hay criterio; lo cubren las pruebas del servidor de TASK-001. Propuesta de AC-14 si se quiere en aceptación: por la API, las cuatro rutas dan 404 `not_found` con una tarea eliminada y no la cambian; después de `restore` funcionan otra vez.
3. **Foco que no se mueve si ya estaba en otro sitio cuando vence el aviso** (contrato, «Foco»). La historia no lo dice; propongo AC-15 o sacarlo del contrato.

## Supuestos que necesitan una decisión

| # | Supuesto | Tipo | Opción propuesta |
|---|---|---|---|
| 1 | Los criterios 13 a 15 de arriba no existen, así que el deshacer con sesión vencida, el 404 de las demás acciones y el foco que no se mueve quedan sin prueba de aceptación | **Visible** (cambia lo que el dueño ve u obtiene) | Aprobar AC-13 (sí, es una regla de la historia) y decidir si AC-14/AC-15 entran; sin ellos, que los cubran las pruebas del servidor y de la web del programador |
| 2 | El aviso tiene que ser localizable así: el texto «Tarea eliminada.» visible, un `button` cuyo texto es exactamente «Deshacer» (o «Deshaciendo…») y un elemento que contiene a los dos (`deletedNotice`); el aria-label en reposo es `Deshacer eliminación: <texto>` (contrato) | Interna | Mantener; si el aviso se parte en más de un contenedor, el límite de 640 px, los márgenes y «no tapa» se miden sobre el más pequeño que contiene el texto y el botón |
| 3 | «Está neutro, como Editar» se comprueba comparando color, fondo y borde de «Eliminar» con los de «Editar» de la misma tarjeta, no por una clase CSS | Interna | Mantener |
| 4 | «El foco pasa a la tarea siguiente» al vencer el aviso (D-10) se comprueba como «el foco está dentro de la tarjeta» (`el.contains(document.activeElement)`), porque la nota de diseño fija qué elemento de la tarjeta lo recibe | Interna | Mantener; si la nota lo fija (p. ej. su «Eliminar»), endurecer la prueba |
| 5 | Mientras se intenta eliminar el diálogo sigue abierto con «Eliminando…» y se cierra al terminar (contrato); en el fallo, el diálogo se cierra y el foco vuelve a «Eliminar» de la tarea (contrato) | Visible (ya decidido en el contrato) | Mantener |
| 6 | La prueba del aviso de AC-12 mide con el reloj detenido y luego lo suelta (`page.clock.resume()`) para que axe pueda correr; hay una ventana real de 8 s para axe antes de que el aviso venza | Interna | Mantener; si en CI resultara inestable, pasar a analizar solo el aviso con `include` de axe |
| 7 | AC-03 compara la tarjeta recuperada línea por línea (`visibleLines` con fechas y «Duró …») contra la de antes de eliminar; las horas de las completadas se fijan en la base (`task.started_at`, `task.completed_at`), no se leen del servidor | Interna | Mantener |
| 8 | El contrato dice que otras tareas no se mueven; el orden esperado se lee de la pantalla antes de eliminar y no se supone (más reciente primero) | Interna | Mantener |
| 9 | Una respuesta 404 o un 200 sin tarea al eliminar da el aviso «No se pudo eliminar la tarea.» sin reintentar (contrato de `runTaskAction`); lo escribí como AC-07 aunque la historia solo habla de «los tres intentos fallan» | Visible (qué lee el dueño si el servidor responde mal) | Mantener, o quitar esas dos pruebas si se prefiere no fijarlo |
