use axum::extract::FromRequestParts;
use axum::http::request::Parts;

use super::AppState;
use super::error::ApiError;
use super::session_cookie;
use crate::store::account;

/// Extractor que deja pasar solo a quien trae una sesión guardada. Un handler lo pide como
/// primer argumento: sin sesión responde 401 antes de leer el cuerpo.
pub(crate) struct SignedIn;

impl FromRequestParts<AppState> for SignedIn {
    type Rejection = ApiError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let token = session_cookie::read(&parts.headers).ok_or_else(ApiError::unauthorized)?;

        account::session_username(&state.pool, &token.hash())
            .await
            .map_err(|error| {
                tracing::error!(%error, "no se pudo comprobar la sesión");
                ApiError::database_unavailable("La base de datos no responde")
            })?
            .map(|_| SignedIn)
            .ok_or_else(ApiError::unauthorized)
    }
}
