import { describe, expect, it } from 'vitest';
import { isTask } from './task';

const VALID_DATE = '2026-12-08T19:44:05.123Z';

describe('isTask', () => {
  it('una tarea con id entero, texto y fecha ISO es válida', () => {
    expect(isTask({ id: 1, text: 'a', createdAt: VALID_DATE })).toBe(true);
  });

  it.each([
    ['ausente', undefined],
    ['null', null],
    ['un número', 1765223045123],
    ['vacía', ''],
    ['una palabra', 'ayer'],
    ['un mes y un día imposibles', '2026-13-40T00:00:00.000Z'],
  ])('con la fecha %s no es válida', (_name, createdAt) => {
    expect(isTask({ id: 1, text: 'a', createdAt })).toBe(false);
  });

  it('propiedad: con id y texto válidos, vale si y solo si la fecha es una cadena que se lee como fecha', () => {
    const dates: unknown[] = [
      VALID_DATE,
      '2001-02-03T04:05:06.789Z',
      '1970-01-01T00:00:00.000Z',
      undefined,
      null,
      0,
      true,
      {},
      [],
      '',
      ' ',
      'ayer',
      'NaN',
      '2026-13-40T00:00:00.000Z',
      '2026-02-30T25:61:61.000Z',
    ];

    for (const createdAt of dates) {
      const readable = typeof createdAt === 'string' && !Number.isNaN(Date.parse(createdAt));

      expect(isTask({ id: 1, text: 'a', createdAt }), String(createdAt)).toBe(readable);
    }
  });

  it.each([
    ['sin id', { text: 'a', createdAt: VALID_DATE }],
    ['un id que no es entero', { id: 1.5, text: 'a', createdAt: VALID_DATE }],
    ['un texto que no es cadena', { id: 1, text: 1, createdAt: VALID_DATE }],
    ['null', null],
    ['una cadena', 'tarea'],
  ])('%s no es una tarea', (_name, value) => {
    expect(isTask(value)).toBe(false);
  });
});
