export const LABEL_COLORS = [
  'tomato',
  'amber',
  'olive',
  'teal',
  'blue',
  'violet',
  'pink',
  'slate',
] as const;

export type LabelColor = (typeof LABEL_COLORS)[number];

export type Label = { id: number; name: string; color: LabelColor };

function isLabelColor(value: unknown): value is LabelColor {
  return LABEL_COLORS.some((color) => color === value);
}

/**
 * La forma de una etiqueta en la API: `id` entero, `name` cadena y `color` una de las claves de
 * la paleta, exactas.
 */
export function isLabel(value: unknown): value is Label {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const { id, name, color } = value as Record<string, unknown>;

  return (
    typeof id === 'number' &&
    Number.isInteger(id) &&
    typeof name === 'string' &&
    isLabelColor(color)
  );
}
