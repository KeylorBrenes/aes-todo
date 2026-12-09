import { describe, expect, it } from 'vitest';
import { formatDateTime } from './dateTime';

function utc(iso: string): string {
  return formatDateTime(new Date(iso), 'UTC');
}

describe('formatDateTime', () => {
  it.each([
    ['2026-01-15T10:00:00.000Z', '15 ene 2026, 10:00'],
    ['2026-02-15T10:00:00.000Z', '15 feb 2026, 10:00'],
    ['2026-03-15T10:00:00.000Z', '15 mar 2026, 10:00'],
    ['2026-04-15T10:00:00.000Z', '15 abr 2026, 10:00'],
    ['2026-05-15T10:00:00.000Z', '15 may 2026, 10:00'],
    ['2026-06-15T10:00:00.000Z', '15 jun 2026, 10:00'],
    ['2026-07-15T10:00:00.000Z', '15 jul 2026, 10:00'],
    ['2026-08-15T10:00:00.000Z', '15 ago 2026, 10:00'],
    ['2026-09-15T10:00:00.000Z', '15 sept 2026, 10:00'],
    ['2026-10-15T10:00:00.000Z', '15 oct 2026, 10:00'],
    ['2026-11-15T10:00:00.000Z', '15 nov 2026, 10:00'],
    ['2026-12-15T10:00:00.000Z', '15 dic 2026, 10:00'],
  ])('el mes de %s se abrevia en español', (iso, expected) => {
    expect(utc(iso)).toBe(expected);
  });

  it('el día de una cifra no lleva cero', () => {
    expect(utc('2026-12-08T19:44:05.123Z')).toBe('8 dic 2026, 19:44');
  });

  it.each([
    ['2026-12-08T00:04:00.000Z', '8 dic 2026, 00:04'],
    ['2026-12-08T09:05:00.000Z', '8 dic 2026, 09:05'],
    ['2026-12-08T23:59:00.000Z', '8 dic 2026, 23:59'],
  ])('la hora de %s lleva dos cifras y va de 00 a 23', (iso, expected) => {
    expect(utc(iso)).toBe(expected);
  });

  it('los segundos y los milisegundos se cortan, no se redondean', () => {
    expect(utc('2026-12-08T23:59:59.999Z')).toBe('8 dic 2026, 23:59');
  });

  it('el mismo instante cambia de día y de año según la zona horaria', () => {
    const instant = new Date('2026-01-01T02:30:00.000Z');

    expect(formatDateTime(instant, 'UTC')).toBe('1 ene 2026, 02:30');
    expect(formatDateTime(instant, 'America/Costa_Rica')).toBe('31 dic 2025, 20:30');
    expect(formatDateTime(instant, 'Asia/Tokyo')).toBe('1 ene 2026, 11:30');
  });

  it('propiedad: para muchos instantes el resultado sigue la forma de día, mes, año, coma y hora', () => {
    const shape = /^\d{1,2} [a-z]{3,4} \d{4}, ([01]\d|2[0-3]):[0-5]\d$/;
    const zones = ['UTC', 'America/Costa_Rica', 'Asia/Tokyo', 'Pacific/Kiritimati'];
    let state = 98765;
    const next = () => {
      state = (state * 1103515245 + 12345) % 2147483648;
      return state;
    };

    for (let round = 0; round < 500; round += 1) {
      const milliseconds = (next() % 4_000_000_000) * 1000 + (next() % 1000);
      const date = new Date(milliseconds);
      const zone = zones[next() % zones.length];

      expect(formatDateTime(date, zone), `${date.toISOString()} ${zone}`).toMatch(shape);
    }
  });
});
