# TASK-003 — La sección «Etiquetas»: crear una etiqueta con un color y ver la lista

- **Historia:** US-018
- **Track:** T2
- **Estado:** Ready
- **Agente asignado:** programmer
- **Nivel de modelo:** claude:sonnet — solo Claude, por decisión del humano (D-05)
- **Datos que ve el rol:** solo código
- **Riesgo:** Bajo
- **Depende de:** TASK-002
- **Ciclos FAIL acumulados:** 0 / 3

## Objetivo y resultado esperado
Con la sesión iniciada, debajo de las tareas se ve la sección «Etiquetas»: el dueño crea etiquetas con nombre y color y las ve como píldoras, en orden alfabético.

**Historial:** sale de partir la TASK-002 original por capa (2026-12-09, presupuesto excedido). Usa lo que entrega TASK-002 (`api/label.ts`, `listLabels`, `createLabel`, `labelRules`, `i18n/es/labels.ts`, `test/responses.ts`) sin cambiarlo.

## Alcance
`LabelPanel`, `NewLabelForm`, los estilos y montar la sección en `App`.

## Fuera de alcance
- El servidor (TASK-001) y el cliente, las reglas y los textos (TASK-002).
- Las etiquetas en la tarjeta de una tarea (US-019), editar o eliminar (US-020, US-021).
- Conservar el nombre escrito tras perder la sesión (D-08), la barra de navegación, el modo oscuro.

## Criterios que pone en verde
Es la última tarea: la CI ejecuta el elemento completo (AC-01 a AC-11).

## Contexto técnico
Contrato y decisiones: `specs/US-018/plan.md` y `specs/US-018/US-018.md`. `DESIGN.md` (paleta de etiquetas y píldoras). Es el mismo corte que `TaskPanel`/`NewTaskForm` (US-004, US-005): se copia su forma (carga con reintento, envío protegido contra doble clic, región viva única, `onSessionLost`).

## Superficie de cambio
Publicada en `specs/US-018/TASK-003.scope`.

## Restricciones y permisos
Sin dependencias nuevas.

## Nota de diseño

### Piezas
| Pieza | Nueva o existente | Responsabilidad (una) |
|---|---|---|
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
- Sin `maxLength` en el campo (AC-05).
- Sin colores en `--action`: los de la paleta viven solo en las píldoras y en el selector (`DESIGN.md`).
- Sin conservar el borrador al perder la sesión (D-08): el estado del formulario es local.
- Sin cambiar las piezas de TASK-002.

### Estilos
- Variables de color por clave en `.label-pill[data-color=…]` y `.color-option`: `--label-color` con el hex de `DESIGN.md`. El fondo de la píldora es el 12 % de ese color (`color-mix(in srgb, var(--label-color) 12%, var(--surface))`), el nombre en `--ink`, el punto de 10 px en `--label-color`.
- `.label-list`: `flex-wrap: wrap`, `gap: 8px`, sin viñetas. `.label-pill`: `inline-flex`, `gap: 6px`, `padding: 4px 12px`, radio completo, 14 px, `overflow-wrap: anywhere` para un nombre de 30 letras a 360 px.
- `.color-options`: sin borde de `fieldset` por defecto, `flex-wrap: wrap`, `gap: 8px`; cada `.color-option` con objetivo táctil de 44 px de alto como mínimo (WCAG 2.5.8).
- La sección, como `.tasks`, de 640 px como máximo; `card form` para el formulario.

### Pruebas que la tarea obliga a cambiar
| Prueba | Por qué cambia / por qué no | En la superficie |
|---|---|---|
| `src/web/src/App.test.tsx` | `stubServer` rechaza rutas no simuladas: con la sesión iniciada, `GET /api/labels` caería en «Ruta no simulada». Sumar la ruta (por defecto `{"labels":[]}`), y las pruebas que comparan la lista exacta de llamadas (`fetchMock.mock.calls`) la incluyen o filtran por URL | Sí |
| `TaskPanel.test.tsx`, `NewTaskForm.test.tsx` | No cambian | No |
| `tests/acceptance/tests/us-00*.spec.ts` y demás | QA ya las acotó en el PR de la historia | No (protegida) |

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
- **`LabelPanel` y `NewLabelForm`:** cada fila de la tabla de comportamiento; los 8 radios con su nombre accesible y Tomate marcado; el color elegido viaja en el `POST`.
- **`App`:** sin sesión no se piden etiquetas; con sesión, la sección aparece; un 401 de etiquetas vuelve al inicio de sesión.

### ¿Cambia el catálogo de diseño?
Sí, al cierre: píldora de etiqueta y selector de color.

## Comandos exactos de validación
```
npm --prefix src/web test -- --run src/LabelPanel.test.tsx src/NewLabelForm.test.tsx src/App.test.tsx
bash .claude/scripts/aes-lock.sh servers -- npm --prefix tests/acceptance test -- --grep "@US-018(?![\w-])"
bash .claude/scripts/aes-lock.sh servers -- npm --prefix tests/acceptance test -- --grep "@US-00[1-5](?![\w-])|@US-02[56](?![\w-])"
bash ci/validate.sh
```

## Presupuesto
- **Production budget:** 320 (por encima del orientativo de 300: el formulario con el selector de color y sus estilos no se parten sin dejar una pieza sin uso)
- **Test budget:** 650
