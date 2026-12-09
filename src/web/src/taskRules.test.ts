import { describe, expect, it } from 'vitest';
import { checkTaskText, normalizeTaskText } from './taskRules';

describe('checkTaskText', () => {
  it('el texto vacío o de solo blancos es required', () => {
    expect(checkTaskText('')).toBe('required');
    expect(checkTaskText('   ')).toBe('required');
    expect(checkTaskText('\n \t\r\n')).toBe('required');
  });

  it('500 caracteres valen y 501 son length', () => {
    expect(checkTaskText('a'.repeat(500))).toBeNull();
    expect(checkTaskText('a'.repeat(501))).toBe('length');
  });

  it('cuenta puntos de código: 500 emojis valen y 501 no', () => {
    expect(checkTaskText('😀'.repeat(500))).toBeNull();
    expect(checkTaskText('😀'.repeat(501))).toBe('length');
  });

  it('los blancos de los extremos no cuentan', () => {
    expect(checkTaskText(`\n  ${'a'.repeat(500)}  \n`)).toBeNull();
    expect(checkTaskText(`${'a'.repeat(501)}\n`)).toBe('length');
  });

  it('los blancos del interior sí cuentan', () => {
    expect(checkTaskText(`a${' '.repeat(499)}b`)).toBe('length');
    expect(checkTaskText(`a${' '.repeat(498)}b`)).toBeNull();
  });

  it('propiedad: envolver un texto en blancos no cambia el resultado', () => {
    const samples = ['', 'a', 'a b', 'línea\nlínea', '😀', 'a'.repeat(500), 'a'.repeat(501)];
    const wrappers = ['', ' ', '\n', '\r\n', '\t \n', ' ', ' '];

    for (const sample of samples) {
      for (const left of wrappers) {
        for (const right of wrappers) {
          expect(checkTaskText(`${left}${sample}${right}`)).toBe(checkTaskText(sample));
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

      return inner > 500 ? 'length' : null;
    }

    for (let round = 0; round < 300; round += 1) {
      const length = next() % 700;
      let text = '';
      for (let index = 0; index < length; index += 1) {
        text += pieces[next() % pieces.length];
      }

      expect(checkTaskText(text)).toBe(expectedFor([...normalizeTaskText(text)].length));
    }
  });

  it('U+FEFF solo es válido, como lo acepta el servidor, y U+0085 solo es required', () => {
    expect(checkTaskText('\uFEFF')).toBeNull();
    expect(checkTaskText('\u0085')).toBe('required');
  });
});

describe('normalizeTaskText', () => {
  it.each([
    ['uno\r\ndos\rtres', 'uno\ndos\ntres'],
    [' hola\u3000', 'hola'],
    ['\uFEFF', '\uFEFF'],
    ['\u0085a', 'a'],
    ['\r\n a \r\n', 'a'],
    ['a  \r\n  b', 'a  \n  b'],
    ['😀 ', '😀'],
  ])('%j se normaliza a %j', (input, expected) => {
    expect(normalizeTaskText(input)).toBe(expected);
  });

  const samples = (() => {
    const pieces = ['a', 'é', '😀', ' ', '\n', '\r', '\r\n', '\t', '\u3000', '\u0085', '\uFEFF'];
    let state = 987;
    const next = () => {
      state = (state * 1103515245 + 12345) % 2147483648;
      return state;
    };

    return Array.from({ length: 400 }, () => {
      let text = '';
      for (let index = next() % 12; index > 0; index -= 1) {
        text += pieces[next() % pieces.length];
      }
      return text;
    });
  })();

  it('propiedad: es idempotente', () => {
    for (const sample of samples) {
      expect(normalizeTaskText(normalizeTaskText(sample))).toBe(normalizeTaskText(sample));
    }
  });

  it('propiedad: el resultado no empieza ni termina con blancos ni contiene \\r', () => {
    for (const sample of samples) {
      const result = normalizeTaskText(sample);

      expect(result).not.toMatch(/^\p{White_Space}|\p{White_Space}$/u);
      expect(result).not.toContain('\r');
    }
  });

  it('propiedad: para cada carácter de U+0000 a U+FFFF vale vacío si y solo si es blanco', () => {
    for (let code = 0; code <= 0xffff; code += 1) {
      if (code >= 0xd800 && code <= 0xdfff) {
        continue;
      }

      const character = String.fromCodePoint(code);

      expect(normalizeTaskText(character) === '', `U+${code.toString(16)}`).toBe(
        /^\p{White_Space}$/u.test(character),
      );
    }
  });
});
