# TASK-002 — La sección «Etiquetas»: crear una etiqueta con un color y ver la lista

- **Historia:** US-018
- **Track:** T2
- **Estado:** Ready
- **Agente asignado:** programmer
- **Nivel de modelo:** claude:sonnet — solo Claude, por decisión del humano (D-05)
- **Datos que ve el rol:** solo código
- **Riesgo:** Bajo
- **Depende de:** TASK-001 (contract)
- **Ciclos FAIL acumulados:** 0 / 3

## Objetivo y resultado esperado
Con la sesión iniciada, debajo de las tareas se ve la sección «Etiquetas»: el dueño crea etiquetas con nombre y color y las ve como píldoras, en orden alfabético.

## Alcance
El cliente de `GET`/`POST /api/labels`, las reglas del nombre y el orden, la sección con su formulario y su lista, los textos, los estilos, y montarla en `App`.

## Fuera de alcance
- El servidor (TASK-001): se programa contra el contrato de `specs/US-018/plan.md`.
- Las etiquetas en la tarjeta de una tarea (US-019), editar o eliminar (US-020, US-021).
- Conservar el nombre escrito tras perder la sesión (D-08), la barra de navegación, el modo oscuro.

## Criterios que pone en verde
Es la última tarea: la CI ejecuta el elemento completo (AC-01 a AC-11).

## Contexto técnico
Contrato y decisiones: `specs/US-018/plan.md` y `specs/US-018/US-018.md`. `DESIGN.md` (paleta de etiquetas y píldoras). Es el mismo corte que `TaskPanel`/`NewTaskForm`/`listTasks`/`addTask` (US-004, US-005): se copia su forma (carga con reintento, envío protegido contra doble clic, región viva única, `onSessionLost`).

## Superficie de cambio
Publicada en `specs/US-018/TASK-002.scope`.

## Restricciones y permisos
Sin dependencias nuevas.

## Nota de diseño

### Piezas
| Pieza | Nueva o existente | Responsabilidad (una) |
|---|---|---|
| `api/label.ts`, `Label`, `LabelColor`, `LABEL_COLORS`, `isLabel` | Nueva | La forma de una etiqueta de la API. `LABEL_COLORS` = las 8 claves en el orden de la paleta (`as const`); `isLabel` exige `id` entero, `name` cadena y `color` una de las claves |
| `api/listLabels.ts` | Nueva | `listLabels(): Promise<{kind:'ok', labels} \| {kind:'unauthorized'} \| {kind:'failed'}>`, como `listTasks` |
| `api/createLabel.ts` | Nueva | `createLabel(name, color)`: 201 válido → `created`; 401 → `unauthorized`; 400 `validation_failed` con `fields.name === 'taken'` → `taken`; cualquier otra cosa → `failed` |
| `labelRules.ts` | Nueva | `checkLabelName(name): 'required' \| 'length' \| null` (como `checkTaskText`, máximo 30) y `sortLabels(labels)`: copia ordenada con `Intl.Collator('es', { sensitivity: 'base' })` y, a igualdad, por `id` |
| `i18n/es/labels.ts` y `i18n/es.ts` | Nueva / existente | Los textos del contrato y los nombres de los colores (`labelColorNames: Record<LabelColor, string>`). Claves que no choquen con otros catálogos (`es.test.ts`); «Reintentar» es `texts.retry` |
| `LabelPanel.tsx` | Nueva | La sección: encabezado, carga con reintento, lista vacía y lista ordenada. Recibe `onSessionLost` |
| `NewLabelForm.tsx` | Nueva | Campo, grupo de colores, botón, mensajes y aviso. Avisa con `onCreated(label)` y `onSessionLost()` |
| `styles/labels.css` y `styles.css` | Nueva / existente | Lo de «Estilos» |
| `App.tsx` | Existente | `{signedIn && <LabelPanel onSessionLost={showSignIn} />}` después de `TaskPanel` |

**`LabelPanel`.** Estados `loading | loaded | failed | retrying`, la misma tabla que `TaskPanel`, y las creadas mientras cargaba se conservan (`mergeLoaded` por `id`). Lo que se muestra es `sortLabels(labels)`. `<section aria-labelledby="labels-heading" className="labels">`; el `<h2>` con `tabIndex={-1}` recibe el foco tras un reintento correcto.

**`NewLabelForm`.** Estado `name`, `color` (`'tomato'` al empezar y tras crear), `error: 'required' | 'length' | 'taken' | null`, `failed`, `announced`, `sending` y `submitting` (ref). Al enviar: limpia error, aviso y anuncio; `checkLabelName` → error y foco al campo; si no, `createLabel`. `created` → `onCreated`, nombre vacío, `color = 'tomato'`, anuncio y foco al campo. `taken` → error `taken` y foco al campo, el nombre sigue. `unauthorized` → `onSessionLost`. `failed` → aviso, nombre y color siguen. Mientras envía, el campo es `readOnly` y un segundo envío no hace nada.

**Colores.** `<fieldset className="color-options"><legend>Color</legend>` y por clave un `<label className="color-option">` que envuelve `<input type="radio" name="label-color" value={clave}>`, el punto (`<span className="label-dot" aria-hidden="true">`) y el nombre visible. El círculo del radio se oculta visualmente con la técnica de `visually-hidden` (no `display:none`, para que siga en el orden del teclado y en el árbol de accesibilidad); la marca de elegido es un borde de 2 px en `--ink` más el nombre en 600, no solo el color. Foco visible con el anillo de `--action` (`:focus-visible` del input sobre su `label`, con `:has()`).

### Patrón (nivel 2)
- **Ninguno.** Las mismas piezas que las tareas. Sin componente de lista genérico: dos usos con reglas distintas.

### Lo que no se hace
- Sin comprobar repetidos en la web: decide el servidor (`taken`).
- Sin `maxLength` en el campo (AC-05).
- Sin ordenar en el servidor ni guardar el orden.
- Sin colores en `--action`: los de la paleta viven solo en las píldoras y en el selector (`DESIGN.md`).
- Sin conservar el borrador al perder la sesión (D-08): el estado del formulario es local.

### Estilos
- Variables de color por clave en `.label-pill[data-color=…]` y `.color-option` (o una regla por clave): `--label-color` con el hex de `DESIGN.md`. El fondo de la píldora es el 12 % de ese color (`color-mix(in srgb, var(--label-color) 12%, var(--surface))`), el nombre en `--ink`, el punto de 10 px en `--label-color`.
- `.label-list`: `flex-wrap: wrap`, `gap: 8px`, sin viñetas. `.label-pill`: `inline-flex`, `gap: 6px`, `padding: 4px 12px`, radio completo, 14 px, `overflow-wrap: anywhere` para un nombre de 30 letras a 360 px.
- `.color-options`: sin borde de `fieldset` por defecto, `flex-wrap: wrap`, `gap: 8px`; cada `.color-option` con objetivo táctil de 44 px de alto como mínimo (WCAG 2.5.8).
- La sección usa `.tasks` como referencia de ancho (máximo 640 px); `card form` para el formulario.

### Pruebas que la tarea obliga a cambiar
| Prueba | Por qué cambia / por qué no | En la superficie |
|---|---|---|
| `src/web/src/App.test.tsx` | `stubServer` rechaza rutas no simuladas: con la sesión iniciada, `GET /api/labels` caería en «Ruta no simulada». Sumar la ruta (por defecto `{"labels":[]}`), y las pruebas que comparan la lista exacta de llamadas (`fetchMock.mock.calls`) la incluyen o filtran por URL | Sí |
| `src/web/src/test/responses.ts` | Constructores de etiquetas de prueba (`apiLabel`, `createdLabel`) | Sí |
| `src/web/src/i18n/es.test.ts` | Solo si recorre una lista fija de catálogos: sumar el nuevo | Sí |
| `TaskPanel.test.tsx`, `NewTaskForm.test.tsx` | No cambian | No |
| `tests/acceptance/tests/us-00*.spec.ts` y demás | QA ya las acotó en el PR de la historia | No (protegida) |

### Nivel 1 donde no es obvio
Solo `labelRules.ts` conoce el máximo de 30 y el `Collator`; solo `api/label.ts` conoce las claves de color; los nombres visibles, solo `i18n/es/labels.ts`. La web nunca normaliza el nombre que envía: manda lo escrito y muestra lo que devuelve el 201.

### Bordes de la API (lo que la web hace con cada respuesta)
| Respuesta | Resultado |
|---|---|
| `GET` 200 con etiquetas válidas | `ok`; una sola inválida → `failed` |
| `POST` 201 válido | `created` con lo que devolvió el servidor (nombre normalizado) |
| `POST` 400 `fields.name = taken` | `taken` |
| `POST` 400 de otra forma, 503, 500, red caída, cuerpo que no es JSON | `failed` |
| 401 en cualquiera | `unauthorized` |

### Comportamiento dinámico de la interfaz
| Estado o acción | Lista | «No hay etiquetas.» | Aviso / mensaje | Foco | Anuncio |
|---|---|---|---|---|---|
| Cargando | Solo las creadas entretanto | No | — | — | — |
| Cargó sin etiquetas | No | Sí | — | — | — |
| Cargó con etiquetas | Ordenada | No | — | — | — |
| Falló / reintentando | Solo las creadas | No | «No se pudieron cargar las etiquetas.» (solo `failed`) + «Reintentar» | — | — |
| «Reintentar» carga bien | Todas | Según haya | Desaparece | Encabezado «Etiquetas» | — |
| Crear bien | La nueva en su lugar | Desaparece | Se limpian | Campo (vacío), Tomate marcado | «Etiqueta creada» |
| Nombre vacío / largo | Igual | Igual | Mensaje del campo | Campo | — |
| `taken` | Igual | Igual | «Ya hay una etiqueta con ese nombre.» | Campo | — |
| `failed` | Igual | Igual | «No se pudo crear la etiqueta. Intentar de nuevo.» | Sin cambio | — |
| `unauthorized` (carga o creación) | — | — | — | Lo que haga `App` (inicio de sesión) | — |
| Doble clic en «Crear etiqueta» | Una sola | — | — | — | Una vez |

### Casos que cubren las pruebas técnicas
- **`isLabel`:** cada clave vale; otra cadena, mayúsculas, ausente, `id` no entero, `name` no cadena → no.
- **`listLabels` y `createLabel`:** cada fila de la tabla de bordes; `createLabel` envía `{name, color}` tal cual, con `credentials: 'same-origin'`.
- **`checkLabelName`:** `''`, `'   '` → `required`; 30 y 31 puntos de código (también emoji); blancos de los extremos no cuentan.
- **`sortLabels`:** el orden de AC-03 desde varias entradas desordenadas; «Café» y «Cafe» quedan juntas por `id`; no muta la entrada.
- **`LabelPanel` y `NewLabelForm`:** cada fila de la tabla de comportamiento; los 8 radios con su nombre accesible y Tomate marcado; el color elegido viaja en el `POST`.
- **`App`:** sin sesión no se piden etiquetas; con sesión, la sección aparece; un 401 de etiquetas vuelve al inicio de sesión.

### ¿Cambia el catálogo de diseño?
Sí, al cierre: píldora de etiqueta y selector de color, `sortLabels` con `Intl.Collator`, nombres de color en i18n.

## Comandos exactos de validación
```
npm --prefix src/web test -- --run src/LabelPanel.test.tsx
npm --prefix src/web test -- --run src/NewLabelForm.test.tsx
npm --prefix src/web test -- --run src/App.test.tsx
bash .claude/scripts/aes-lock.sh servers -- npm --prefix tests/acceptance test -- --grep "@US-018(?![\w-])"
bash .claude/scripts/aes-lock.sh servers -- npm --prefix tests/acceptance test -- --grep "@US-00[1-5](?![\w-])|@US-02[56](?![\w-])"
bash ci/validate.sh
```

## Presupuesto
- **Production budget:** 290
- **Test budget:** 420
