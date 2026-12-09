use sqlx::SqlitePool;

use crate::domain::label::{Label, LabelColor, LabelName};

/// Por qué no se pudo guardar una etiqueta.
#[derive(Debug)]
pub enum CreateLabelError {
    /// Ya hay una etiqueta con ese nombre (la unicidad de `name_key`).
    Taken,
    Database(sqlx::Error),
}

impl From<sqlx::Error> for CreateLabelError {
    fn from(error: sqlx::Error) -> Self {
        match &error {
            sqlx::Error::Database(db) if db.is_unique_violation() => Self::Taken,
            _ => Self::Database(error),
        }
    }
}

/// Guarda la etiqueta con su clave de comparación y devuelve lo que quedó en la base.
pub async fn create(
    pool: &SqlitePool,
    name: &LabelName,
    color: LabelColor,
) -> Result<Label, CreateLabelError> {
    let (id, name, color): (i64, String, String) = sqlx::query_as(
        "INSERT INTO label (name, name_key, color) VALUES (?, ?, ?) RETURNING id, name, color",
    )
    .bind(name.as_str())
    .bind(name.key())
    .bind(color.as_str())
    .fetch_one(pool)
    .await?;

    Ok(Label { id, name, color })
}

/// Todas las etiquetas, por `id` ascendente.
pub async fn list(pool: &SqlitePool) -> Result<Vec<Label>, sqlx::Error> {
    let rows: Vec<(i64, String, String)> =
        sqlx::query_as("SELECT id, name, color FROM label ORDER BY id ASC")
            .fetch_all(pool)
            .await?;

    Ok(rows
        .into_iter()
        .map(|(id, name, color)| Label { id, name, color })
        .collect())
}
