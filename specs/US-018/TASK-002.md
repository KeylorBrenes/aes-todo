# TASK-002 — La web sabe pedir y crear etiquetas, validar el nombre y ordenarlas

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
El cliente de `GET`/`POST /api/labels`, las reglas del nombre y del orden, y los textos de la sección, con sus pruebas técnicas. Todavía no se ve nada nuevo en pantalla: la sección es TASK-003.

**Historial:** el 2026-12-09 la TASK-002 original (toda la web) pasó de su presupuesto (455 líneas de 290). Se partió por capa en esta tarea y TASK-003 (04 §3).

## Alcance
`api/label.ts`, `api/listLabels.ts`, `api/createLabel.ts`, `labelRules.ts`, `i18n/es/labels.ts`, `i18n/es.ts` y los constructores de prueba de `test/responses.ts`.

## Fuera de alcance
- El servidor (TASK-001): se programa contra el contrato de `specs/US-018/plan.md`.
- `LabelPanel`, `NewLabelForm`, estilos y `App` (TASK-003).
- Las etiquetas en la tarjeta de una tarea (US-019), editar o eliminar (US-020, US-021).

## Criterios que pone en verde
`none` (`TASK-002.criteria`): las pruebas técnicas de esta nota.

## Contexto técnico
Contrato y decisiones: `specs/US-018/plan.md` y `specs/US-018/US-018.md`. Es el mismo corte que `listTasks`/`addTask`/`taskRules` (US-004, US-005): se copia su forma.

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
| `i18n/es/labels.ts` y `i18n/es.ts` | Nueva / existente | Los textos del contrato de pantalla de `plan.md` y los nombres de los colores (`labelColorNames: Record<LabelColor, string>`: Tomate, Ámbar, Oliva, Verde azulado, Azul, Violeta, Rosa, Pizarra). Claves que no choquen con otros catálogos (`es.test.ts`); «Reintentar» es `texts.retry` |
| `test/responses.ts` | Existente | Constructores de etiquetas de prueba (`apiLabel`, `createdLabel`) para esta tarea y TASK-003 |

### Patrón (nivel 2)
- **Ninguno.** Las mismas piezas que las tareas.

### Lo que no se hace
- Sin comprobar repetidos en la web: decide el servidor (`taken`).
- Sin ordenar en el servidor ni guardar el orden.
- La web nunca normaliza el nombre que envía: manda lo escrito.

### Pruebas que la tarea obliga a cambiar
| Prueba | Por qué cambia / por qué no | En la superficie |
|---|---|---|
| `src/web/src/i18n/es.test.ts` | Solo si recorre una lista fija de catálogos (hoy recorre `catalogs`: no cambia) | Sí |
| Las demás | No cambian | No |

### Nivel 1 donde no es obvio
Solo `labelRules.ts` conoce el máximo de 30 y el `Collator`; solo `api/label.ts` conoce las claves de color; los nombres visibles, solo `i18n/es/labels.ts`.

### Bordes de la API (lo que la web hace con cada respuesta)
| Respuesta | Resultado |
|---|---|
| `GET` 200 con etiquetas válidas | `ok`; una sola inválida → `failed` |
| `POST` 201 válido | `created` con lo que devolvió el servidor (nombre normalizado) |
| `POST` 400 `fields.name = taken` | `taken` |
| `POST` 400 de otra forma, 503, 500, red caída, cuerpo que no es JSON | `failed` |
| 401 en cualquiera | `unauthorized` |

### Casos que cubren las pruebas técnicas
- **`isLabel`:** cada clave vale; otra cadena, mayúsculas, ausente, `id` no entero, `name` no cadena → no.
- **`listLabels` y `createLabel`:** cada fila de la tabla de bordes; `createLabel` envía `{name, color}` tal cual, con `credentials: 'same-origin'`.
- **`checkLabelName`:** `''`, `'   '` → `required`; 30 y 31 puntos de código (también emoji); blancos de los extremos no cuentan.
- **`sortLabels`:** el orden de AC-03 desde varias entradas desordenadas; la «ñ» entre la «n» y la «o»; «Café» y «Cafe» juntas por `id`, la más antigua primero (D-09); no muta la entrada.

### ¿Cambia el catálogo de diseño?
Sí, al cierre: `sortLabels` con `Intl.Collator`, nombres de color en i18n.

## Comandos exactos de validación
```
npm --prefix src/web test -- --run src/api/label.test.ts src/api/listLabels.test.ts src/api/createLabel.test.ts
npm --prefix src/web test -- --run src/labelRules.test.ts src/i18n/es.test.ts
bash ci/validate.sh
```

## Presupuesto
- **Production budget:** 150
- **Test budget:** 400
