import { describe, expect, it } from 'vitest';
import { LABEL_COLORS } from '../api/label';
import { catalogs, texts } from './es';

describe('catálogos de textos', () => {
  it('ninguna clave se repite entre pantallas', () => {
    const seen = new Set<string>();
    const repeated: string[] = [];
    for (const catalog of catalogs) {
      for (const key of Object.keys(catalog)) {
        if (seen.has(key)) repeated.push(key);
        seen.add(key);
      }
    }
    expect(repeated).toEqual([]);
  });

  it('cada color de la paleta tiene su nombre, en el orden de la paleta', () => {
    expect(LABEL_COLORS.map((color) => texts.labelColorNames[color])).toEqual([
      'Tomate',
      'Ámbar',
      'Oliva',
      'Verde azulado',
      'Azul',
      'Violeta',
      'Rosa',
      'Pizarra',
    ]);
    expect(Object.keys(texts.labelColorNames).sort()).toEqual([...LABEL_COLORS].sort());
  });

  it('toda clave de los catálogos está en texts', () => {
    for (const catalog of catalogs) {
      for (const key of Object.keys(catalog)) {
        expect(texts).toHaveProperty(key);
      }
    }
  });
});
