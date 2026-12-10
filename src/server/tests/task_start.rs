use std::error::Error;

use axum::http::{Method, StatusCode, header};
use serde_json::{Value, json};
use sqlx::SqlitePool;

mod common;
use common::{
    LOCKOUT_SECONDS, add_task, error_code, list_tasks, send, shape, start_call, start_request,
    start_with_account,
};

const DATE_SHAPE: &str = "9999-99-99T99:99:99.999Z";
const OLD_DATE: &str = "2001-02-03T04:05:06.789Z";

async fn stored_started_at(pool: &SqlitePool, id: i64) -> Result<Option<String>, Box<dyn Error>> {
    Ok(
        sqlx::query_scalar("SELECT started_at FROM task WHERE id = ?")
            .bind(id)
            .fetch_one(pool)
            .await?,
    )
}

async fn started_rows(pool: &SqlitePool) -> Result<i64, Box<dyn Error>> {
    Ok(
        sqlx::query_scalar("SELECT COUNT(*) FROM task WHERE started_at IS NOT NULL")
            .fetch_one(pool)
            .await?,
    )
}

fn started_at_of(body: &Value) -> Result<&str, Box<dyn Error>> {
    Ok(body["startedAt"].as_str().ok_or("falta startedAt")?)
}

#[tokio::test]
async fn starting_returns_200_with_the_stored_started_at() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "pendiente").await?;

    let reply = start_request(&app.router, Some(&cookie), "1").await?;

    assert_eq!(reply.status, StatusCode::OK, "{}", reply.text);
    let body = reply.json()?;
    let started_at = started_at_of(&body)?;
    assert_eq!(shape(started_at), DATE_SHAPE);
    assert_eq!(
        stored_started_at(&app.pool, 1).await?.as_deref(),
        Some(started_at)
    );
    assert_eq!(body["id"], 1);
    assert_eq!(body["text"], "pendiente");
    assert_eq!(body["completedAt"], Value::Null);
    assert_eq!(body.as_object().ok_or("no es un objeto")?.len(), 5);
    assert_eq!(reply.header(header::SET_COOKIE), None);
    Ok(())
}

#[tokio::test]
async fn starting_again_returns_the_stored_started_at_without_changing_it()
-> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "pendiente").await?;
    let first = start_request(&app.router, Some(&cookie), "1")
        .await?
        .json()?;
    let again = start_request(&app.router, Some(&cookie), "1")
        .await?
        .json()?;
    sqlx::query("UPDATE task SET started_at = ?")
        .bind(OLD_DATE)
        .execute(&app.pool)
        .await?;

    let moved = start_request(&app.router, Some(&cookie), "1")
        .await?
        .json()?;

    assert_eq!(started_at_of(&first)?, started_at_of(&again)?);
    assert_eq!(started_at_of(&moved)?, OLD_DATE);
    assert_eq!(
        stored_started_at(&app.pool, 1).await?.as_deref(),
        Some(OLD_DATE)
    );
    Ok(())
}

#[tokio::test]
async fn starting_a_completed_task_that_was_not_started_leaves_it_as_it_is()
-> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "pendiente").await?;
    sqlx::query("UPDATE task SET completed_at = ?")
        .bind(OLD_DATE)
        .execute(&app.pool)
        .await?;

    let reply = start_request(&app.router, Some(&cookie), "1").await?;

    assert_eq!(reply.status, StatusCode::OK, "{}", reply.text);
    let body = reply.json()?;
    assert_eq!(body["startedAt"], Value::Null);
    assert_eq!(body["completedAt"], OLD_DATE);
    assert_eq!(stored_started_at(&app.pool, 1).await?, None);
    Ok(())
}

#[tokio::test]
async fn starting_a_completed_task_that_was_started_keeps_both_dates() -> Result<(), Box<dyn Error>>
{
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "pendiente").await?;
    sqlx::query("UPDATE task SET started_at = ?, completed_at = ?")
        .bind(OLD_DATE)
        .bind("2002-03-04T05:06:07.890Z")
        .execute(&app.pool)
        .await?;

    let reply = start_request(&app.router, Some(&cookie), "1").await?;

    assert_eq!(reply.status, StatusCode::OK, "{}", reply.text);
    let body = reply.json()?;
    assert_eq!(body["startedAt"], OLD_DATE);
    assert_eq!(body["completedAt"], "2002-03-04T05:06:07.890Z");
    Ok(())
}

#[tokio::test]
async fn concurrent_starts_agree_on_one_started_at() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "pendiente").await?;

    let (a, b, c) = tokio::join!(
        start_request(&app.router, Some(&cookie), "1"),
        start_request(&app.router, Some(&cookie), "1"),
        start_request(&app.router, Some(&cookie), "1"),
    );

    let stored = stored_started_at(&app.pool, 1)
        .await?
        .ok_or("sin iniciar")?;
    for reply in [a?, b?, c?] {
        assert_eq!(reply.status, StatusCode::OK, "{}", reply.text);
        assert_eq!(started_at_of(&reply.json()?)?, stored);
    }
    Ok(())
}

#[tokio::test]
async fn without_a_valid_session_it_returns_401_and_changes_nothing() -> Result<(), Box<dyn Error>>
{
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "pendiente").await?;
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
        for id in ["1", "99"] {
            let reply = start_request(&app.router, cookie, id).await?;

            assert_eq!(reply.status, StatusCode::UNAUTHORIZED, "{cookie:?} {id}");
            assert_eq!(error_code(&reply)?, "unauthorized");
        }
    }
    assert_eq!(started_rows(&app.pool).await?, 0);
    Ok(())
}

#[tokio::test]
async fn an_id_that_does_not_exist_or_is_not_a_positive_integer_returns_404()
-> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "pendiente").await?;
    let ids = [
        "2",
        "0",
        "-1",
        "abc",
        "1.5",
        "99999999999999999999",
        "+1",
        "01",
        "001",
        "+01",
    ];

    for id in ids {
        let reply = start_request(&app.router, Some(&cookie), id).await?;

        assert_eq!(reply.status, StatusCode::NOT_FOUND, "{id}");
        assert_eq!(error_code(&reply)?, "not_found", "{id}");
    }
    assert_eq!(started_rows(&app.pool).await?, 0);
    Ok(())
}

#[tokio::test]
async fn a_body_sent_by_the_client_is_ignored() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "pendiente").await?;
    let body = json!({ "startedAt": "2000-01-01T00:00:00.000Z" }).to_string();

    let reply = start_call(&app.router, Some(&cookie), Method::POST, "1", body).await?;

    assert_eq!(reply.status, StatusCode::OK, "{}", reply.text);
    let started_at = reply.json()?;
    assert_ne!(started_at_of(&started_at)?, "2000-01-01T00:00:00.000Z");
    assert_eq!(shape(started_at_of(&started_at)?), DATE_SHAPE);
    Ok(())
}

#[tokio::test]
async fn other_methods_return_405_even_without_a_session() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "pendiente").await?;

    for cookie in [None, Some(cookie.as_str())] {
        for method in [Method::GET, Method::PUT, Method::DELETE] {
            let reply = start_call(&app.router, cookie, method.clone(), "1", String::new()).await?;

            assert_eq!(reply.status, StatusCode::METHOD_NOT_ALLOWED, "{method}");
            assert_eq!(error_code(&reply)?, "method_not_allowed");
        }
    }
    assert_eq!(started_rows(&app.pool).await?, 0);
    Ok(())
}

#[tokio::test]
async fn with_the_pool_closed_it_returns_503() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "pendiente").await?;
    app.pool.close().await;

    let reply = start_request(&app.router, Some(&cookie), "1").await?;

    assert_eq!(reply.status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(error_code(&reply)?, "database_unavailable");
    Ok(())
}

#[tokio::test]
async fn with_a_valid_session_and_no_task_table_it_returns_503() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    sqlx::query("ALTER TABLE task RENAME TO task_old")
        .execute(&app.pool)
        .await?;

    let reply = start_request(&app.router, Some(&cookie), "1").await?;

    assert_eq!(
        reply.status,
        StatusCode::SERVICE_UNAVAILABLE,
        "{}",
        reply.text
    );
    assert_eq!(error_code(&reply)?, "database_unavailable");
    Ok(())
}

#[tokio::test]
async fn the_list_after_starting_shows_the_same_started_at_and_null_for_the_rest()
-> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    for text in ["uno", "dos", "tres"] {
        add_task(&app, &cookie, text).await?;
    }
    let started = start_request(&app.router, Some(&cookie), "2")
        .await?
        .json()?;

    let listed = list_tasks(&app.router, &cookie).await?;

    let tasks = listed["tasks"].as_array().ok_or("falta tasks")?;
    let started_ats: Vec<&Value> = tasks.iter().map(|task| &task["startedAt"]).collect();
    assert_eq!(
        started_ats,
        [&Value::Null, &started["startedAt"], &Value::Null]
    );
    Ok(())
}

#[tokio::test]
async fn a_task_that_predates_the_column_is_listed_with_null() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    sqlx::query("INSERT INTO task (text, created_at) VALUES ('antigua', ?)")
        .bind(OLD_DATE)
        .execute(&app.pool)
        .await?;

    let listed = list_tasks(&app.router, &cookie).await?;

    assert_eq!(listed["tasks"][0]["startedAt"], Value::Null);
    assert_eq!(listed["tasks"][0]["text"], "antigua");
    Ok(())
}
