import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type BrowserContext, chromium, type Page } from '@playwright/test';
import { BASE_URL } from './ports';

// «Cerrar el navegador por completo y volver a abrirlo» (US-026): un perfil de Chromium con su
// carpeta de datos, que se cierra y se vuelve a abrir. Cerrar una página o crear un contexto nuevo
// no sirve: no conserva ni borra las cookies como lo hace un navegador real. Una cookie con
// caducidad sobrevive al cierre del perfil y una sin caducidad (de sesión) no.

/** Un perfil de navegador con carpeta de datos propia (temporal, de cada prueba). */
export class BrowserProfile {
  private readonly dir = mkdtempSync(join(tmpdir(), 'aes-profile-'));
  private current: BrowserContext | undefined;

  /**
   * Abre el navegador con este perfil y devuelve su contexto y su primera página. El contexto
   * persistente no hereda `baseURL` de la configuración: se pasa aquí el del worker.
   */
  async open(): Promise<{ context: BrowserContext; page: Page }> {
    if (this.current) throw new Error('El perfil ya está abierto: ciérrelo antes de volver a abrirlo.');
    const context = await chromium.launchPersistentContext(this.dir, { baseURL: BASE_URL });
    this.current = context;
    const page = context.pages()[0] ?? (await context.newPage());
    return { context, page };
  }

  /** Cierra el navegador por completo; la carpeta de datos queda para la próxima apertura. */
  async close(): Promise<void> {
    const context = this.current;
    this.current = undefined;
    await context?.close();
  }

  /** Cierra el navegador si sigue abierto y borra la carpeta de datos. */
  async dispose(): Promise<void> {
    await this.close();
    try {
      rmSync(this.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      /* Windows puede retener un archivo un instante; la carpeta es temporal */
    }
  }
}
