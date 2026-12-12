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

/**
 * Fija la fecha de creación guardada de una tarea (US-005), sin esperar el tiempo real: pone
 * `task.created_at` en `iso` (ISO 8601 UTC con milisegundos y Z, el formato que escribe el servidor).
 * La tarea ya existe (se creó por la API) y se identifica por su `id`.
 */
export function setTaskCreatedAt(dbPath: string, id: number, iso: string): void {
  const db = new DatabaseSync(dbPath);
  try {
    db.exec('PRAGMA busy_timeout = 5000');
    const result = db.prepare('UPDATE task SET created_at = ? WHERE id = ?').run(iso, id);
    if (result.changes !== 1) {
      throw new Error(`No hay una tarea con id ${id} (task) que mover en ${dbPath}.`);
    }
  } finally {
    db.close();
  }
}

/**
 * Fija la hora de inicio guardada de una tarea (US-008), sin esperar el tiempo real: pone
 * `task.started_at` en `iso` (ISO 8601 UTC con milisegundos y Z, el formato que escribe el servidor).
 */
export function setTaskStartedAt(dbPath: string, id: number, iso: string): void {
  const db = new DatabaseSync(dbPath);
  try {
    db.exec('PRAGMA busy_timeout = 5000');
    const result = db.prepare('UPDATE task SET started_at = ? WHERE id = ?').run(iso, id);
    if (result.changes !== 1) {
      throw new Error(`No hay una tarea con id ${id} (task) que mover en ${dbPath}.`);
    }
  } finally {
    db.close();
  }
}

/** La hora de inicio que tiene guardada una tarea (`task.started_at`), o `null` si no se inició. */
export function taskStartedAt(dbPath: string, id: number): string | null {
  const db = new DatabaseSync(dbPath);
  try {
    db.exec('PRAGMA busy_timeout = 5000');
    const row = db.prepare('SELECT started_at FROM task WHERE id = ?').get(id) as
      | { started_at: string | null }
      | undefined;
    if (!row) throw new Error(`No hay una tarea con id ${id} (task) en ${dbPath}.`);
    return row.started_at;
  } finally {
    db.close();
  }
}

/**
 * Fija la hora de fin guardada de una tarea (US-009), sin esperar el tiempo real: pone
 * `task.completed_at` en `iso` (ISO 8601 UTC con milisegundos y Z, el formato que escribe el servidor).
 * Con ella la tarea cuenta como completada.
 */
export function setTaskCompletedAt(dbPath: string, id: number, iso: string): void {
  const db = new DatabaseSync(dbPath);
  try {
    db.exec('PRAGMA busy_timeout = 5000');
    const result = db.prepare('UPDATE task SET completed_at = ? WHERE id = ?').run(iso, id);
    if (result.changes !== 1) {
      throw new Error(`No hay una tarea con id ${id} (task) que mover en ${dbPath}.`);
    }
  } finally {
    db.close();
  }
}

/** La hora de fin que tiene guardada una tarea (`task.completed_at`), o `null` si no se completó. */
export function taskCompletedAt(dbPath: string, id: number): string | null {
  const db = new DatabaseSync(dbPath);
  try {
    db.exec('PRAGMA busy_timeout = 5000');
    const row = db.prepare('SELECT completed_at FROM task WHERE id = ?').get(id) as
      | { completed_at: string | null }
      | undefined;
    if (!row) throw new Error(`No hay una tarea con id ${id} (task) en ${dbPath}.`);
    return row.completed_at;
  } finally {
    db.close();
  }
}

/**
 * La fila entera de una tarea tal como está guardada (`task`, con todas sus columnas), o `undefined` si
 * ya no existe. Con ella una prueba comprueba que eliminar o recuperar una tarea no borra la fila ni toca
 * ningún otro campo (US-007).
 */
export function taskRow(dbPath: string, id: number): Record<string, unknown> | undefined {
  const db = new DatabaseSync(dbPath);
  try {
    db.exec('PRAGMA busy_timeout = 5000');
    const row = db.prepare('SELECT * FROM task WHERE id = ?').get(id);
    return row === undefined ? undefined : { ...row };
  } finally {
    db.close();
  }
}

/** La hora de eliminación que tiene guardada una tarea (`task.deleted_at`), o `null` si no se eliminó. */
export function taskDeletedAt(dbPath: string, id: number): string | null {
  const db = new DatabaseSync(dbPath);
  try {
    db.exec('PRAGMA busy_timeout = 5000');
    const row = db.prepare('SELECT deleted_at FROM task WHERE id = ?').get(id) as
      | { deleted_at: string | null }
      | undefined;
    if (!row) throw new Error(`No hay una tarea con id ${id} (task) en ${dbPath}.`);
    return row.deleted_at;
  } finally {
    db.close();
  }
}

/**
 * Vence las sesiones desde fuera, con el servidor en marcha: borra las filas de la tabla `session`.
 * La cookie del navegador sigue ahí, pero el servidor ya no la reconoce (como una sesión vencida).
 */
export function expireSessions(dbPath: string): void {
  const db = new DatabaseSync(dbPath);
  try {
    db.exec('PRAGMA busy_timeout = 5000');
    db.exec('DELETE FROM session');
  } finally {
    db.close();
  }
}
