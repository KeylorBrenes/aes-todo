/**
 * Fecha y hora en español, como «8 dic 2026, 19:44»: día sin cero, mes abreviado, año, hora de
 * 00 a 23 y minutos con dos cifras; los segundos se cortan. Sin `timeZone`, la del equipo.
 */
export function formatDateTime(date: Date, timeZone?: string): string {
  return new Intl.DateTimeFormat('es', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  }).format(date);
}
