import type { Route } from '@playwright/test';
import { test, expect } from '../fixtures/app';
import {
  finishRegion,
  lockoutText,
  openApp,
  serverFailure,
  startLockout,
  tooManyAttempts,
} from '../support/lockout';
import {
  PASSWORD,
  SESSION_PATH,
  createAccount,
  loginButton,
  passwordField,
  usernameField,
} from '../support/session';

// BUG-007: el texto oculto «Ya se puede intentar de nuevo.» no debe quedar en la pantalla
// cuando la cuenta regresiva llega a 0 mientras un intento está en curso y ese intento
// termina con un rechazo, un nuevo bloqueo o un fallo del servidor o de la conexión.
//
// Solo se usa el contrato de interfaz de US-002 y US-025: el aviso role="alert", la región
// aria-live="polite" sin role="status" del final y los textos de la pantalla. El primer POST
// se intercepta para dar el bloqueo (2 s); el segundo se retiene en el navegador hasta que la
// prueba lo suelta, con el reloj simulado de Playwright (page.clock) para dejar que la cuenta
// llegue a 0 sin esperar tiempo real.

const FINISH_TEXT = 'Ya se puede intentar de nuevo.';
const CREDENTIALS_ERROR = 'Usuario o contraseña incorrectos.';
const FAILURE_ALERT = 'No se pudo iniciar sesión. Intentar de nuevo.';
const WRONG_PASSWORD = 'otra frase larga 456';

interface Outcome {
  name: string;
  /** Contraseña con la que se envía el intento en curso. */
  password: string;
  /** Cómo responde el servidor al intento retenido. */
  answer: (route: Route) => Promise<void>;
  /** El aviso que queda en pantalla con el resultado. */
  alertText: string;
  /** Respuesta HTTP esperada, o `null` si la petición falla sin respuesta. */
  status: number | null;
}

const OUTCOMES: Outcome[] = [
  {
    name: 'un rechazo («Usuario o contraseña incorrectos»)',
    password: WRONG_PASSWORD,
    // Atiende el servidor real: la contraseña es incorrecta y responde 401.
    answer: (route) => route.continue(),
    alertText: CREDENTIALS_ERROR,
    status: 401,
  },
  {
    name: 'un nuevo bloqueo',
    password: PASSWORD,
    answer: (route) => route.fulfill(tooManyAttempts(30)),
    alertText: lockoutText(30),
    status: 429,
  },
  {
    name: 'un fallo del servidor (503)',
    password: PASSWORD,
    answer: (route) => route.fulfill(serverFailure(503)),
    alertText: FAILURE_ALERT,
    status: 503,
  },
  {
    name: 'un fallo del servidor (500)',
    password: PASSWORD,
    answer: (route) => route.fulfill(serverFailure(500)),
    alertText: FAILURE_ALERT,
    status: 500,
  },
  {
    name: 'un fallo de la conexión',
    password: PASSWORD,
    answer: (route) => route.abort('failed'),
    alertText: FAILURE_ALERT,
    status: null,
  },
];

for (const outcome of OUTCOMES) {
  test(
    `BUG-007 si la cuenta llega a 0 con un intento en curso y este termina con ${outcome.name}, el texto oculto «${FINISH_TEXT}» no queda en la pantalla`,
    { tag: ['@BUG-007'] },
    async ({ page }) => {
      await createAccount();
      let posts = 0;
      let release: () => void = () => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route('**/api/session', async (route) => {
        if (route.request().method() !== 'POST') return route.continue();
        posts += 1;
        if (posts === 1) return route.fulfill(tooManyAttempts(2));
        // El segundo intento se retiene hasta que la prueba lo suelta.
        await gate;
        return outcome.answer(route);
      });

      await openApp(page);
      const alert = await startLockout(page, 2);

      // Con la cuenta en marcha se pulsa «Iniciar sesión» con los campos completos; el
      // servidor tarda en responder.
      await passwordField(page).fill(outcome.password);
      const finished =
        outcome.status === null
          ? page.waitForEvent(
              'requestfailed',
              (request) => new URL(request.url()).pathname === SESSION_PATH,
            )
          : page.waitForResponse(
              (candidate) =>
                new URL(candidate.url()).pathname === SESSION_PATH &&
                candidate.request().method() === 'POST',
            );
      await loginButton(page).click();
      await expect.poll(() => posts).toBe(2);

      // La cuenta llega a 0 antes de la respuesta: el aviso de la cuenta desaparece.
      await page.clock.runFor(2_000);
      await expect(alert).toHaveCount(0);

      // Llega el resultado del intento.
      release();
      const result = await finished;
      if (outcome.status !== null) {
        expect((result as Awaited<ReturnType<typeof page.waitForResponse>>).status()).toBe(
          outcome.status,
        );
      }

      // Ancla positiva: ya se ve el aviso de este resultado antes de mirar el texto oculto.
      await expect(alert).toHaveText(outcome.alertText);
      await expect(usernameField(page)).toBeVisible();

      // Corregido, el texto oculto queda vacío: solo queda el aviso de este resultado.
      await expect(finishRegion(page)).toHaveText('');
      await expect(page.getByText(FINISH_TEXT)).toHaveCount(0);

      // Y no vuelve a aparecer porque pase el tiempo.
      await page.clock.runFor(5_000);
      await expect(alert).toBeVisible();
      await expect(finishRegion(page)).toHaveText('');
    },
  );
}
