use axum::http::{HeaderMap, header};

use crate::domain::session::SessionToken;

const COOKIE_NAME: &str = "aes_session";

/// 400 días en segundos: el máximo que aceptan los navegadores para `Max-Age`.
const MAX_AGE_SECONDS: u32 = 400 * 24 * 60 * 60;

/// Valor de la cookie `aes_session` en cualquiera de las cabeceras `Cookie`, si viene.
pub(crate) fn read(headers: &HeaderMap) -> Option<SessionToken> {
    headers
        .get_all(header::COOKIE)
        .iter()
        .filter_map(|value| value.to_str().ok())
        .flat_map(|line| line.split(';'))
        .find_map(|pair| {
            pair.trim()
                .strip_prefix(COOKIE_NAME)
                .and_then(|rest| rest.strip_prefix('='))
        })
        .map(SessionToken::from_cookie_value)
}

/// Valor de `Set-Cookie` de la sesión: dura `MAX_AGE_SECONDS` y no lleva `Expires`.
pub(crate) fn set_cookie(token: &SessionToken) -> String {
    format!(
        "{COOKIE_NAME}={}; HttpOnly; SameSite=Strict; Path=/; Max-Age={MAX_AGE_SECONDS}",
        token.value()
    )
}

/// Valor de `Set-Cookie` que borra la cookie de la sesión: mismos atributos, valor vacío y
/// `Max-Age=0`.
pub(crate) fn clear_cookie() -> String {
    format!("{COOKIE_NAME}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0")
}
