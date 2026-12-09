import { describe, expect, it } from 'vitest';
import { isLabel, LABEL_COLORS } from './label';

describe('LABEL_COLORS', () => {
  it('son las 8 claves de la paleta, en su orden', () => {
    expect(LABEL_COLORS).toEqual([
      'tomato',
      'amber',
      'olive',
      'teal',
      'blue',
      'violet',
      'pink',
      'slate',
    ]);
  });
});

describe('isLabel', () => {
  it.each(LABEL_COLORS)('una etiqueta con el color %s es válida', (color) => {
    expect(isLabel({ id: 1, name: 'Casa', color })).toBe(true);
  });

  it.each([
    ['otra cadena', 'red'],
    ['mayúsculas', 'Tomato'],
    ['con blancos', ' tomato'],
    ['vacío', ''],
    ['un número', 1],
    ['null', null],
    ['ausente', undefined],
  ])('con el color %s no es válida', (_name, color) => {
    expect(isLabel({ id: 1, name: 'Casa', color })).toBe(false);
  });

  it.each([
    ['sin id', { name: 'Casa', color: 'tomato' }],
    ['un id que no es entero', { id: 1.5, name: 'Casa', color: 'tomato' }],
    ['un id que es cadena', { id: '1', name: 'Casa', color: 'tomato' }],
    ['un nombre que no es cadena', { id: 1, name: 3, color: 'tomato' }],
    ['sin nombre', { id: 1, color: 'tomato' }],
    ['null', null],
    ['una cadena', 'Casa'],
  ])('%s no es una etiqueta', (_name, value) => {
    expect(isLabel(value)).toBe(false);
  });

  it('propiedad: vale si y solo si el color es una clave de la paleta', () => {
    const candidates: unknown[] = [
      ...LABEL_COLORS,
      ...LABEL_COLORS.map((color) => color.toUpperCase()),
      ...LABEL_COLORS.map((color) => `${color} `),
      'red',
      '',
      0,
      {},
      [],
    ];

    for (const color of candidates) {
      const inPalette = LABEL_COLORS.some((key) => key === color);

      expect(isLabel({ id: 1, name: 'a', color }), String(color)).toBe(inPalette);
    }
  });
});
