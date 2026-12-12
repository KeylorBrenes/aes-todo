// El puerto de cada worker de las pruebas de aceptación se calcula aquí y en ningún otro lugar
// (CH-015): el servidor del fixture, `baseURL` y `BASE_URL` salen de esta función.
//
// El worker 0 usa AES_PORT_5080 (5080 si no existe: lo asigna el candado a cada corrida). El worker `i`
// usa un rango fijo por turno, el puerto por defecto + 100 × (AES_SERVER_SLOT − 1) + i (D-02): el puerto que el candado
// da al segundo turno es al azar, y los siguientes son los que el sistema da a las conexiones del
// navegador, así que sumarles el índice chocaría a veces.

const FIRST = 5080, WORKER_0 = Number(process.env.AES_PORT_5080 ?? FIRST);
const SLOT = Number(process.env.AES_SERVER_SLOT ?? 1);

export function portForWorker(parallelIndex: number, slot: number = SLOT): number {
  return parallelIndex === 0 ? WORKER_0 : FIRST + 100 * (slot - 1) + parallelIndex;
}

// `TEST_PARALLEL_INDEX` no crece cuando Playwright reinicia un worker; el proceso principal no lo tiene (0).
export const PORT = portForWorker(Number(process.env.TEST_PARALLEL_INDEX ?? 0));
export const HOST = '127.0.0.1';
export const BASE_URL = `http://${HOST}:${PORT}`;
