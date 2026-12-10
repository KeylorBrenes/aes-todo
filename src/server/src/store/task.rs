use sqlx::SqlitePool;

use crate::domain::task::{Task, TaskText};

type TaskRow = (
    i64,
    String,
    String,
    Option<String>,
    Option<String>,
    Option<String>,
);

fn task_of((id, text, created_at, started_at, completed_at, deleted_at): TaskRow) -> Task {
    Task {
        id,
        text,
        created_at,
        started_at,
        completed_at,
        deleted_at,
    }
}

/// Guarda la tarea y devuelve lo que quedó en la base, con la fecha que fijó la base.
pub async fn create(pool: &SqlitePool, text: &TaskText) -> Result<Task, sqlx::Error> {
    let row: TaskRow = sqlx::query_as(
        "INSERT INTO task (text) VALUES (?) \
         RETURNING id, text, created_at, started_at, completed_at, deleted_at",
    )
    .bind(text.as_str())
    .fetch_one(pool)
    .await?;

    Ok(task_of(row))
}

/// Las tareas no eliminadas, la más reciente primero.
pub async fn list(pool: &SqlitePool) -> Result<Vec<Task>, sqlx::Error> {
    let rows: Vec<TaskRow> = sqlx::query_as(
        "SELECT id, text, created_at, started_at, completed_at, deleted_at \
         FROM task WHERE deleted_at IS NULL ORDER BY id DESC",
    )
    .fetch_all(pool)
    .await?;

    Ok(rows.into_iter().map(task_of).collect())
}

/// Cambia el texto de la tarea y devuelve lo que quedó en la base; `None` si no existe o está
/// eliminada.
/// Las fechas no cambian.
pub async fn update(
    pool: &SqlitePool,
    id: i64,
    text: &TaskText,
) -> Result<Option<Task>, sqlx::Error> {
    let row: Option<TaskRow> = sqlx::query_as(
        "UPDATE task SET text = ? WHERE id = ? AND deleted_at IS NULL \
         RETURNING id, text, created_at, started_at, completed_at, deleted_at",
    )
    .bind(text.as_str())
    .bind(id)
    .fetch_optional(pool)
    .await?;

    Ok(row.map(task_of))
}

/// Inicia la tarea con la hora de la base y la devuelve; si ya estaba iniciada conserva su hora.
/// Una sola sentencia, así que dos inicios a la vez no pueden cambiarla. Una tarea completada no
/// se inicia: se devuelve como está. `None` si no existe o está eliminada.
pub async fn start(pool: &SqlitePool, id: i64) -> Result<Option<Task>, sqlx::Error> {
    let row: Option<TaskRow> = sqlx::query_as(
        "UPDATE task \
         SET started_at = CASE WHEN completed_at IS NULL \
             THEN COALESCE(started_at, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) \
             ELSE started_at END \
         WHERE id = ? AND deleted_at IS NULL \
         RETURNING id, text, created_at, started_at, completed_at, deleted_at",
    )
    .bind(id)
    .fetch_optional(pool)
    .await?;

    Ok(row.map(task_of))
}

/// Completa la tarea con la hora de la base y la devuelve; si ya estaba completada conserva su
/// hora. Una sola sentencia, así que dos completados a la vez no pueden cambiarla. No toca el
/// inicio. `None` si no existe o está eliminada.
pub async fn complete(pool: &SqlitePool, id: i64) -> Result<Option<Task>, sqlx::Error> {
    let row: Option<TaskRow> = sqlx::query_as(
        "UPDATE task \
         SET completed_at = COALESCE(completed_at, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) \
         WHERE id = ? AND deleted_at IS NULL \
         RETURNING id, text, created_at, started_at, completed_at, deleted_at",
    )
    .bind(id)
    .fetch_optional(pool)
    .await?;

    Ok(row.map(task_of))
}

/// Borra la hora de inicio de la tarea y la devuelve como quedó. Una tarea completada se devuelve
/// sin cambiar. Una sola sentencia, así que un completado a la vez no puede dejar una tarea
/// completada sin inicio. `None` si no existe o está eliminada.
pub async fn unstart(pool: &SqlitePool, id: i64) -> Result<Option<Task>, sqlx::Error> {
    let row: Option<TaskRow> = sqlx::query_as(
        "UPDATE task \
         SET started_at = CASE WHEN completed_at IS NULL THEN NULL ELSE started_at END \
         WHERE id = ? AND deleted_at IS NULL \
         RETURNING id, text, created_at, started_at, completed_at, deleted_at",
    )
    .bind(id)
    .fetch_optional(pool)
    .await?;

    Ok(row.map(task_of))
}

/// Manda la tarea a la papelera con la hora de la base y la devuelve; si ya estaba eliminada
/// conserva su hora. La fila no se borra. Una sola sentencia, así que dos eliminaciones a la vez
/// no pueden cambiarla. `None` si no existe.
pub async fn delete(pool: &SqlitePool, id: i64) -> Result<Option<Task>, sqlx::Error> {
    let row: Option<TaskRow> = sqlx::query_as(
        "UPDATE task \
         SET deleted_at = COALESCE(deleted_at, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) \
         WHERE id = ? \
         RETURNING id, text, created_at, started_at, completed_at, deleted_at",
    )
    .bind(id)
    .fetch_optional(pool)
    .await?;

    Ok(row.map(task_of))
}

/// Saca la tarea de la papelera y la devuelve; una tarea que no estaba eliminada se devuelve sin
/// cambios. `None` si no existe.
pub async fn restore(pool: &SqlitePool, id: i64) -> Result<Option<Task>, sqlx::Error> {
    let row: Option<TaskRow> = sqlx::query_as(
        "UPDATE task SET deleted_at = NULL WHERE id = ? \
         RETURNING id, text, created_at, started_at, completed_at, deleted_at",
    )
    .bind(id)
    .fetch_optional(pool)
    .await?;

    Ok(row.map(task_of))
}
