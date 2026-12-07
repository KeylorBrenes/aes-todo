import { expect } from '@playwright/test';

// Textos y números del aviso de bloqueo de US-002, compartidos por sus pruebas y por la
// cuenta atrás de US-025 (contrato de specs/US-002/plan.md y specs/US-025/plan.md).

/** El aviso de bloqueo completo: «Demasiados intentos fallidos. Se puede intentar de nuevo en N segundos.». */
export const LOCKOUT_TEXT =
  /^Demasiados intentos fallidos\. Se puede intentar de nuevo en (\d+) segundos?\.$/;

/** El trozo del aviso que cambia con el tiempo: «N segundos» («1 segundo» en singular). */
export function secondsText(seconds: number): string {
  return `${seconds} segundo${seconds === 1 ? '' : 's'}`;
}

/** El aviso de bloqueo completo para un número de segundos concreto. */
export function lockoutText(seconds: number): string {
  return `Demasiados intentos fallidos. Se puede intentar de nuevo en ${secondsText(seconds)}.`;
}

/** Lee el número de segundos del aviso y falla si no sigue el contrato. */
export function parseLockoutSeconds(text: string): number {
  const match = text.match(LOCKOUT_TEXT);
  expect(match, `el aviso de bloqueo no sigue el contrato: «${text}»`).not.toBeNull();
  return Number(match![1]);
}
