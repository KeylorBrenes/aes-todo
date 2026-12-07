use std::error::Error;

use axum::Router;
use axum::http::{Method, StatusCode, header};
use serde_json::{Value, json};
use sqlx::SqlitePool;

mod common;
use common::{LOCKOUT_SECONDS, Reply, TestApp, send, start_with_account};

const JSON: Option<&str> = Some("application/json");

async fn post_text(
    router: &Router,
    cookie: Option<&str>,
    text: &str,
) -> Result<Reply, Box<dyn Error>> {
    post_task_body(router, JSON, cookie, json!({ "text": text }).to_string()).await
}

async fn post_task_body(
    router: &Router,
    content_type: Option<&str>,
    cookie: Option<&str>,
    body: String,
) -> Result<Reply, Box<dyn Error>> {
    send(
        router,
        Method::POST,
        "/api/tasks",
        content_type,
        cookie,
        body,
    )
    .await
}

async fn get_tasks(router: &Router, cookie: Option<&str>) -> Result<Reply, Box<dyn Error>> {
    send(
        router,
        Method::GET,
        "/api/tasks",
        None,
        cookie,
        String::new(),
    )
    .await
}

async fn task_rows(pool: &SqlitePool) -> Result<i64, Box<dyn Error>> {
    Ok(sqlx::query_scalar("SELECT COUNT(*) FROM task")
        .fetch_one(pool)
        .await?)
}

async fn signed_in_app() -> Result<(TestApp, String), Box<dyn Error>> {
    start_with_account(LOCKOUT_SECONDS).await
}

fn error_code(reply: &Reply) -> Result<String, Box<dyn Error>> {
    Ok(reply.json()?["error"]["code"]
        .as_str()
        .ok_or("falta error.code")?
        .to_string())
}

#[tokio::test]
async fn creating_returns_201_with_the_id_and_the_normalized_text() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;

    let reply = post_text(&app.router, Some(&cookie), "  uno\r\ndos\rtres \n").await?;

    assert_eq!(reply.status, StatusCode::CREATED, "{}", reply.text);
    assert_eq!(reply.json()?, json!({ "id": 1, "text": "uno\ndos\ntres" }));
    assert_eq!(reply.header(header::SET_COOKIE), None);
    Ok(())
}

#[tokio::test]
async fn listing_without_tasks_returns_an_empty_list() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;

    let reply = get_tasks(&app.router, Some(&cookie)).await?;

    assert_eq!(reply.status, StatusCode::OK);
    assert_eq!(reply.json()?, json!({ "tasks": [] }));
    Ok(())
}

#[tokio::test]
async fn listing_returns_the_most_recent_first_and_keeps_equal_tasks() -> Result<(), Box<dyn Error>>
{
    let (app, cookie) = signed_in_app().await?;
    for text in ["primera", "repetida", "repetida"] {
        post_text(&app.router, Some(&cookie), text).await?;
    }

    let reply = get_tasks(&app.router, Some(&cookie)).await?;

    assert_eq!(
        reply.json()?,
        json!({ "tasks": [
            { "id": 3, "text": "repetida" },
            { "id": 2, "text": "repetida" },
            { "id": 1, "text": "primera" },
        ] })
    );
    Ok(())
}

#[tokio::test]
async fn a_text_with_quotes_html_emoji_and_line_breaks_comes_back_intact()
-> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;
    let text = "'; DROP TABLE task; -- \"x\" <script>alert(1)</script> 😀\n\nfin";

    let created = post_text(&app.router, Some(&cookie), text).await?;
    let listed = get_tasks(&app.router, Some(&cookie)).await?;

    assert_eq!(created.json()?["text"], text);
    assert_eq!(listed.json()?["tasks"][0]["text"], text);
    Ok(())
}

#[tokio::test]
async fn without_a_valid_session_both_routes_return_401_and_save_nothing()
-> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;
    send(
        &app.router,
        Method::DELETE,
        "/api/session",
        None,
        Some(&cookie),
        String::new(),
    )
    .await?;
    let cookies = [None, Some("aes_session=desconocida"), Some(cookie.as_str())];

    for cookie in cookies {
        let listed = get_tasks(&app.router, cookie).await?;
        let created = post_text(&app.router, cookie, "no debe guardarse").await?;
        let invalid = post_task_body(&app.router, JSON, cookie, "no es json".to_string()).await?;

        for reply in [listed, created, invalid] {
            assert_eq!(reply.status, StatusCode::UNAUTHORIZED, "{cookie:?}");
            assert_eq!(error_code(&reply)?, "unauthorized");
            assert_eq!(reply.header(header::SET_COOKIE), None, "{cookie:?}");
        }
    }
    assert_eq!(task_rows(&app.pool).await?, 0);
    Ok(())
}

#[tokio::test]
async fn the_tasks_are_seen_from_another_session() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;
    let other = common::sign_in(&app.router, "ana", common::PASSWORD)
        .await?
        .cookie_pair()?;
    post_text(&app.router, Some(&cookie), "compartida").await?;

    let reply = get_tasks(&app.router, Some(&other)).await?;

    assert_eq!(reply.json()?["tasks"][0]["text"], "compartida");
    Ok(())
}

#[tokio::test]
async fn an_empty_text_is_required_and_a_long_one_is_length() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;
    let cases = [
        ("", "required"),
        (" \t\r\n\u{3000}", "required"),
        (&"a".repeat(501), "length"),
        (&"😀".repeat(501), "length"),
    ];

    for (text, code) in cases {
        let reply = post_text(&app.router, Some(&cookie), text).await?;

        assert_eq!(reply.status, StatusCode::BAD_REQUEST, "{code}");
        assert_eq!(error_code(&reply)?, "validation_failed");
        assert_eq!(reply.json()?["error"]["fields"], json!({ "text": code }));
    }
    assert_eq!(task_rows(&app.pool).await?, 0);
    Ok(())
}

#[tokio::test]
async fn the_limit_of_500_characters_is_accepted() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;

    let reply = post_text(&app.router, Some(&cookie), &"😀".repeat(500)).await?;

    assert_eq!(reply.status, StatusCode::CREATED);
    Ok(())
}

#[tokio::test]
async fn bodies_that_are_not_json_with_a_text_return_invalid_body() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;
    let cases: Vec<(Option<&str>, String)> = vec![
        (JSON, "no es json".to_string()),
        (JSON, String::new()),
        (JSON, "{}".to_string()),
        (JSON, json!({ "text": 1 }).to_string()),
        (JSON, json!({ "text": null }).to_string()),
        (None, json!({ "text": "hola" }).to_string()),
    ];

    for (content_type, body) in cases {
        let reply = post_task_body(&app.router, content_type, Some(&cookie), body.clone()).await?;

        assert_eq!(
            reply.status,
            StatusCode::BAD_REQUEST,
            "{content_type:?} {body:?}"
        );
        assert_eq!(error_code(&reply)?, "invalid_body");
    }
    assert_eq!(task_rows(&app.pool).await?, 0);
    Ok(())
}

#[tokio::test]
async fn with_the_pool_closed_both_routes_return_503() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;
    app.pool.close().await;

    let listed = get_tasks(&app.router, Some(&cookie)).await?;
    let created = post_text(&app.router, Some(&cookie), "hola").await?;

    for reply in [listed, created] {
        assert_eq!(reply.status, StatusCode::SERVICE_UNAVAILABLE);
        assert_eq!(error_code(&reply)?, "database_unavailable");
    }
    Ok(())
}

#[tokio::test]
async fn with_a_valid_session_and_no_task_table_both_routes_return_503()
-> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;
    sqlx::query("ALTER TABLE task RENAME TO task_old")
        .execute(&app.pool)
        .await?;

    let listed = get_tasks(&app.router, Some(&cookie)).await?;
    let created = post_text(&app.router, Some(&cookie), "hola").await?;

    for reply in [listed, created] {
        assert_eq!(
            reply.status,
            StatusCode::SERVICE_UNAVAILABLE,
            "{}",
            reply.text
        );
        assert_eq!(error_code(&reply)?, "database_unavailable");
    }
    Ok(())
}

#[tokio::test]
async fn the_creation_date_is_stored_as_iso_8601_utc() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;
    post_text(&app.router, Some(&cookie), "con fecha").await?;

    let created_at: String = sqlx::query_scalar("SELECT created_at FROM task")
        .fetch_one(&app.pool)
        .await?;

    let shape: String = created_at
        .chars()
        .map(|c| if c.is_ascii_digit() { '9' } else { c })
        .collect();
    assert_eq!(shape, "9999-99-99T99:99:99.999Z", "{created_at}");
    Ok(())
}

#[tokio::test]
async fn other_methods_and_paths_return_the_uniform_errors_even_without_a_session()
-> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;

    for cookie in [None, Some(cookie.as_str())] {
        for method in [Method::PUT, Method::PATCH, Method::DELETE] {
            let reply = send(
                &app.router,
                method.clone(),
                "/api/tasks",
                None,
                cookie,
                String::new(),
            )
            .await?;

            assert_eq!(reply.status, StatusCode::METHOD_NOT_ALLOWED, "{method}");
            assert_eq!(error_code(&reply)?, "method_not_allowed");
        }
        for uri in ["/api/tasks/", "/api/tasks/1"] {
            let reply = send(&app.router, Method::GET, uri, None, cookie, String::new()).await?;

            assert_eq!(reply.status, StatusCode::NOT_FOUND, "{uri}");
            assert_eq!(error_code(&reply)?, "not_found");
        }
    }
    Ok(())
}

#[tokio::test]
async fn the_error_body_of_a_401_has_only_code_and_message() -> Result<(), Box<dyn Error>> {
    let (app, _) = signed_in_app().await?;

    let reply = get_tasks(&app.router, None).await?;

    let body: Value = reply.json()?;
    assert_eq!(
        body,
        json!({ "error": { "code": "unauthorized", "message": "Hay que iniciar sesión" } })
    );
    Ok(())
}
