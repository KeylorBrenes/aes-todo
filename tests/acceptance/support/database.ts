import { DatabaseSync } from 'node:sqlite';

/**
 * Hace fallar la base desde fuera, con el servidor en marcha: renombra la tabla `session` del
 * archivo SQLite de la prueba. Desde ese momento toda consulta a las sesiones da error, y el
 * resto de la base sigue intacta. Cada prueba tiene su propio archivo, así que no afecta a otras.
 */
export function breakSessionTable(dbPath: string): void {
  const db = new DatabaseSync(dbPath);
  try {
    db.exec('PRAGMA busy_timeout = 5000');
    db.exec('ALTER TABLE session RENAME TO session_renombrada');
  } finally {
    db.close();
  }
}
