const SECONDS_PER_UNIT = [
  { suffix: 'd', seconds: 86_400 },
  { suffix: 'h', seconds: 3_600 },
  { suffix: 'min', seconds: 60 },
  { suffix: 's', seconds: 1 },
] as const;

/**
 * Una duración como «1 d 2 h 3 min 4 s»: segundos enteros hacia abajo, con las unidades d, h, min y
 * s de mayor a menor, sin las que valen 0. «0 s» si no queda ninguna o si no es un tiempo válido
 * (negativo o no finito). Los días crecen sin tope.
 */
export function formatDuration(milliseconds: number): string {
  let remaining = Number.isFinite(milliseconds) ? Math.max(0, Math.floor(milliseconds / 1000)) : 0;
  const parts: string[] = [];

  for (const { suffix, seconds } of SECONDS_PER_UNIT) {
    const amount = Math.floor(remaining / seconds);
    remaining -= amount * seconds;

    if (amount > 0) {
      parts.push(`${amount} ${suffix}`);
    }
  }

  return parts.length > 0 ? parts.join(' ') : '0 s';
}
