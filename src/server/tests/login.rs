use std::error::Error;
use std::time::Duration;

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
const WRONG_PASSWORD: &str = "otra frase larga y distinta";
const LOCKOUT_SECONDS: u64 = 60;

/// App recién arrancada sobre una base temporal sin cuenta.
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

async fn start(lockout_seconds: u64) -> Result<TestApp, Box<dyn Error>> {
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
        _dir: dir,
    })
}

/// App con la cuenta `ana` ya creada; devuelve también la cookie de la creación.
async fn start_with_account(lockout_seconds: u64) -> Result<(TestApp, String), Box<dyn Error>> {
    let app = start(lockout_seconds).await?;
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

async fn send(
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

fn credentials(username: &str, password: &str) -> Value {
    json!({ "username": username, "password": password })
}

async fn sign_in(router: &Router, username: &str, password: &str) -> Result<Reply, Box<dyn Error>> {
    sign_in_raw(
        router,
        Some("application/json"),
        credentials(username, password).to_string(),
    )
    .await
}

async fn sign_in_raw(
    router: &Router,
    content_type: Option<&str>,
    body: String,
) -> Result<Reply, Box<dyn Error>> {
    send(
        router,
        Method::POST,
        "/api/session",
        content_type,
        None,
        body,
    )
    .await
}

async fn session_username(router: &Router, cookie: &str) -> Result<Value, Box<dyn Error>> {
    let reply = send(
        router,
        Method::GET,
        "/api/session",
        None,
        Some(cookie),
        String::new(),
    )
    .await?;

    Ok(reply.json()?["username"].clone())
}

#[tokio::test]
async fn correct_credentials_with_an_uppercase_username_return_200_and_a_session()
-> Result<(), Box<dyn Error>> {
    let (app, _) = start_with_account(LOCKOUT_SECONDS).await?;

    let reply = sign_in(&app.router, "ANA", PASSWORD).await?;

    assert_eq!(reply.status, StatusCode::OK, "cuerpo: {}", reply.text);
    assert_eq!(reply.json()?, json!({ "username": "ana" }));
    let set_cookie = reply.header(header::SET_COOKIE).ok_or("falta Set-Cookie")?;
    assert!(set_cookie.starts_with("aes_session="), "{set_cookie}");
    assert!(
        set_cookie.ends_with("; HttpOnly; SameSite=Strict; Path=/"),
        "{set_cookie}"
    );
    assert!(!set_cookie.contains("Max-Age") && !set_cookie.contains("Expires"));
    assert_eq!(
        session_username(&app.router, &reply.cookie_pair()?).await?,
        "ana"
    );
    Ok(())
}

#[tokio::test]
async fn a_non_ascii_lookalike_of_the_username_gets_401() -> Result<(), Box<dyn Error>> {
    let app = start(LOCKOUT_SECONDS).await?;
    let created = send(
        &app.router,
        Method::POST,
        "/api/account",
        Some("application/json"),
        None,
        credentials("kmarisol", PASSWORD).to_string(),
    )
    .await?;
    assert_eq!(created.status, StatusCode::CREATED, "{}", created.text);

    // U+212A (signo Kelvin) se minusculiza a «k» en Unicode, pero no en ASCII.
    let kelvin = sign_in(&app.router, "\u{212A}marisol", PASSWORD).await?;
    let uppercase = sign_in(&app.router, "KMARISOL", PASSWORD).await?;

    assert_eq!(kelvin.status, StatusCode::UNAUTHORIZED, "{}", kelvin.text);
    assert_eq!(kelvin.header(header::SET_COOKIE), None);
    assert_eq!(uppercase.status, StatusCode::OK, "{}", uppercase.text);
    Ok(())
}

#[tokio::test]
async fn the_session_stores_only_the_hash_of_the_new_token() -> Result<(), Box<dyn Error>> {
    let (app, _) = start_with_account(LOCKOUT_SECONDS).await?;

    let reply = sign_in(&app.router, "ana", PASSWORD).await?;

    let pair = reply.cookie_pair()?;
    let token = pair
        .strip_prefix("aes_session=")
        .ok_or("cookie sin nombre")?;
    let stored: Vec<Vec<u8>> = sqlx::query_scalar("SELECT token_hash FROM session")
        .fetch_all(&app.pool)
        .await?;
    assert_eq!(stored.len(), 2, "la de la cuenta y la de este inicio");
    assert!(
        stored
            .iter()
            .all(|hash| hash.as_slice() != token.as_bytes())
    );
    Ok(())
}

#[tokio::test]
async fn two_sign_ins_give_different_cookies_and_all_sessions_stay_valid()
-> Result<(), Box<dyn Error>> {
    let (app, created_cookie) = start_with_account(LOCKOUT_SECONDS).await?;

    let first = sign_in(&app.router, "ana", PASSWORD).await?;
    let second = sign_in(&app.router, "ana", PASSWORD).await?;

    let first_cookie = first.cookie_pair()?;
    let second_cookie = second.cookie_pair()?;
    assert_ne!(first_cookie, second_cookie);
    for cookie in [&created_cookie, &first_cookie, &second_cookie] {
        assert_eq!(session_username(&app.router, cookie).await?, "ana");
    }
    Ok(())
}

#[tokio::test]
async fn wrong_username_wrong_password_empty_fields_and_no_account_get_the_same_401()
-> Result<(), Box<dyn Error>> {
    let cases = [
        (true, "beto", PASSWORD),
        (true, "ana", WRONG_PASSWORD),
        (true, "", PASSWORD),
        (true, "ana", ""),
        (true, "", ""),
        (false, "ana", PASSWORD),
    ];

    let mut bodies = Vec::new();
    for (has_account, username, password) in cases {
        // Una app nueva por caso: así ningún fallo anterior acerca el bloqueo.
        let app = if has_account {
            start_with_account(LOCKOUT_SECONDS).await?.0
        } else {
            start(LOCKOUT_SECONDS).await?
        };
        let reply = sign_in(&app.router, username, password).await?;

        assert_eq!(
            reply.status,
            StatusCode::UNAUTHORIZED,
            "{username:?} {password:?}"
        );
        assert_eq!(reply.header(header::SET_COOKIE), None);
        bodies.push(reply.text);
    }

    assert!(
        bodies.windows(2).all(|pair| pair[0] == pair[1]),
        "{bodies:?}"
    );
    let body: Value = serde_json::from_str(&bodies[0])?;
    assert_eq!(body["error"]["code"], "invalid_credentials");
    assert_eq!(
        body["error"]["message"],
        "Usuario o contraseña incorrectos."
    );
    assert!(body["error"].get("retryAfter").is_none());
    Ok(())
}

#[tokio::test]
async fn attempts_without_an_account_never_lock() -> Result<(), Box<dyn Error>> {
    let app = start(LOCKOUT_SECONDS).await?;

    for _ in 0..6 {
        let reply = sign_in(&app.router, "ana", PASSWORD).await?;
        assert_eq!(reply.status, StatusCode::UNAUTHORIZED);
    }
    Ok(())
}

#[tokio::test]
async fn the_fifth_consecutive_failure_locks_even_the_correct_password()
-> Result<(), Box<dyn Error>> {
    let (app, _) = start_with_account(LOCKOUT_SECONDS).await?;

    for _ in 0..4 {
        let reply = sign_in(&app.router, "ana", WRONG_PASSWORD).await?;
        assert_eq!(reply.status, StatusCode::UNAUTHORIZED);
    }
    let fifth = sign_in(&app.router, "ana", WRONG_PASSWORD).await?;

    assert_eq!(fifth.status, StatusCode::TOO_MANY_REQUESTS);
    let body = fifth.json()?;
    assert_eq!(body["error"]["code"], "too_many_attempts");
    assert_eq!(body["error"]["message"], "Demasiados intentos fallidos.");
    assert_eq!(body["error"]["retryAfter"], LOCKOUT_SECONDS);
    assert_eq!(fifth.header(header::RETRY_AFTER), Some("60"));

    let sixth = sign_in(&app.router, "ana", PASSWORD).await?;

    assert_eq!(sixth.status, StatusCode::TOO_MANY_REQUESTS);
    let retry_after = sixth.json()?["error"]["retryAfter"]
        .as_u64()
        .ok_or("retryAfter no es un entero")?;
    assert!(
        (1..=LOCKOUT_SECONDS).contains(&retry_after),
        "{retry_after}"
    );
    assert_eq!(
        sixth.header(header::RETRY_AFTER),
        Some(retry_after.to_string().as_str())
    );
    assert_eq!(sixth.header(header::SET_COOKIE), None);
    Ok(())
}

#[tokio::test]
async fn an_attempt_rejected_by_the_lock_does_not_count_or_extend_it() -> Result<(), Box<dyn Error>>
{
    let (app, _) = start_with_account(LOCKOUT_SECONDS).await?;
    for _ in 0..5 {
        sign_in(&app.router, "ana", WRONG_PASSWORD).await?;
    }

    for _ in 0..3 {
        let reply = sign_in(&app.router, "ana", WRONG_PASSWORD).await?;
        assert_eq!(reply.status, StatusCode::TOO_MANY_REQUESTS);
    }

    let failures: i64 = sqlx::query_scalar("SELECT failures FROM login_attempts WHERE id = 1")
        .fetch_one(&app.pool)
        .await?;
    assert_eq!(failures, 0);
    Ok(())
}

#[tokio::test]
async fn after_the_lock_expires_the_correct_password_signs_in() -> Result<(), Box<dyn Error>> {
    let (app, _) = start_with_account(1).await?;
    for _ in 0..5 {
        sign_in(&app.router, "ana", WRONG_PASSWORD).await?;
    }
    let locked = sign_in(&app.router, "ana", PASSWORD).await?;
    assert_eq!(locked.status, StatusCode::TOO_MANY_REQUESTS);

    tokio::time::sleep(Duration::from_millis(1300)).await;
    let reply = sign_in(&app.router, "ana", PASSWORD).await?;

    assert_eq!(reply.status, StatusCode::OK, "cuerpo: {}", reply.text);
    Ok(())
}

#[tokio::test]
async fn a_successful_sign_in_resets_the_failure_counter() -> Result<(), Box<dyn Error>> {
    let (app, _) = start_with_account(LOCKOUT_SECONDS).await?;
    for _ in 0..4 {
        sign_in(&app.router, "ana", WRONG_PASSWORD).await?;
    }
    let ok = sign_in(&app.router, "ana", PASSWORD).await?;
    assert_eq!(ok.status, StatusCode::OK);

    for _ in 0..4 {
        let reply = sign_in(&app.router, "ana", WRONG_PASSWORD).await?;
        assert_eq!(reply.status, StatusCode::UNAUTHORIZED);
    }
    Ok(())
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn ten_simultaneous_failures_cannot_skip_the_lock() -> Result<(), Box<dyn Error>> {
    let (app, _) = start_with_account(LOCKOUT_SECONDS).await?;

    let attempts: Vec<_> = (0..10)
        .map(|_| {
            let router = app.router.clone();
            tokio::spawn(async move {
                sign_in(&router, "ana", WRONG_PASSWORD)
                    .await
                    .map(|reply| reply.status)
                    .map_err(|error| error.to_string())
            })
        })
        .collect();
    let mut statuses = Vec::new();
    for attempt in attempts {
        statuses.push(attempt.await??);
    }

    let unauthorized = statuses
        .iter()
        .filter(|status| **status == StatusCode::UNAUTHORIZED)
        .count();
    assert_eq!(unauthorized, 4, "{statuses:?}");
    assert_eq!(statuses.len() - unauthorized, 6, "{statuses:?}");
    let after = sign_in(&app.router, "ana", PASSWORD).await?;
    assert_eq!(after.status, StatusCode::TOO_MANY_REQUESTS);
    Ok(())
}

#[tokio::test]
async fn invalid_bodies_return_400_and_do_not_count_as_failures() -> Result<(), Box<dyn Error>> {
    let (app, _) = start_with_account(LOCKOUT_SECONDS).await?;
    let cases: Vec<(Option<&str>, String)> = vec![
        (Some("application/json"), "no es json".to_string()),
        (Some("application/json"), String::new()),
        (
            Some("application/json"),
            json!({ "username": "ana" }).to_string(),
        ),
        (
            Some("application/json"),
            json!({ "password": PASSWORD }).to_string(),
        ),
        (None, credentials("ana", PASSWORD).to_string()),
    ];

    for (content_type, body) in cases {
        let reply = sign_in_raw(&app.router, content_type, body.clone()).await?;

        assert_eq!(
            reply.status,
            StatusCode::BAD_REQUEST,
            "{content_type:?} {body:?}"
        );
        assert_eq!(reply.json()?["error"]["code"], "invalid_body");
        assert_eq!(reply.header(header::SET_COOKIE), None);
    }

    let reply = sign_in(&app.router, "ana", PASSWORD).await?;
    assert_eq!(reply.status, StatusCode::OK, "cuerpo: {}", reply.text);
    Ok(())
}

#[tokio::test]
async fn the_received_password_never_appears_in_a_response() -> Result<(), Box<dyn Error>> {
    let (app, _) = start_with_account(LOCKOUT_SECONDS).await?;
    let secret = "contraseña-que-no-debe-aparecer";
    let mut replies = Vec::new();

    for _ in 0..6 {
        replies.push(sign_in(&app.router, "ana", secret).await?);
    }
    replies.push(
        sign_in_raw(
            &app.router,
            Some("application/json"),
            format!("{{\"password\":\"{secret}\""),
        )
        .await?,
    );

    for reply in replies {
        assert!(!reply.text.contains(secret), "{}", reply.text);
        assert!(reply.headers.values().all(|value| {
            !value
                .as_bytes()
                .windows(secret.len())
                .any(|w| w == secret.as_bytes())
        }));
    }
    Ok(())
}

#[tokio::test]
async fn sign_in_reports_database_unavailable_when_the_pool_is_closed() -> Result<(), Box<dyn Error>>
{
    let (app, _) = start_with_account(LOCKOUT_SECONDS).await?;
    app.pool.close().await;

    let reply = sign_in(&app.router, "ana", PASSWORD).await?;

    assert_eq!(reply.status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(reply.json()?["error"]["code"], "database_unavailable");
    Ok(())
}

#[tokio::test]
async fn the_session_route_rejects_other_methods_and_the_trailing_slash_does_not_exist()
-> Result<(), Box<dyn Error>> {
    let (app, _) = start_with_account(LOCKOUT_SECONDS).await?;

    for method in [Method::PUT, Method::DELETE, Method::PATCH] {
        let reply = send(
            &app.router,
            method.clone(),
            "/api/session",
            None,
            None,
            String::new(),
        )
        .await?;

        assert_eq!(reply.status, StatusCode::METHOD_NOT_ALLOWED, "{method}");
        assert_eq!(reply.json()?["error"]["code"], "method_not_allowed");
    }
    let reply = send(
        &app.router,
        Method::POST,
        "/api/session/",
        Some("application/json"),
        None,
        credentials("ana", PASSWORD).to_string(),
    )
    .await?;
    assert_eq!(reply.status, StatusCode::NOT_FOUND);
    assert_eq!(reply.json()?["error"]["code"], "not_found");
    Ok(())
}
