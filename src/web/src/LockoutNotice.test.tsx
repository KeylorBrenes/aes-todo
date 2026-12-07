import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LockoutNotice } from './LockoutNotice';

const START = new Date('2026-12-07T12:00:00.000Z');

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(START);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function renderNotice(seconds: number) {
  const onElapsed = vi.fn();
  const view = render(<LockoutNotice seconds={seconds} onElapsed={onElapsed} />);
  return { onElapsed, ...view };
}

function counter(): HTMLElement {
  const element = screen.getByRole('alert').querySelector('[aria-live="off"]');
  if (!(element instanceof HTMLElement)) {
    throw new Error('el aviso no tiene el contador bajo aria-live="off"');
  }
  return element;
}

function secondsText(seconds: number): string {
  return `${seconds} ${seconds === 1 ? 'segundo' : 'segundos'}`;
}

function advance(ms: number): void {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

function showPage(): void {
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

describe('LockoutNotice: el aviso de espera', () => {
  it('empieza con el tiempo recibido, bajo aria-live="off" y dentro de un alert', () => {
    renderNotice(45);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Demasiados intentos fallidos. Se puede intentar de nuevo en 45 segundos.',
    );
    expect(counter()).toHaveAttribute('aria-live', 'off');
    expect(counter()).toHaveTextContent(secondsText(45));
  });

  it('baja de uno en uno, usa el singular en 1 y no muestra nunca 0', () => {
    const { onElapsed } = renderNotice(3);

    advance(999);
    expect(counter()).toHaveTextContent('3 segundos');
    advance(1);
    expect(counter()).toHaveTextContent('2 segundos');
    advance(1000);
    expect(counter()).toHaveTextContent('1 segundo');
    advance(1000);

    expect(onElapsed).toHaveBeenCalledTimes(1);
    expect(counter()).toHaveTextContent('1 segundo');
    advance(5000);
    expect(onElapsed).toHaveBeenCalledTimes(1);
  });

  it('llama a onElapsed una sola vez aunque la pestaña vuelva después del final', () => {
    const { onElapsed } = renderNotice(2);

    advance(2000);
    expect(onElapsed).toHaveBeenCalledTimes(1);

    showPage();
    showPage();
    advance(2000);
    expect(onElapsed).toHaveBeenCalledTimes(1);
  });

  it('tras un salto del reloj y visibilitychange muestra lo que falta de verdad, o termina', () => {
    const { onElapsed } = renderNotice(60);

    advance(5000);
    expect(counter()).toHaveTextContent('55 segundos');

    vi.setSystemTime(new Date(START.getTime() + 45_000));
    showPage();
    expect(counter()).toHaveTextContent('15 segundos');

    vi.setSystemTime(new Date(START.getTime() + 60_000));
    showPage();
    expect(onElapsed).toHaveBeenCalledTimes(1);
  });

  it('al desmontarse quita su temporizador y no llama a onElapsed', () => {
    const onElapsed = vi.fn();
    const { unmount } = render(<LockoutNotice seconds={5} onElapsed={onElapsed} />);

    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);

    advance(10_000);
    expect(onElapsed).not.toHaveBeenCalled();
  });
});

describe('LockoutNotice: la cuenta es fiel al reloj', () => {
  it.each([1, 2, 59, 60])(
    'con %i segundos justo antes de cada segundo entero el número es el anterior, y termina al cumplirse el tiempo',
    (seconds) => {
      const { onElapsed } = renderNotice(seconds);
      let elapsed = 0;

      for (let boundary = 0; boundary < seconds; boundary += 1) {
        const target = (boundary + 1) * 1000 - 1;
        advance(target - elapsed);
        elapsed = target;
        expect(counter().textContent).toBe(secondsText(seconds - boundary));

        advance(1);
        elapsed += 1;
        const next = seconds - boundary - 1;
        if (next > 0) {
          expect(counter().textContent).toBe(secondsText(next));
        } else {
          expect(onElapsed).toHaveBeenCalledTimes(1);
        }
      }

      advance(seconds * 1000 - elapsed);
      expect(onElapsed).toHaveBeenCalledTimes(1);
      expect(counter().textContent).toBe(secondsText(1));
    },
  );

  it('con 3600 segundos el número es fiel al reloj al empezar, a la mitad y al final', () => {
    const seconds = 3600;
    const { onElapsed } = renderNotice(seconds);
    let elapsed = 0;

    for (const boundary of [0, 1, 1799, 3598, 3599]) {
      const target = (boundary + 1) * 1000 - 1;
      advance(target - elapsed);
      elapsed = target;
      expect(counter().textContent).toBe(secondsText(seconds - boundary));

      advance(1);
      elapsed += 1;
      const next = seconds - boundary - 1;
      if (next > 0) {
        expect(counter().textContent).toBe(secondsText(next));
      } else {
        expect(onElapsed).toHaveBeenCalledTimes(1);
      }
    }

    advance(seconds * 1000 - elapsed);
    expect(onElapsed).toHaveBeenCalledTimes(1);
    expect(counter().textContent).toBe(secondsText(1));
  });
});
