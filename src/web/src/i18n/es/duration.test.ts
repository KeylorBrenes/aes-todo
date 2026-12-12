import { describe, expect, it } from 'vitest';
import { formatDuration } from './duration';
import { tasksTexts } from './tasks';

const SECONDS = { d: 86_400, h: 3_600, min: 60, s: 1 };
const ORDER = ['d', 'h', 'min', 's'];

describe('formatDuration', () => {
  it.each([
    [0, '0 s'],
    [999, '0 s'],
    [1_000, '1 s'],
    [59_999, '59 s'],
    [60_000, '1 min'],
    [3_605_000, '1 h 5 s'],
    [86_405_000, '1 d 5 s'],
    [93_784_000, '1 d 2 h 3 min 4 s'],
    [4_625_000, '1 h 17 min 5 s'],
    [-1, '0 s'],
    [Number.NaN, '0 s'],
    [Number.POSITIVE_INFINITY, '0 s'],
  ])('%s ms es «%s»', (milliseconds, expected) => {
    expect(formatDuration(milliseconds)).toBe(expected);
  });

  it('propiedad: las unidades suman los segundos enteros, sin ceros y de mayor a menor', () => {
    for (let index = 0; index < 600; index += 1) {
      const milliseconds = Math.floor(index ** 3.2 * 1_000 + ((index * 7919) % 1_000));
      const text = formatDuration(milliseconds);
      const parts = text.split(' ');
      const pairs: Array<[number, string]> = [];

      for (let at = 0; at < parts.length; at += 2) {
        pairs.push([Number(parts[at]), parts[at + 1] ?? '']);
      }

      const total = pairs.reduce(
        (sum, [amount, unit]) => sum + amount * SECONDS[unit as keyof typeof SECONDS],
        0,
      );
      const positions = pairs.map(([, unit]) => ORDER.indexOf(unit));

      expect(total, text).toBe(text === '0 s' ? 0 : Math.floor(milliseconds / 1000));
      expect(
        positions.every((position) => position >= 0),
        text,
      ).toBe(true);
      expect(
        positions.every((position, at) => at === 0 || position > (positions[at - 1] ?? -1)),
        text,
      ).toBe(true);
      expect(
        pairs.every(([amount]) => Number.isInteger(amount) && (amount > 0 || text === '0 s')),
        text,
      ).toBe(true);
    }
  });
});

describe('taskDuration', () => {
  it('resta dos fechas ISO de zonas distintas', () => {
    expect(
      tasksTexts.taskDuration('2026-12-09T14:00:00.000Z', '2026-12-09T17:17:05.900+02:00'),
    ).toBe('Duró 1 h 17 min 5 s');
  });
});
