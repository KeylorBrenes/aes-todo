import AxeBuilder from '@axe-core/playwright';
import { expect, type Locator, type Page } from '@playwright/test';

// Helpers de accesibilidad y pantalla compartidos por las suites de aceptación. Mismos
// comportamientos que las copias que había en cada archivo (CH-009, AC-01).

/** Etiquetas WCAG 2.2 AA acordadas en el contrato de EN-001 (AC-05). */
export const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** Texto legible con los incumplimientos de axe, para el mensaje de la aserción. */
export function describeViolations(
  violations: { id: string; help: string; nodes: unknown[] }[],
): string {
  return violations
    .map((v) => `${v.id} (${v.nodes.length} nodo(s)): ${v.help}`)
    .join('\n');
}

/** Escapa un texto para usarlo como patrón de una expresión regular. */
export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Comprueba que la pantalla no se desborda en horizontal (contrato de EN-001, AC-06). */
export async function expectNoHorizontalScroll(page: Page): Promise<void> {
  const widths = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
  }));
  expect(widths.document, `scrollWidth ${widths.document} > viewport ${widths.viewport}`).toBeLessThanOrEqual(
    widths.viewport,
  );
  expect(widths.body, `body.scrollWidth ${widths.body} > viewport ${widths.viewport}`).toBeLessThanOrEqual(
    widths.viewport,
  );
}

/** La pantalla actual no tiene incumplimientos WCAG 2.2 AA según axe (US-004). */
export async function expectNoWcagViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  expect(results.violations, describeViolations(results.violations)).toEqual([]);
}

/**
 * Empieza a anotar, desde ahora, el `role` de cada región `aria-live="polite"` que pasa a decir `text`
 * (un lector de pantalla lo anuncia aunque el texto se quite enseguida). Debe llamarse con la pantalla
 * ya cargada. Se lee con `announcementRoles`.
 */
export async function watchAnnouncement(page: Page, text: string): Promise<void> {
  await page.evaluate((expected) => {
    const store = window as unknown as { __announced?: Record<string, string[]> };
    const roles: string[] = [];
    (store.__announced ??= {})[expected] = roles;
    const scan = () => {
      for (const region of document.querySelectorAll('[aria-live="polite"]')) {
        if ((region.textContent ?? '').includes(expected)) roles.push(region.getAttribute('role') ?? '');
      }
    };
    new MutationObserver(scan).observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    });
    scan();
  }, text);
}

/** Los `role` de las regiones que anunciaron `text` desde `watchAnnouncement`. */
export async function announcementRoles(page: Page, text: string): Promise<string[]> {
  return page.evaluate(
    (expected) =>
      (window as unknown as { __announced?: Record<string, string[]> }).__announced?.[expected] ?? [],
    text,
  );
}

/**
 * Lleva el foco al control con Tab, como el dueño que navega solo con el teclado.
 * `maxPresses` conserva las diferencias de cada suite: ST-001 pulsaba hasta 10 veces;
 * las demás, hasta 15.
 */
export async function tabTo(page: Page, target: Locator, maxPresses = 15): Promise<void> {
  for (let press = 0; press < maxPresses; press += 1) {
    const focused = await target.evaluate((el) => el === document.activeElement);
    if (focused) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}
