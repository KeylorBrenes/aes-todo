use std::env;
use std::path::PathBuf;

const DEFAULT_DATABASE_URL: &str = "sqlite:aes-todo.db";
const DEFAULT_APP_ADDR: &str = "127.0.0.1:5080";
const DEFAULT_WEB_DIST: &str = "src/web/dist";
const DEFAULT_LOGIN_LOCKOUT_SECONDS: u64 = 60;

/// Configuración del servidor, leída una sola vez desde el entorno en `main`.
pub struct Config {
    pub database_url: String,
    pub app_addr: String,
    pub web_dist: PathBuf,
    pub login_lockout_seconds: u64,
}

impl Config {
    pub fn from_env() -> Self {
        Self {
            database_url: env::var("DATABASE_URL")
                .unwrap_or_else(|_| DEFAULT_DATABASE_URL.to_string()),
            app_addr: env::var("APP_ADDR").unwrap_or_else(|_| DEFAULT_APP_ADDR.to_string()),
            web_dist: env::var("WEB_DIST")
                .map(PathBuf::from)
                .unwrap_or_else(|_| PathBuf::from(DEFAULT_WEB_DIST)),
            login_lockout_seconds: lockout_seconds(env::var("LOGIN_LOCKOUT_SECONDS").ok()),
        }
    }
}

/// Segundos de bloqueo tras los fallos seguidos: el valor si es un entero mayor que 0; en
/// cualquier otro caso, el valor por defecto.
fn lockout_seconds(value: Option<String>) -> u64 {
    value
        .and_then(|text| text.trim().parse::<u64>().ok())
        .filter(|seconds| *seconds > 0)
        .unwrap_or(DEFAULT_LOGIN_LOCKOUT_SECONDS)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn el_bloqueo_usa_el_valor_si_es_un_entero_positivo() {
        assert_eq!(lockout_seconds(Some("3".to_string())), 3);
        assert_eq!(lockout_seconds(Some(" 120 ".to_string())), 120);
    }

    #[test]
    fn el_bloqueo_vale_60_si_falta_no_es_un_entero_o_es_cero() {
        for value in [
            None,
            Some(String::new()),
            Some("abc".to_string()),
            Some("0".to_string()),
            Some("-5".to_string()),
            Some("1.5".to_string()),
        ] {
            assert_eq!(lockout_seconds(value.clone()), 60, "valor: {value:?}");
        }
    }
}
