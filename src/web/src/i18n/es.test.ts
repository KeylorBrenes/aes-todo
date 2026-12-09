import { describe, expect, it } from 'vitest';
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

  it('toda clave de los catálogos está en texts', () => {
    for (const catalog of catalogs) {
      for (const key of Object.keys(catalog)) {
        expect(texts).toHaveProperty(key);
      }
    }
  });
});
