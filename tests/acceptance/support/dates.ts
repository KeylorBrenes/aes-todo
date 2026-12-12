// Formato de la fecha de creación de US-005 (D-01, contrato de interfaz), calculado aparte de la
// app para comparar una fecha que no se conoce de antemano (la del momento en que se guardó una tarea).

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];

/** «Creada el 8 dic 2026, 19:44»: la fecha ISO `iso` en la zona horaria `timeZone`, hora de 24 h. */
export function createdLabel(iso: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(iso));
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  const month = MONTHS[Number(value('month')) - 1];
  const hour = value('hour').padStart(2, '0');
  const minute = value('minute').padStart(2, '0');
  return `Creada el ${Number(value('day'))} ${month} ${value('year')}, ${hour}:${minute}`;
}

/** ISO 8601 en UTC con milisegundos y Z, como `createdAt` (contrato de interfaz de US-005). */
export const ISO_UTC_MS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/** «Iniciada el 9 dic 2026, 08:57»: la hora de inicio de US-008, con el mismo formato que la creación. */
export function startedLabel(iso: string, timeZone: string): string {
  return createdLabel(iso, timeZone).replace(/^Creada/, 'Iniciada');
}

/** «Completada el 9 dic 2026, 10:15»: la hora de fin de US-009, con el mismo formato que la creación. */
export function completedLabel(iso: string, timeZone: string): string {
  return createdLabel(iso, timeZone).replace(/^Creada/, 'Completada');
}

/** Costa Rica (UTC−6, sin horario de verano): la zona de las pruebas que no hablan de zonas. */
export const COSTA_RICA = 'America/Costa_Rica';
