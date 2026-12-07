use std::error::Error;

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

const PASSWORD: &str = "una frase larga y secreta";
const CLEARING_COOKIE: &str = "aes_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0";

/// App recién arrancada sobre una base de prueba con la cuenta `ana` ya creada.
struct TestApp {
    router: Router,
    pool: SqlitePool,
    _dir: TempDir,
}

struct Reply {
    status: StatusCode,
    headers: HeaderMap,
    text: String,
}

impl Reply {
    fn json(&self) -> Result<Value, Box<dyn Error>> {
        Ok(serde_json::from_str(&self.text)?)
    }

    fn header(&self, name: header::HeaderName) -> Option<&str> {
        self.headers.get(name).and_then(|value| value.to_str().ok())
    }

    fn cookie_pair(&self) -> Result<String, Box<dyn Error>> {
        let set_cookie = self.header(header::SET_COOKIE).ok_or("falta Set-Cookie")?;
        let pair = set_cookie.split(';').next().ok_or("Set-Cookie vacío")?;

        Ok(pair.to_string())
    }
}

async fn send(
    router: &Router,
    method: Method,
    uri: &str,
    cookie: Option<&str>,
    body: String,
) -> Result<Reply, Box<dyn Error>> {
    let mut builder = Request::builder().method(method).uri(uri);
    if body.starts_with('{') {
        builder = builder.header(header::CONTENT_TYPE, "application/json");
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

/// App con la cuenta `ana` creada; devuelve también la cookie de la creación.
async fn start_with_account() -> Result<(TestApp, String), Box<dyn Error>> {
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
        login: LoginPolicy::new(60),
    });
    let app = TestApp {
        router,
        pool,
        _dir: dir,
    };
    let created = send(
        &app.router,
        Method::POST,
        "/api/account",
        None,
        json!({ "username": "ana", "password": PASSWORD }).to_string(),
    )
    .await?;
    assert_eq!(created.status, StatusCode::CREATED, "{}", created.text);
    let cookie = created.cookie_pair()?;

    Ok((app, cookie))
}

async fn sign_out(router: &Router, cookie: Option<&str>) -> Result<Reply, Box<dyn Error>> {
    send(
        router,
        Method::DELETE,
        "/api/session",
        cookie,
        String::new(),
    )
    .await
}

async fn sign_in(router: &Router) -> Result<Reply, Box<dyn Error>> {
    send(
        router,
        Method::POST,
        "/api/session",
        None,
        json!({ "username": "ana", "password": PASSWORD }).to_string(),
    )
    .await
}

async fn session_view(router: &Router, cookie: &str) -> Result<Value, Box<dyn Error>> {
    let reply = send(
        router,
        Method::GET,
        "/api/session",
        Some(cookie),
        String::new(),
    )
    .await?;

    reply.json()
}

async fn session_rows(pool: &SqlitePool) -> Result<i64, Box<dyn Error>> {
    Ok(sqlx::query_scalar("SELECT COUNT(*) FROM session")
        .fetch_one(pool)
        .await?)
}

fn assert_cleared(reply: &Reply) {
    assert_eq!(reply.status, StatusCode::NO_CONTENT, "{}", reply.text);
    assert_eq!(reply.text, "");
    assert_eq!(reply.header(header::SET_COOKIE), Some(CLEARING_COOKIE));
}

#[tokio::test]
async fn signing_out_returns_204_without_body_and_clears_the_cookie() -> Result<(), Box<dyn Error>>
{
    let (app, cookie) = start_with_account().await?;

    let reply = sign_out(&app.router, Some(&cookie)).await?;

    assert_cleared(&reply);
    Ok(())
}

#[tokio::test]
async fn the_old_cookie_no_longer_identifies_anyone_and_the_row_is_gone()
-> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account().await?;
    assert_eq!(session_rows(&app.pool).await?, 1);

    sign_out(&app.router, Some(&cookie)).await?;

    let view = session_view(&app.router, &cookie).await?;
    assert_eq!(view, json!({ "accountExists": true, "username": null }));
    assert_eq!(session_rows(&app.pool).await?, 0);
    Ok(())
}

#[tokio::test]
async fn signing_out_leaves_the_other_sessions_valid() -> Result<(), Box<dyn Error>> {
    let (app, created_cookie) = start_with_account().await?;
    let other_cookie = sign_in(&app.router).await?.cookie_pair()?;

    sign_out(&app.router, Some(&created_cookie)).await?;

    assert_eq!(session_rows(&app.pool).await?, 1);
    assert_eq!(
        session_view(&app.router, &other_cookie).await?["username"],
        "ana"
    );
    assert_eq!(
        session_view(&app.router, &created_cookie).await?["username"],
        Value::Null
    );
    Ok(())
}

#[tokio::test]
async fn without_cookie_with_an_unknown_cookie_or_repeated_it_is_the_same_204()
-> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account().await?;

    let without_cookie = sign_out(&app.router, None).await?;
    let unknown = sign_out(&app.router, Some("aes_session=desconocida")).await?;
    let first = sign_out(&app.router, Some(&cookie)).await?;
    let repeated = sign_out(&app.router, Some(&cookie)).await?;

    for reply in [&without_cookie, &unknown, &first, &repeated] {
        assert_cleared(reply);
    }
    Ok(())
}

#[tokio::test]
async fn a_request_body_is_ignored() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account().await?;

    let reply = send(
        &app.router,
        Method::DELETE,
        "/api/session",
        Some(&cookie),
        json!({ "cualquier": "cosa" }).to_string(),
    )
    .await?;

    assert_cleared(&reply);
    assert_eq!(session_rows(&app.pool).await?, 0);
    Ok(())
}

#[tokio::test]
async fn with_the_database_down_it_is_503_without_set_cookie() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account().await?;
    app.pool.close().await;

    let reply = sign_out(&app.router, Some(&cookie)).await?;

    assert_eq!(reply.status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(reply.json()?["error"]["code"], "database_unavailable");
    assert!(reply.header(header::SET_COOKIE).is_none());
    Ok(())
}

#[tokio::test]
async fn after_signing_out_the_owner_can_sign_in_again() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account().await?;
    sign_out(&app.router, Some(&cookie)).await?;

    let reply = sign_in(&app.router).await?;

    assert_eq!(reply.status, StatusCode::OK, "{}", reply.text);
    let new_cookie = reply.cookie_pair()?;
    assert_eq!(
        session_view(&app.router, &new_cookie).await?["username"],
        "ana"
    );
    Ok(())
}
