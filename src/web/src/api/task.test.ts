import { describe, expect, it } from 'vitest';
import { isTask } from './task';

const VALID_DATE = '2026-12-08T19:44:05.123Z';
const STARTED_DATE = '2026-12-09T14:57:10.456Z';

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

const isReadable = (value: unknown) =>
  typeof value === 'string' && !Number.isNaN(Date.parse(value));

describe('isTask', () => {
  it('una tarea con id entero, texto, fecha ISO y startedAt nulo es válida', () => {
    expect(isTask({ id: 1, text: 'a', createdAt: VALID_DATE, startedAt: null })).toBe(true);
  });

  it('una tarea con startedAt ISO es válida', () => {
    expect(isTask({ id: 1, text: 'a', createdAt: VALID_DATE, startedAt: STARTED_DATE })).toBe(true);
  });

  it.each([
    ['ausente', undefined],
    ['null', null],
    ['un número', 1765223045123],
    ['vacía', ''],
    ['una palabra', 'ayer'],
    ['un mes y un día imposibles', '2026-13-40T00:00:00.000Z'],
  ])('con la fecha %s no es válida', (_name, createdAt) => {
    expect(isTask({ id: 1, text: 'a', createdAt, startedAt: null })).toBe(false);
  });

  it.each([
    ['ausente', undefined],
    ['un número', 1765223045123],
    ['vacía', ''],
    ['una palabra', 'ayer'],
  ])('con el startedAt %s no es válida', (_name, startedAt) => {
    expect(isTask({ id: 1, text: 'a', createdAt: VALID_DATE, startedAt })).toBe(false);
  });

  it('propiedad: con id y texto válidos, vale si y solo si createdAt se lee como fecha y startedAt es nulo o se lee como fecha', () => {
    for (const createdAt of dates) {
      for (const startedAt of dates) {
        const valid = isReadable(createdAt) && (startedAt === null || isReadable(startedAt));

        expect(
          isTask({ id: 1, text: 'a', createdAt, startedAt }),
          `${String(createdAt)} / ${String(startedAt)}`,
        ).toBe(valid);
      }
    }
  });

  it.each([
    ['sin id', { text: 'a', createdAt: VALID_DATE, startedAt: null }],
    ['un id que no es entero', { id: 1.5, text: 'a', createdAt: VALID_DATE, startedAt: null }],
    ['un texto que no es cadena', { id: 1, text: 1, createdAt: VALID_DATE, startedAt: null }],
    ['null', null],
    ['una cadena', 'tarea'],
  ])('%s no es una tarea', (_name, value) => {
    expect(isTask(value)).toBe(false);
  });
});
