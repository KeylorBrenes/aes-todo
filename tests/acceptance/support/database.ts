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

/**
 * Mueve el fin del bloqueo de inicio de sesión (US-002, AC-05) sin esperar el tiempo real: pone
 * `locked_until` en «ahora + `offset`», con el mismo formato de texto que escribe el servidor.
 * `offset` es un modificador de SQLite: `'+60 seconds'` deja 60 s de bloqueo, `'-1 seconds'` lo vence.
 * El bloqueo es una sola fila (`id = 1`) de la base de la prueba.
 */
export function moveLockoutEnd(dbPath: string, offset: string): void {
  const db = new DatabaseSync(dbPath);
  try {
    db.exec('PRAGMA busy_timeout = 5000');
    const result = db
      .prepare("UPDATE login_attempts SET locked_until = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ?) WHERE id = 1")
      .run(offset);
    if (result.changes !== 1) {
      throw new Error(`No hay un bloqueo (login_attempts, id = 1) que mover en ${dbPath}.`);
    }
  } finally {
    db.close();
  }
}
