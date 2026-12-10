//! Helpers compartidos por las pruebas del servidor.
//!
//! Cada archivo de `tests/` es un crate distinto que compila este módulo entero
//! y usa solo una parte, así que se permite el código no usado en cada crate.
#![allow(dead_code)]

use std::error::Error;
use std::path::PathBuf;

use aes_todo_server::http::login::LoginPolicy;
use aes_todo_server::http::{AppState, app};
use aes_todo_server::store;
use axum::Router;
use axum::body::Body;
use axum::http::{HeaderMap, Method, Request, StatusCode, header};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use sqlx::SqlitePool;
use tempfile::TempDir;
use tower::ServiceExt;

pub const PASSWORD: &str = "una frase larga y secreta";
pub const LOCKOUT_SECONDS: u64 = 60;

/// App recién arrancada sobre una base de prueba sin cuenta.
pub struct TestApp {
    pub router: Router,
    pub pool: SqlitePool,
    pub db_path: PathBuf,
    _dir: TempDir,
}

pub struct Reply {
    pub status: StatusCode,
    pub headers: HeaderMap,
    pub text: String,
}

impl Reply {
    pub fn json(&self) -> Result<Value, Box<dyn Error>> {
        Ok(serde_json::from_str(&self.text)?)
    }

    pub fn header(&self, name: header::HeaderName) -> Option<&str> {
        self.headers.get(name).and_then(|value| value.to_str().ok())
    }

    pub fn cookie_pair(&self) -> Result<String, Box<dyn Error>> {
        let set_cookie = self.header(header::SET_COOKIE).ok_or("falta Set-Cookie")?;
        let pair = set_cookie.split(';').next().ok_or("Set-Cookie vacío")?;

        Ok(pair.to_string())
    }
}

pub async fn start() -> Result<TestApp, Box<dyn Error>> {
    start_with_lockout(LOCKOUT_SECONDS).await
}

/// Arranca la app sobre una base de prueba nueva.
pub async fn start_with_lockout(lockout_seconds: u64) -> Result<TestApp, Box<dyn Error>> {
    let dir = TempDir::new()?;
    let db_path = dir.path().join("aes-todo.db");
    let web_dist = dir.path().join("web");
    std::fs::create_dir(&web_dist)?;
    std::fs::write(
        web_dist.join("index.html"),
        "<!doctype html><html lang=\"es\"><title>aes-todo</title></html>",
    )?;
    let url = format!("sqlite:{}", db_path.display());
    let pool = store::open(&url).await?;
    let router = app(AppState {
        pool: pool.clone(),
        web_dist,
        login: LoginPolicy::new(lockout_seconds),
    });

    Ok(TestApp {
        router,
        pool,
        db_path,
        _dir: dir,
    })
}

/// App con la cuenta `ana` ya creada; devuelve también la cookie de la creación.
pub async fn start_with_account(lockout_seconds: u64) -> Result<(TestApp, String), Box<dyn Error>> {
    let app = start_with_lockout(lockout_seconds).await?;
    let created = send(
        &app.router,
        Method::POST,
        "/api/account",
        Some("application/json"),
        None,
        credentials("ana", PASSWORD).to_string(),
    )
    .await?;
    assert_eq!(created.status, StatusCode::CREATED, "{}", created.text);
    let cookie = created.cookie_pair()?;

    Ok((app, cookie))
}

pub async fn send(
    router: &Router,
    method: Method,
    uri: &str,
    content_type: Option<&str>,
    cookie: Option<&str>,
    body: String,
) -> Result<Reply, Box<dyn Error>> {
    let mut builder = Request::builder().method(method).uri(uri);
    if let Some(content_type) = content_type {
        builder = builder.header(header::CONTENT_TYPE, content_type);
    }
    if let Some(cookie) = cookie {
        builder = builder.header(header::COOKIE, cookie);
    }
    let response = router
        .clone()
        .oneshot(builder.body(Body::from(body))?)
        .await?;
    let status = response.status();
    let headers = response.headers().clone();
    let bytes = response.into_body().collect().await?.to_bytes();

    Ok(Reply {
        status,
        headers,
        text: String::from_utf8(bytes.to_vec())?,
    })
}

pub fn credentials(username: &str, password: &str) -> Value {
    json!({ "username": username, "password": password })
}

pub async fn sign_in(
    router: &Router,
    username: &str,
    password: &str,
) -> Result<Reply, Box<dyn Error>> {
    send(
        router,
        Method::POST,
        "/api/session",
        Some("application/json"),
        None,
        credentials(username, password).to_string(),
    )
    .await
}

pub async fn get_session(router: &Router, cookie: Option<&str>) -> Result<Reply, Box<dyn Error>> {
    send(
        router,
        Method::GET,
        "/api/session",
        None,
        cookie,
        String::new(),
    )
    .await
}

/// App con la cuenta `ana` creada y su cookie de sesión, con el bloqueo por defecto.
pub async fn signed_in_app() -> Result<(TestApp, String), Box<dyn Error>> {
    start_with_account(LOCKOUT_SECONDS).await
}

/// El `error.code` del cuerpo de una respuesta de error.
pub fn error_code(reply: &Reply) -> Result<String, Box<dyn Error>> {
    Ok(reply.json()?["error"]["code"]
        .as_str()
        .ok_or("falta error.code")?
        .to_string())
}

pub async fn session_rows(pool: &SqlitePool) -> Result<i64, Box<dyn Error>> {
    let total = sqlx::query_scalar("SELECT COUNT(*) FROM session")
        .fetch_one(pool)
        .await?;

    Ok(total)
}

/// La fecha con cada dígito reemplazado por `9`: compara solo su forma.
pub fn shape(date: &str) -> String {
    date.chars()
        .map(|c| if c.is_ascii_digit() { '9' } else { c })
        .collect()
}

/// Anota una tarea con la sesión dada y comprueba que el servidor la crea.
pub async fn add_task(app: &TestApp, cookie: &str, text: &str) -> Result<(), Box<dyn Error>> {
    let reply = send(
        &app.router,
        Method::POST,
        "/api/tasks",
        Some("application/json"),
        Some(cookie),
        json!({ "text": text }).to_string(),
    )
    .await?;
    assert_eq!(reply.status, StatusCode::CREATED, "{}", reply.text);
    Ok(())
}

/// Una petición a la ruta completa de una tarea; con cuerpo, lo manda como JSON.
pub async fn task_action(
    router: &Router,
    cookie: Option<&str>,
    method: Method,
    path: &str,
    body: String,
) -> Result<Reply, Box<dyn Error>> {
    let content_type = (!body.is_empty()).then_some("application/json");

    send(router, method, path, content_type, cookie, body).await
}

/// Una petición a `/api/tasks/{id}/start`, con el método y el cuerpo dados.
pub async fn start_call(
    router: &Router,
    cookie: Option<&str>,
    method: Method,
    id: &str,
    body: String,
) -> Result<Reply, Box<dyn Error>> {
    let path = format!("/api/tasks/{id}/start");

    task_action(router, cookie, method, &path, body).await
}

/// `POST /api/tasks/{id}/start` sin cuerpo.
pub async fn start_request(
    router: &Router,
    cookie: Option<&str>,
    id: &str,
) -> Result<Reply, Box<dyn Error>> {
    start_call(router, cookie, Method::POST, id, String::new()).await
}

/// El cuerpo de `GET /api/tasks` con la sesión dada.
pub async fn list_tasks(router: &Router, cookie: &str) -> Result<Value, Box<dyn Error>> {
    let reply = send(
        router,
        Method::GET,
        "/api/tasks",
        None,
        Some(cookie),
        String::new(),
    )
    .await?;

    reply.json()
}

/// Lo que guarda la base de una tarea: su inicio, su fin y su eliminación.
pub type StoredDates = (Option<String>, Option<String>, Option<String>);

pub async fn stored_dates(pool: &SqlitePool, id: i64) -> Result<StoredDates, Box<dyn Error>> {
    Ok(
        sqlx::query_as("SELECT started_at, completed_at, deleted_at FROM task WHERE id = ?")
            .bind(id)
            .fetch_one(pool)
            .await?,
    )
}
