use sqlx::SqlitePool;

use crate::domain::task::{Task, TaskText};

/// Guarda la tarea y devuelve lo que quedó en la base.
pub async fn create(pool: &SqlitePool, text: &TaskText) -> Result<Task, sqlx::Error> {
    let (id, text): (i64, String) =
        sqlx::query_as("INSERT INTO task (text) VALUES (?) RETURNING id, text")
            .bind(text.as_str())
            .fetch_one(pool)
            .await?;

    Ok(Task { id, text })
}

/// Todas las tareas, la más reciente primero.
pub async fn list(pool: &SqlitePool) -> Result<Vec<Task>, sqlx::Error> {
    let rows: Vec<(i64, String)> = sqlx::query_as("SELECT id, text FROM task ORDER BY id DESC")
        .fetch_all(pool)
        .await?;

    Ok(rows
        .into_iter()
        .map(|(id, text)| Task { id, text })
        .collect())
}
