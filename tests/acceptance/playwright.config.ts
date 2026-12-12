import { defineConfig, devices } from '@playwright/test';
import { BASE_URL } from './support/ports';

// Cada prueba arranca su propio servidor (la app, Axum, sirve la web y la API en el mismo origen) con una
// base nueva, en el puerto de su worker (support/ports.ts). Ver fixtures/app.ts.
export { BASE_URL };

export default defineConfig({
  testDir: './tests',
  outputDir: './test-results',
  // En paralelo (CH-015): 4 workers, uno por CPU de la CI (en local, dos corridas suman 8); `--workers`
  // lo cambia. Cada worker tiene su propio puerto, y el servidor y la web se compilan antes, una vez.
  fullyParallel: true,
  workers: 4,
  globalSetup: './fixtures/global-setup.ts',
  forbidOnly: !!process.env.CI,
  retries: 0,
  // La compilación ya no ocurre en la prueba (globalSetup): solo arranca el binario.
  timeout: 60_000,
  // En RED la espera se acorta con AES_EXPECT_TIMEOUT (la CI pasa 3000 ms); sin la
  // variable, la espera de las aserciones sigue siendo 15 s (CH-009, AC-04).
  expect: { timeout: Number(process.env.AES_EXPECT_TIMEOUT ?? 15_000) },
  reporter: [['list']],
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
