export type TaskTextError = 'required' | 'length';

const TASK_MAX_LENGTH = 500;

/**
 * La regla del servidor sobre el texto sin los blancos de los extremos: vacío es `required`;
 * más de 500 puntos de código Unicode es `length`; si no, `null`.
 */
export function checkTaskText(text: string): TaskTextError | null {
  const trimmed = text.trim();

  if (trimmed === '') {
    return 'required';
  }

  return [...trimmed].length > TASK_MAX_LENGTH ? 'length' : null;
}
