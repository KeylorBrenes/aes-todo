use axum::Json;
use axum::extract::State;
use axum::http::{HeaderMap, StatusCode, header};
use serde::Serialize;

use super::AppState;
use super::error::ApiError;
use super::session_cookie;
use crate::store::account;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SessionBody {
    account_exists: bool,
    username: Option<String>,
}

/// `GET /api/session`: si la cuenta existe y quién tiene sesión en este navegador. Con una
/// sesión válida renueva la cookie, con el mismo valor, para que su plazo cuente desde hoy.
pub(crate) async fn get_session(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<(Option<[(header::HeaderName, String); 1]>, Json<SessionBody>), ApiError> {
    let exists = account::account_exists(&state.pool)
        .await
        .map_err(database_unavailable)?;

    let (username, token) = match session_cookie::read(&headers) {
        Some(token) if exists => {
            let username = account::session_username(&state.pool, &token.hash())
                .await
                .map_err(database_unavailable)?;
            (username, Some(token))
        }
        _ => (None, None),
    };
    let renewal = token
        .filter(|_| username.is_some())
        .map(|token| [(header::SET_COOKIE, session_cookie::set_cookie(&token))]);

    Ok((
        renewal,
        Json(SessionBody {
            account_exists: exists,
            username,
        }),
    ))
}

/// `DELETE /api/session`: borra la sesión de la cookie, si viene, y la cookie. Es idempotente.
pub(crate) async fn sign_out(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<(StatusCode, [(header::HeaderName, String); 1]), ApiError> {
    if let Some(token) = session_cookie::read(&headers) {
        account::delete_session(&state.pool, &token.hash())
            .await
            .map_err(|error| {
                tracing::error!(%error, "no se pudo cerrar la sesión");
                ApiError::database_unavailable("La base de datos no responde")
            })?;
    }

    Ok((
        StatusCode::NO_CONTENT,
        [(header::SET_COOKIE, session_cookie::clear_cookie())],
    ))
}

fn database_unavailable(error: sqlx::Error) -> ApiError {
    tracing::error!(%error, "no se pudo consultar la sesión");
    ApiError::database_unavailable("La base de datos no responde")
}
