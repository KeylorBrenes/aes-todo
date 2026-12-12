mod account;
mod error;
mod health;
mod labels;
pub mod login;
mod session;
mod session_cookie;
mod signed_in;
mod tasks;

use std::path::PathBuf;

use axum::Router;
use axum::routing::{any, get, patch, post};
use sqlx::SqlitePool;
use tower_http::services::{ServeDir, ServeFile};

use self::error::ApiError;
use self::login::LoginPolicy;

/// Dependencias que comparten los handlers HTTP.
#[derive(Clone)]
pub struct AppState {
    pub pool: SqlitePool,
    pub web_dist: PathBuf,
    pub login: LoginPolicy,
}

/// Construye el router: `/api/health`, `/api/session`, `/api/account`, `/api/tasks`,
/// `/api/tasks/{id}`, `/api/tasks/{id}/start`, `/api/tasks/{id}/complete`,
/// `/api/tasks/{id}/unstart`, `/api/tasks/{id}/delete`, `/api/tasks/{id}/restore`, `/api/labels`,
/// el 404 uniforme de `/api/*` y la web compilada.
pub fn app(state: AppState) -> Router {
    let index = state.web_dist.join("index.html");
    let assets = ServeDir::new(&state.web_dist).fallback(ServeFile::new(index));
    let api = Router::new()
        .route("/health", get(health::health))
        .route(
            "/session",
            get(session::get_session)
                .post(login::sign_in)
                .delete(session::sign_out),
        )
        .route("/account", post(account::create_account))
        .route("/tasks", get(tasks::list_tasks).post(tasks::create_task))
        .route("/tasks/{id}", patch(tasks::update_task))
        .route("/tasks/{id}/start", post(tasks::start_task))
        .route("/tasks/{id}/complete", post(tasks::complete_task))
        .route("/tasks/{id}/unstart", post(tasks::unstart_task))
        .route("/tasks/{id}/delete", post(tasks::delete_task))
        .route("/tasks/{id}/restore", post(tasks::restore_task))
        .route(
            "/labels",
            get(labels::list_labels).post(labels::create_label),
        )
        .fallback(api_not_found)
        .method_not_allowed_fallback(api_method_not_allowed);

    Router::new()
        // `nest` no cubre `/api/` (el comodín exige un resto no vacío).
        .route("/api/", any(api_not_found))
        .nest("/api", api)
        .fallback_service(assets)
        .with_state(state)
}

async fn api_not_found() -> ApiError {
    ApiError::not_found("La ruta solicitada no existe")
}

async fn api_method_not_allowed() -> ApiError {
    ApiError::method_not_allowed("El método no está permitido para esta ruta")
}
