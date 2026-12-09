import { test as base, expect } from '@playwright/test';
import { execSync, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createConnection } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { BASE_URL, HOST, PORT } from '../support/ports';

export { expect, BASE_URL };

// El puerto es el de este worker (support/ports.ts): ningún otro worker lo usa.
const STARTUP_TIMEOUT_MS = 30_000;
// Cada cuánto se mira si el servidor ya responde o si el puerto ya quedó libre.
const POLL_MS = 50;

// Raíz del repositorio: tests/acceptance/fixtures → ../../..
const repoRoot = resolve(__dirname, '..', '..', '..');
const serverManifest = join('src', 'server', 'Cargo.toml');
// Binario ya compilado que arranca cada prueba (nunca `cargo run`, CH-001 AC-01).
const serverBin = join(
  repoRoot,
  'src',
  'server',
  'target',
  'debug',
  process.platform === 'win32' ? 'aes-todo.exe' : 'aes-todo',
);

export type AppHandle = {
  /** Archivo SQLite que el servidor debe crear al arrancar (no existía antes). */
  dbPath: string;
  /** Carpeta de la web compilada que entrega el servidor. */
  webDist: string;
  /** Registro del servidor (salida estándar y de error) escrito hasta ahora en esta prueba. */
  logs: () => string;
};

type Server = {
  child: ChildProcess;
  tempDir: string;
};

export type AppOptions = {
  /**
   * Segundos del bloqueo tras 5 fallos seguidos (`LOGIN_LOCKOUT_SECONDS`, contrato de US-002).
   * `null` deja el valor por defecto del servidor. Se fija por prueba con
   * `test.use({ loginLockoutSeconds: 4 })`.
   */
  loginLockoutSeconds: number | null;
};

function tail(text: string, lines = 40): string {
  return text
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .slice(-lines)
    .join('\n');
}

// El servidor y la web se compilan una sola vez por corrida (CH-001 AC-01, CH-015 AC-03), en el
// `globalSetup` de Playwright y antes de que empiecen los workers: cada prueba arranca su propio
// servidor, pero no tiene sentido recompilar en cada una ni en cada worker. Cada binario compilado se
// arranca directamente; `cargo run` volvería a revisar y enlazar en cada prueba.
export function buildServer(): void {
  const cargo = process.env.CARGO ?? 'cargo';
  try {
    execSync(`${cargo} build --locked --manifest-path ${serverManifest}`, {
      cwd: repoRoot,
      stdio: 'inherit',
      shell: true,
    });
  } catch (error) {
    throw new Error(
      `No se pudo compilar el servidor (${cargo} build --locked --manifest-path ${serverManifest}): ` +
        `${(error as Error).message}`,
    );
  }
  if (!existsSync(serverBin)) {
    throw new Error(`La compilación del servidor terminó pero no existe el binario ${serverBin}.`);
  }
}

export function buildWeb(): void {
  // El contrato solo compila la web si existe: TASK-001 aún no tiene web.
  if (!existsSync(join(repoRoot, 'src', 'web', 'package.json'))) return;
  execSync('npm --prefix src/web run build', { cwd: repoRoot, stdio: 'inherit', shell: true });
}

function startServer(
  dbPath: string,
  webDist: string,
  loginLockoutSeconds: number | null,
): ChildProcess {
  return spawn(serverBin, [], {
    cwd: repoRoot,
    env: {
      ...process.env,
      DATABASE_URL: `sqlite:${dbPath}`,
      APP_ADDR: `${HOST}:${PORT}`,
      WEB_DIST: webDist,
      ...(loginLockoutSeconds === null ? {} : { LOGIN_LOCKOUT_SECONDS: String(loginLockoutSeconds) }),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    // Grupo de procesos propio para poder terminarlo entero.
    detached: process.platform !== 'win32',
  });
}

function waitForExit(child: ChildProcess, timeoutMs: number): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, timeoutMs);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

async function stopServer(child: ChildProcess | undefined): Promise<void> {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === 'win32' && child.pid) {
    try {
      execSync(`taskkill /pid ${child.pid} /T /F`, { stdio: 'ignore' });
    } catch {
      /* el proceso ya no existe */
    }
  } else if (child.pid) {
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch {
      child.kill('SIGTERM');
    }
  }
  // Espera a que libere el puerto antes de que la siguiente prueba arranque otro.
  await waitForExit(child, 10_000);
}

/** El puerto debe estar libre antes de arrancar el servidor de la prueba. */
async function waitForPortFree(timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const busy = await new Promise<boolean>((resolve) => {
      const socket = createConnection({ host: HOST, port: PORT });
      socket.once('connect', () => {
        socket.destroy();
        resolve(true);
      });
      socket.once('error', () => resolve(false));
      socket.setTimeout(1_000, () => {
        socket.destroy();
        resolve(false);
      });
    });
    if (!busy) return;
    await new Promise((done) => setTimeout(done, POLL_MS));
  }
  throw new Error(`El puerto ${PORT} sigue ocupado: la prueba anterior no terminó su servidor.`);
}

async function waitForHealth(
  child: ChildProcess,
  getLogs: () => string,
  timeoutMs: number,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let startupError: string | null = null;
  let lastError = 'sin respuesta';

  child.once('exit', (code, signal) => {
    startupError = `el servidor terminó (código ${code}, señal ${signal})`;
  });
  child.once('error', (error) => {
    startupError = `no se pudo ejecutar «${serverBin}»: ${error.message}`;
  });

  while (Date.now() < deadline) {
    if (startupError) {
      throw new Error(`${startupError}\n--- salida del servidor ---\n${tail(getLogs())}`);
    }
    try {
      const response = await fetch(`${BASE_URL}/api/health`, {
        signal: AbortSignal.timeout(3_000),
      });
      if (response.ok) return;
      lastError = `GET /api/health → HTTP ${response.status}`;
    } catch (error) {
      lastError = `GET /api/health → ${(error as Error).message}`;
    }
    await new Promise((done) => setTimeout(done, POLL_MS));
  }

  throw new Error(
    `El servidor no respondió en ${Math.round(timeoutMs / 1000)} s (${lastError}).\n` +
      `--- salida del servidor ---\n${tail(getLogs())}`,
  );
}

/**
 * Arranca la app como un solo servidor, tal como la usa el dueño: el binario ya compilado
 * (`src/server/target/debug/aes-todo(.exe)`) con una base de datos **que no existe** en una
 * carpeta temporal. El servidor y la web se compilan una sola vez por corrida (CH-001 AC-01).
 * El fixture tiene alcance de prueba: cada prueba parte de una base vacía (sin cuenta),
 * que es lo que exigen las pruebas de US-001. Si el servidor no arranca (código aún sin
 * implementar), la prueba falla con esa causa.
 */
export const test = base.extend<AppOptions & { app: AppHandle }>({
  // La URL de la app es la del servidor de este worker, no la de otro (support/ports.ts).
  baseURL: [BASE_URL, { option: true }],
  loginLockoutSeconds: [null, { option: true }],
  app: [
    async ({ loginLockoutSeconds }, use) => {
      await waitForPortFree(STARTUP_TIMEOUT_MS);

      const tempDir = mkdtempSync(join(tmpdir(), 'aes-todo-'));
      const dbPath = join(tempDir, 'aes-todo.db');
      if (existsSync(dbPath)) throw new Error(`La base de datos de prueba ya existía: ${dbPath}`);
      const webDist = join(repoRoot, 'src', 'web', 'dist');

      const logs: string[] = [];
      const getLogs = () => logs.join('');
      const child = startServer(dbPath, webDist, loginLockoutSeconds);
      child.stdout?.setEncoding('utf8');
      child.stderr?.setEncoding('utf8');
      child.stdout?.on('data', (chunk: string) => logs.push(chunk));
      child.stderr?.on('data', (chunk: string) => logs.push(chunk));

      const server: Server = { child, tempDir };
      try {
        await waitForHealth(child, getLogs, STARTUP_TIMEOUT_MS);
        await use({ dbPath, webDist, logs: getLogs });
      } finally {
        await stopServer(server.child);
        try {
          rmSync(server.tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
        } catch {
          /* Windows puede retener el archivo un instante; la carpeta es temporal */
        }
      }
    },
    { auto: true },
  ],
});
