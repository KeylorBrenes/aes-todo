export type TaskTextError = 'required' | 'length';

const TASK_MAX_LENGTH = 500;

const WHITE_SPACE = /^\p{White_Space}$/u;

/**
 * La normalización del servidor (`TaskText::parse`): los saltos `\r\n` y `\r` pasan a `\n` y se
 * quitan los blancos Unicode (`\p{White_Space}`, la regla de `char::is_whitespace` de Rust) de los
 * extremos. `String.prototype.trim` no sirve: difiere en U+FEFF y U+0085.
 */
export function normalizeTaskText(text: string): string {
  const characters = [...text.replace(/\r\n?/g, '\n')];
  let start = 0;
  let end = characters.length;

  while (start < end && WHITE_SPACE.test(characters[start] as string)) {
    start += 1;
  }

  while (end > start && WHITE_SPACE.test(characters[end - 1] as string)) {
    end -= 1;
  }

  return characters.slice(start, end).join('');
}

/**
 * La regla del servidor sobre el texto normalizado: vacío es `required`; más de 500 puntos de
 * código Unicode es `length`; si no, `null`.
 */
export function checkTaskText(text: string): TaskTextError | null {
  const normalized = normalizeTaskText(text);

  if (normalized === '') {
    return 'required';
  }

  return [...normalized].length > TASK_MAX_LENGTH ? 'length' : null;
}
