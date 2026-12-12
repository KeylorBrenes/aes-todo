import type { Label } from './api/label';

export type LabelNameError = 'required' | 'length';

const LABEL_NAME_MAX_LENGTH = 30;

const nameCollator = new Intl.Collator('es', { sensitivity: 'base' });

/**
 * La regla del servidor sobre el nombre sin los blancos de los extremos: vacío es `required`;
 * más de 30 puntos de código Unicode es `length`; si no, `null`. Que esté repetido lo decide
 * el servidor.
 */
export function checkLabelName(name: string): LabelNameError | null {
  const trimmed = name.trim();

  if (trimmed === '') {
    return 'required';
  }

  return [...trimmed].length > LABEL_NAME_MAX_LENGTH ? 'length' : null;
}

/**
 * Una copia ordenada alfabéticamente en español, sin distinguir mayúsculas ni acentos (la «ñ»
 * va entre la «n» y la «o»); a igualdad, la de menor `id` primero.
 */
export function sortLabels(labels: readonly Label[]): Label[] {
  return [...labels].sort(
    (left, right) => nameCollator.compare(left.name, right.name) || left.id - right.id,
  );
}
