import { describe, expect, it } from 'vitest';
import { isTask } from './task';

const VALID_DATE = '2026-12-08T19:44:05.123Z';
const STARTED_DATE = '2026-12-09T14:57:10.456Z';
const COMPLETED_DATE = '2026-12-09T16:15:02.789Z';
const DELETED_DATE = '2026-12-10T09:30:00.000Z';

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
    expect(
      isTask({
        id: 1,
        text: 'a',
        createdAt: VALID_DATE,
        startedAt: null,
        completedAt: null,
        deletedAt: null,
      }),
    ).toBe(true);
  });

  it('una tarea con startedAt ISO es válida', () => {
    expect(
      isTask({
        id: 1,
        text: 'a',
        createdAt: VALID_DATE,
        startedAt: STARTED_DATE,
        completedAt: null,
        deletedAt: null,
      }),
    ).toBe(true);
  });

  it.each([
    ['ausente', undefined],
    ['null', null],
    ['un número', 1765223045123],
    ['vacía', ''],
    ['una palabra', 'ayer'],
    ['un mes y un día imposibles', '2026-13-40T00:00:00.000Z'],
  ])('con la fecha %s no es válida', (_name, createdAt) => {
    expect(
      isTask({ id: 1, text: 'a', createdAt, startedAt: null, completedAt: null, deletedAt: null }),
    ).toBe(false);
  });

  it.each([
    ['ausente', undefined],
    ['un número', 1765223045123],
    ['vacía', ''],
    ['una palabra', 'ayer'],
  ])('con el startedAt %s no es válida', (_name, startedAt) => {
    expect(
      isTask({
        id: 1,
        text: 'a',
        createdAt: VALID_DATE,
        startedAt,
        completedAt: null,
        deletedAt: null,
      }),
    ).toBe(false);
  });

  it('una tarea con completedAt ISO es válida', () => {
    expect(
      isTask({
        id: 1,
        text: 'a',
        createdAt: VALID_DATE,
        startedAt: STARTED_DATE,
        completedAt: COMPLETED_DATE,
        deletedAt: null,
      }),
    ).toBe(true);
  });

  it.each([
    ['ausente', undefined],
    ['un número', 1765223045123],
    ['vacía', ''],
    ['una palabra', 'ayer'],
  ])('con el completedAt %s no es válida', (_name, completedAt) => {
    expect(
      isTask({
        id: 1,
        text: 'a',
        createdAt: VALID_DATE,
        startedAt: null,
        completedAt,
        deletedAt: null,
      }),
    ).toBe(false);
  });

  it('una tarea con deletedAt ISO es válida', () => {
    expect(
      isTask({
        id: 1,
        text: 'a',
        createdAt: VALID_DATE,
        startedAt: null,
        completedAt: null,
        deletedAt: DELETED_DATE,
      }),
    ).toBe(true);
  });

  it.each([
    ['ausente', undefined],
    ['un número', 1765223045123],
    ['vacía', ''],
    ['una palabra', 'ayer'],
  ])('con el deletedAt %s no es válida', (_name, deletedAt) => {
    expect(
      isTask({
        id: 1,
        text: 'a',
        createdAt: VALID_DATE,
        startedAt: null,
        completedAt: null,
        deletedAt,
      }),
    ).toBe(false);
  });

  it('propiedad: con id y texto válidos, deletedAt vale si y solo si es nulo o se lee como fecha', () => {
    for (const deletedAt of dates) {
      expect(
        isTask({
          id: 1,
          text: 'a',
          createdAt: VALID_DATE,
          startedAt: null,
          completedAt: null,
          deletedAt,
        }),
        String(deletedAt),
      ).toBe(deletedAt === null || isReadable(deletedAt));
    }
  });

  it('propiedad: con id y texto válidos, vale si y solo si createdAt se lee como fecha y startedAt y completedAt son nulos o se leen como fecha', () => {
    for (const createdAt of dates) {
      for (const startedAt of dates) {
        for (const completedAt of dates) {
          const valid =
            isReadable(createdAt) &&
            (startedAt === null || isReadable(startedAt)) &&
            (completedAt === null || isReadable(completedAt));

          expect(
            isTask({ id: 1, text: 'a', createdAt, startedAt, completedAt, deletedAt: null }),
            `${String(createdAt)} / ${String(startedAt)} / ${String(completedAt)}`,
          ).toBe(valid);
        }
      }
    }
  });

  it.each([
    [
      'sin id',
      { text: 'a', createdAt: VALID_DATE, startedAt: null, completedAt: null, deletedAt: null },
    ],
    [
      'un id que no es entero',
      {
        id: 1.5,
        text: 'a',
        createdAt: VALID_DATE,
        startedAt: null,
        completedAt: null,
        deletedAt: null,
      },
    ],
    [
      'un texto que no es cadena',
      {
        id: 1,
        text: 1,
        createdAt: VALID_DATE,
        startedAt: null,
        completedAt: null,
        deletedAt: null,
      },
    ],
    ['null', null],
    ['una cadena', 'tarea'],
  ])('%s no es una tarea', (_name, value) => {
    expect(isTask(value)).toBe(false);
  });
});
