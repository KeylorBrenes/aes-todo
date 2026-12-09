use sqlx::SqlitePool;

use crate::domain::task::{Task, TaskText};

/// Guarda la tarea y devuelve lo que quedó en la base, con la fecha que fijó la base.
pub async fn create(pool: &SqlitePool, text: &TaskText) -> Result<Task, sqlx::Error> {
    let (id, text, created_at): (i64, String, String) =
        sqlx::query_as("INSERT INTO task (text) VALUES (?) RETURNING id, text, created_at")
            .bind(text.as_str())
            .fetch_one(pool)
            .await?;

    Ok(Task {
        id,
        text,
        created_at,
    })
}

/// Todas las tareas, la más reciente primero.
pub async fn list(pool: &SqlitePool) -> Result<Vec<Task>, sqlx::Error> {
    let rows: Vec<(i64, String, String)> =
        sqlx::query_as("SELECT id, text, created_at FROM task ORDER BY id DESC")
            .fetch_all(pool)
            .await?;

    Ok(rows
        .into_iter()
        .map(|(id, text, created_at)| Task {
            id,
            text,
            created_at,
        })
        .collect())
}
