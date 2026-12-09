import { describe, expect, it } from 'vitest';
import type { Label } from './api/label';
import { checkLabelName, sortLabels } from './labelRules';

function label(id: number, name: string): Label {
  return { id, name, color: 'tomato' };
}

function names(labels: Label[]) {
  return labels.map((item) => item.name);
}

describe('checkLabelName', () => {
  it('el nombre vacío o de solo blancos es required', () => {
    expect(checkLabelName('')).toBe('required');
    expect(checkLabelName('   ')).toBe('required');
    expect(checkLabelName('\n \t\r\n')).toBe('required');
  });

  it('30 caracteres valen y 31 son length', () => {
    expect(checkLabelName('a'.repeat(30))).toBeNull();
    expect(checkLabelName('a'.repeat(31))).toBe('length');
  });

  it('cuenta puntos de código: 30 emojis valen y 31 no', () => {
    expect(checkLabelName('😀'.repeat(30))).toBeNull();
    expect(checkLabelName('😀'.repeat(31))).toBe('length');
  });

  it('los blancos de los extremos no cuentan', () => {
    expect(checkLabelName(`  ${'a'.repeat(30)}  `)).toBeNull();
    expect(checkLabelName(` ${'a'.repeat(31)}\n`)).toBe('length');
  });

  it('los blancos del interior sí cuentan', () => {
    expect(checkLabelName(`a${' '.repeat(29)}b`)).toBe('length');
    expect(checkLabelName(`a${' '.repeat(28)}b`)).toBeNull();
  });

  it('propiedad: envolver un nombre en blancos no cambia el resultado', () => {
    const samples = ['', 'a', 'a b', '😀', 'a'.repeat(30), 'a'.repeat(31)];
    const wrappers = ['', ' ', '\n', '\r\n', '\t \n'];

    for (const sample of samples) {
      for (const left of wrappers) {
        for (const right of wrappers) {
          expect(checkLabelName(`${left}${sample}${right}`)).toBe(checkLabelName(sample));
        }
      }
    }
  });

  it('propiedad: el resultado depende solo de los puntos de código sin los blancos de los extremos', () => {
    const pieces = ['a', 'é', '😀', ' ', '\n', '字'];
    let state = 12345;
    const next = () => {
      state = (state * 1103515245 + 12345) % 2147483648;
      return state;
    };

    function expectedFor(inner: number) {
      if (inner === 0) {
        return 'required';
      }

      return inner > 30 ? 'length' : null;
    }

    for (let round = 0; round < 300; round += 1) {
      const length = next() % 50;
      let name = '';
      for (let index = 0; index < length; index += 1) {
        name += pieces[next() % pieces.length];
      }

      expect(checkLabelName(name)).toBe(expectedFor([...name.trim()].length));
    }
  });
});

describe('sortLabels', () => {
  it('ordena como AC-03, sin importar el orden de entrada', () => {
    const expected = ['árbol', 'Azul', 'Casa', 'compras', 'Éxito'];
    const inputs = [
      ['compras', 'Éxito', 'árbol', 'Casa', 'Azul'],
      ['Éxito', 'compras', 'Casa', 'Azul', 'árbol'],
      ['Azul', 'árbol', 'Éxito', 'Casa', 'compras'],
    ];

    for (const input of inputs) {
      const labels = input.map((name, index) => label(index + 1, name));

      expect(names(sortLabels(labels))).toEqual(expected);
    }
  });

  it('la «ñ» va entre la «n» y la «o»', () => {
    const labels = [label(1, 'oso'), label(2, 'ñu'), label(3, 'nube'), label(4, 'zorro')];

    expect(names(sortLabels(labels))).toEqual(['nube', 'ñu', 'oso', 'zorro']);
  });

  it('«Café» y «Cafe» van juntas y la más antigua primero', () => {
    const labels = [label(5, 'Cafe'), label(3, 'Cazo'), label(2, 'Café'), label(9, 'Cabo')];

    expect(sortLabels(labels).map((item) => item.id)).toEqual([9, 2, 5, 3]);
    expect(sortLabels([label(2, 'Cafe'), label(5, 'Café')]).map((item) => item.id)).toEqual([2, 5]);
  });

  it('no muta la entrada', () => {
    const labels = [label(2, 'b'), label(1, 'a')];
    const snapshot = structuredClone(labels);

    const sorted = sortLabels(labels);

    expect(labels).toEqual(snapshot);
    expect(sorted).not.toBe(labels);
  });

  it('una lista vacía queda vacía', () => {
    expect(sortLabels([])).toEqual([]);
  });

  it('propiedad: el resultado es una permutación ordenada, igual desde cualquier orden de entrada', () => {
    const base = [
      label(1, 'Casa'),
      label(2, 'casa'),
      label(3, 'Café'),
      label(4, 'árbol'),
      label(5, 'ñandú'),
      label(6, 'nube'),
      label(7, 'Éxito'),
    ];
    const expected = sortLabels(base);
    let state = 777;
    const next = () => {
      state = (state * 1103515245 + 12345) % 2147483648;
      return state;
    };

    for (let round = 0; round < 100; round += 1) {
      const shuffled = [...base];
      for (let index = shuffled.length - 1; index > 0; index -= 1) {
        const swap = next() % (index + 1);
        [shuffled[index], shuffled[swap]] = [shuffled[swap], shuffled[index]];
      }

      expect(sortLabels(shuffled)).toEqual(expected);
    }
  });
});
