use std::sync::Arc;

use axum::Json;
use axum::extract::State;
use axum::extract::rejection::JsonRejection;
use axum::http::header;
use serde::{Deserialize, Serialize};
use tokio::sync::Mutex;

use super::AppState;
use super::error::ApiError;
use super::session_cookie;
use crate::domain::account::{MAX_FAILED_SIGN_INS, credentials_match};
use crate::domain::session::SessionToken;
use crate::store::{account, login_attempts};

/// Lo que el inicio de sesión necesita del entorno: cuánto dura el bloqueo y un candado que
/// deja pasar un intento a la vez, para que intentos simultáneos no prueben más contraseñas
/// de las permitidas antes del bloqueo.
#[derive(Clone)]
pub struct LoginPolicy {
    lockout_seconds: u64,
    one_attempt_at_a_time: Arc<Mutex<()>>,
}

impl LoginPolicy {
    pub fn new(lockout_seconds: u64) -> Self {
        Self {
            lockout_seconds,
            one_attempt_at_a_time: Arc::new(Mutex::new(())),
        }
    }
}

#[derive(Deserialize)]
pub(crate) struct SignInBody {
    username: String,
    password: String,
}

#[derive(Serialize)]
pub(crate) struct SignedInBody {
    username: String,
}

type SignedIn = ([(header::HeaderName, String); 1], Json<SignedInBody>);

/// `POST /api/session`: inicia una sesión nueva en este navegador, o rechaza el intento.
pub(crate) async fn sign_in(
    State(state): State<AppState>,
    body: Result<Json<SignInBody>, JsonRejection>,
) -> Result<SignedIn, ApiError> {
    let Json(body) = body.map_err(|_| ApiError::invalid_body())?;
    let _attempt = state.login.one_attempt_at_a_time.lock().await;

    if let Some(seconds) = login_attempts::locked_for(&state.pool)
        .await
        .map_err(database_unavailable)?
    {
        return Err(ApiError::too_many_attempts(seconds));
    }

    let (stored_username, stored_hash) = account::credentials(&state.pool)
        .await
        .map_err(database_unavailable)?
        .ok_or_else(ApiError::invalid_credentials)?;

    let matches = verify(stored_username.clone(), stored_hash, body).await?;
    if !matches {
        return Err(rejection_after_failure(&state).await);
    }

    login_attempts::clear(&state.pool)
        .await
        .map_err(database_unavailable)?;
    let token = SessionToken::generate().map_err(|error| {
        tracing::error!(%error, "no se pudo generar el token de sesión");
        ApiError::internal()
    })?;
    account::create_session(&state.pool, &token.hash())
        .await
        .map_err(database_unavailable)?;

    Ok((
        [(header::SET_COOKIE, session_cookie::set_cookie(&token))],
        Json(SignedInBody {
            username: stored_username,
        }),
    ))
}

/// Cuenta el fallo y devuelve el error que le toca: el bloqueo si fue el último permitido, y si
/// no, las credenciales incorrectas.
async fn rejection_after_failure(state: &AppState) -> ApiError {
    match login_attempts::record_failure(
        &state.pool,
        MAX_FAILED_SIGN_INS,
        state.login.lockout_seconds,
    )
    .await
    {
        Ok(Some(seconds)) => ApiError::too_many_attempts(seconds),
        Ok(None) => ApiError::invalid_credentials(),
        Err(error) => database_unavailable(error),
    }
}

/// Verifica las credenciales fuera del hilo asíncrono: Argon2id tarda decenas de milisegundos.
async fn verify(
    stored_username: String,
    stored_hash: String,
    body: SignInBody,
) -> Result<bool, ApiError> {
    tokio::task::spawn_blocking(move || {
        credentials_match(
            &stored_username,
            &stored_hash,
            &body.username,
            &body.password,
        )
    })
    .await
    .map_err(|error| {
        tracing::error!(%error, "falló la tarea que verifica las credenciales");
        ApiError::internal()
    })?
    .map_err(|error| {
        tracing::error!(%error, "no se pudo verificar la contraseña contra el hash guardado");
        ApiError::internal()
    })
}

fn database_unavailable(error: sqlx::Error) -> ApiError {
    tracing::error!(%error, "no se pudo consultar el inicio de sesión");
    ApiError::database_unavailable("La base de datos no responde")
}
