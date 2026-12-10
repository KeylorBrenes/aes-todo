use std::collections::BTreeMap;

use axum::Json;
use axum::extract::rejection::JsonRejection;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use serde::{Deserialize, Serialize};

use super::AppState;
use super::error::ApiError;
use super::signed_in::SignedIn;
use crate::domain::task::{Task, TaskText, TaskTextError};
use crate::store::task;

#[derive(Deserialize)]
pub(crate) struct CreateTaskBody {
    text: String,
}

#[derive(Deserialize)]
pub(crate) struct UpdateTaskBody {
    text: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct TaskBody {
    id: i64,
    text: String,
    created_at: String,
    started_at: Option<String>,
    completed_at: Option<String>,
    deleted_at: Option<String>,
}

#[derive(Serialize)]
pub(crate) struct TaskListBody {
    tasks: Vec<TaskBody>,
}

impl From<Task> for TaskBody {
    fn from(task: Task) -> Self {
        Self {
            id: task.id,
            text: task.text,
            created_at: task.created_at,
            started_at: task.started_at,
            completed_at: task.completed_at,
            deleted_at: task.deleted_at,
        }
    }
}

/// `GET /api/tasks`: las tareas, la más reciente primero.
pub(crate) async fn list_tasks(
    _: SignedIn,
    State(state): State<AppState>,
) -> Result<Json<TaskListBody>, ApiError> {
    let tasks = task::list(&state.pool).await.map_err(|error| {
        tracing::error!(%error, "no se pudieron consultar las tareas");
        ApiError::database_unavailable("La base de datos no responde")
    })?;

    Ok(Json(TaskListBody {
        tasks: tasks.into_iter().map(TaskBody::from).collect(),
    }))
}

/// `POST /api/tasks`: guarda una tarea con el texto normalizado.
pub(crate) async fn create_task(
    _: SignedIn,
    State(state): State<AppState>,
    body: Result<Json<CreateTaskBody>, JsonRejection>,
) -> Result<(StatusCode, Json<TaskBody>), ApiError> {
    let Json(body) = body.map_err(|_| ApiError::invalid_body())?;
    let text = TaskText::parse(&body.text).map_err(text_error)?;

    let created = task::create(&state.pool, &text).await.map_err(|error| {
        tracing::error!(%error, "no se pudo guardar la tarea");
        ApiError::database_unavailable("La base de datos no responde")
    })?;

    Ok((StatusCode::CREATED, Json(TaskBody::from(created))))
}

/// `PATCH /api/tasks/{id}`: cambia el texto de la tarea con las reglas de la creación.
pub(crate) async fn update_task(
    _: SignedIn,
    State(state): State<AppState>,
    Path(raw): Path<String>,
    body: Result<Json<UpdateTaskBody>, JsonRejection>,
) -> Result<Json<TaskBody>, ApiError> {
    let id = task_id(&raw)?;
    let Json(body) = body.map_err(|_| ApiError::invalid_body())?;
    let text = TaskText::parse(&body.text).map_err(text_error)?;

    let updated = task::update(&state.pool, id, &text)
        .await
        .map_err(|error| {
            tracing::error!(%error, "no se pudo guardar el texto de la tarea");
            ApiError::database_unavailable("La base de datos no responde")
        })?;

    updated
        .map(|task| Json(TaskBody::from(task)))
        .ok_or_else(task_not_found)
}

/// `POST /api/tasks/{id}/start`: inicia la tarea con la hora de la base; si ya estaba iniciada,
/// devuelve la hora de siempre. Un `id` que no es un entero positivo no existe.
pub(crate) async fn start_task(
    _: SignedIn,
    State(state): State<AppState>,
    Path(raw): Path<String>,
) -> Result<Json<TaskBody>, ApiError> {
    let id = task_id(&raw)?;

    let started = task::start(&state.pool, id).await.map_err(|error| {
        tracing::error!(%error, "no se pudo iniciar la tarea");
        ApiError::database_unavailable("La base de datos no responde")
    })?;

    started
        .map(|task| Json(TaskBody::from(task)))
        .ok_or_else(task_not_found)
}

/// `POST /api/tasks/{id}/complete`: completa la tarea, iniciada o no, con la hora de la base; si
/// ya estaba completada, devuelve la hora de siempre. Un `id` que no es un entero positivo no
/// existe.
pub(crate) async fn complete_task(
    _: SignedIn,
    State(state): State<AppState>,
    Path(raw): Path<String>,
) -> Result<Json<TaskBody>, ApiError> {
    let id = task_id(&raw)?;

    let completed = task::complete(&state.pool, id).await.map_err(|error| {
        tracing::error!(%error, "no se pudo completar la tarea");
        ApiError::database_unavailable("La base de datos no responde")
    })?;

    completed
        .map(|task| Json(TaskBody::from(task)))
        .ok_or_else(task_not_found)
}

/// `POST /api/tasks/{id}/unstart`: borra la hora de inicio de una tarea sin completar; una tarea
/// completada responde 409 y no cambia. Un `id` que no es un entero positivo no existe.
pub(crate) async fn unstart_task(
    _: SignedIn,
    State(state): State<AppState>,
    Path(raw): Path<String>,
) -> Result<Json<TaskBody>, ApiError> {
    let id = task_id(&raw)?;

    let unstarted = task::unstart(&state.pool, id).await.map_err(|error| {
        tracing::error!(%error, "no se pudo deshacer el inicio de la tarea");
        ApiError::database_unavailable("La base de datos no responde")
    })?;

    let task = unstarted.ok_or_else(task_not_found)?;
    if task.completed_at.is_some() {
        return Err(ApiError::task_completed());
    }

    Ok(Json(TaskBody::from(task)))
}

/// `POST /api/tasks/{id}/delete`: manda la tarea a la papelera con la hora de la base; si ya
/// estaba eliminada, devuelve la hora de siempre. Un `id` que no es un entero positivo no existe.
pub(crate) async fn delete_task(
    _: SignedIn,
    State(state): State<AppState>,
    Path(raw): Path<String>,
) -> Result<Json<TaskBody>, ApiError> {
    let id = task_id(&raw)?;

    let deleted = task::delete(&state.pool, id).await.map_err(|error| {
        tracing::error!(%error, "no se pudo eliminar la tarea");
        ApiError::database_unavailable("La base de datos no responde")
    })?;

    deleted
        .map(|task| Json(TaskBody::from(task)))
        .ok_or_else(task_not_found)
}

/// `POST /api/tasks/{id}/restore`: saca la tarea de la papelera; una tarea que no estaba eliminada
/// responde 200 sin cambios. Un `id` que no es un entero positivo no existe.
pub(crate) async fn restore_task(
    _: SignedIn,
    State(state): State<AppState>,
    Path(raw): Path<String>,
) -> Result<Json<TaskBody>, ApiError> {
    let id = task_id(&raw)?;

    let restored = task::restore(&state.pool, id).await.map_err(|error| {
        tracing::error!(%error, "no se pudo restaurar la tarea");
        ApiError::database_unavailable("La base de datos no responde")
    })?;

    restored
        .map(|task| Json(TaskBody::from(task)))
        .ok_or_else(task_not_found)
}

fn task_not_found() -> ApiError {
    ApiError::not_found("La tarea no existe")
}

/// El `id` de una tarea en la ruta: solo `[1-9][0-9]*`; cualquier otra forma no existe.
fn task_id(raw: &str) -> Result<i64, ApiError> {
    let starts_with_nonzero_digit = raw
        .bytes()
        .next()
        .is_some_and(|b| (b'1'..=b'9').contains(&b));
    if !starts_with_nonzero_digit || !raw.bytes().all(|b| b.is_ascii_digit()) {
        return Err(task_not_found());
    }
    raw.parse::<i64>().map_err(|_| task_not_found())
}

/// El error de validación de un texto de tarea, con el código que ve el cliente.
fn text_error(error: TaskTextError) -> ApiError {
    let code = match error {
        TaskTextError::Required => "required",
        TaskTextError::TooLong => "length",
    };
    ApiError::validation_failed(BTreeMap::from([("text", code)]))
}
