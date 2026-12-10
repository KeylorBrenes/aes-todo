use std::error::Error;

use axum::Router;
use axum::http::{Method, StatusCode, header};
use serde_json::{Value, json};
use sqlx::SqlitePool;

mod common;
use common::{
    LOCKOUT_SECONDS, Reply, add_task, error_code, list_tasks, send, shape, start_with_account,
    task_action,
};

const DATE_SHAPE: &str = "9999-99-99T99:99:99.999Z";
const OLD_DATE: &str = "2001-02-03T04:05:06.789Z";

async fn call(
    router: &Router,
    cookie: Option<&str>,
    method: Method,
    id: &str,
    body: String,
) -> Result<Reply, Box<dyn Error>> {
    let path = format!("/api/tasks/{id}/complete");

    task_action(router, cookie, method, &path, body).await
}

async fn complete_request(
    router: &Router,
    cookie: Option<&str>,
    id: &str,
) -> Result<Reply, Box<dyn Error>> {
    call(router, cookie, Method::POST, id, String::new()).await
}

async fn start_request(router: &Router, cookie: &str, id: &str) -> Result<Reply, Box<dyn Error>> {
    let path = format!("/api/tasks/{id}/start");

    task_action(router, Some(cookie), Method::POST, &path, String::new()).await
}

async fn stored_started_at(pool: &SqlitePool, id: i64) -> Result<Option<String>, Box<dyn Error>> {
    Ok(
        sqlx::query_scalar("SELECT started_at FROM task WHERE id = ?")
            .bind(id)
            .fetch_one(pool)
            .await?,
    )
}

async fn stored_completed_at(pool: &SqlitePool, id: i64) -> Result<Option<String>, Box<dyn Error>> {
    Ok(
        sqlx::query_scalar("SELECT completed_at FROM task WHERE id = ?")
            .bind(id)
            .fetch_one(pool)
            .await?,
    )
}

async fn completed_rows(pool: &SqlitePool) -> Result<i64, Box<dyn Error>> {
    Ok(
        sqlx::query_scalar("SELECT COUNT(*) FROM task WHERE completed_at IS NOT NULL")
            .fetch_one(pool)
            .await?,
    )
}

fn completed_at_of(body: &Value) -> Result<&str, Box<dyn Error>> {
    Ok(body["completedAt"].as_str().ok_or("falta completedAt")?)
}

#[tokio::test]
async fn completing_a_started_task_returns_200_with_the_stored_completed_at()
-> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "pendiente").await?;
    let started = start_request(&app.router, &cookie, "1").await?.json()?;
    let started_before = stored_started_at(&app.pool, 1).await?;

    let reply = complete_request(&app.router, Some(&cookie), "1").await?;

    assert_eq!(reply.status, StatusCode::OK, "{}", reply.text);
    let body = reply.json()?;
    let completed_at = completed_at_of(&body)?;
    assert_eq!(shape(completed_at), DATE_SHAPE);
    assert_eq!(
        stored_completed_at(&app.pool, 1).await?.as_deref(),
        Some(completed_at)
    );
    assert_eq!(body["startedAt"], started["startedAt"]);
    assert_eq!(stored_started_at(&app.pool, 1).await?, started_before);
    assert_eq!(body["id"], 1);
    assert_eq!(body["text"], "pendiente");
    assert_eq!(body["createdAt"], started["createdAt"]);
    assert_eq!(body.as_object().ok_or("no es un objeto")?.len(), 5);
    assert_eq!(reply.header(header::SET_COOKIE), None);
    Ok(())
}

#[tokio::test]
async fn completing_a_task_that_was_not_started_leaves_started_at_null()
-> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "pendiente").await?;

    let reply = complete_request(&app.router, Some(&cookie), "1").await?;

    assert_eq!(reply.status, StatusCode::OK, "{}", reply.text);
    let body = reply.json()?;
    assert_eq!(shape(completed_at_of(&body)?), DATE_SHAPE);
    assert_eq!(body["startedAt"], Value::Null);
    assert_eq!(stored_started_at(&app.pool, 1).await?, None);
    Ok(())
}

#[tokio::test]
async fn completing_again_returns_the_stored_completed_at_without_changing_it()
-> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "pendiente").await?;
    let first = complete_request(&app.router, Some(&cookie), "1")
        .await?
        .json()?;
    let again = complete_request(&app.router, Some(&cookie), "1")
        .await?
        .json()?;
    sqlx::query("UPDATE task SET completed_at = ?")
        .bind(OLD_DATE)
        .execute(&app.pool)
        .await?;

    let moved = complete_request(&app.router, Some(&cookie), "1")
        .await?
        .json()?;

    assert_eq!(completed_at_of(&first)?, completed_at_of(&again)?);
    assert_eq!(completed_at_of(&moved)?, OLD_DATE);
    assert_eq!(
        stored_completed_at(&app.pool, 1).await?.as_deref(),
        Some(OLD_DATE)
    );
    Ok(())
}

#[tokio::test]
async fn concurrent_completions_agree_on_one_completed_at() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "pendiente").await?;

    let (a, b, c) = tokio::join!(
        complete_request(&app.router, Some(&cookie), "1"),
        complete_request(&app.router, Some(&cookie), "1"),
        complete_request(&app.router, Some(&cookie), "1"),
    );

    let stored = stored_completed_at(&app.pool, 1)
        .await?
        .ok_or("sin completar")?;
    for reply in [a?, b?, c?] {
        assert_eq!(reply.status, StatusCode::OK, "{}", reply.text);
        assert_eq!(completed_at_of(&reply.json()?)?, stored);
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
            let reply = complete_request(&app.router, cookie, id).await?;

            assert_eq!(reply.status, StatusCode::UNAUTHORIZED, "{cookie:?} {id}");
            assert_eq!(error_code(&reply)?, "unauthorized");
        }
    }
    assert_eq!(completed_rows(&app.pool).await?, 0);
    Ok(())
}

#[tokio::test]
async fn an_id_that_does_not_exist_or_is_not_a_positive_integer_returns_404()
-> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "pendiente").await?;
    let ids = ["2", "0", "-1", "abc", "1.5", "99999999999999999999"];

    for id in ids {
        let reply = complete_request(&app.router, Some(&cookie), id).await?;

        assert_eq!(reply.status, StatusCode::NOT_FOUND, "{id}");
        assert_eq!(error_code(&reply)?, "not_found", "{id}");
    }
    assert_eq!(completed_rows(&app.pool).await?, 0);
    Ok(())
}

#[tokio::test]
async fn a_body_sent_by_the_client_is_ignored() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "pendiente").await?;
    let body = json!({ "completedAt": "2000-01-01T00:00:00.000Z" }).to_string();

    let reply = call(&app.router, Some(&cookie), Method::POST, "1", body).await?;

    assert_eq!(reply.status, StatusCode::OK, "{}", reply.text);
    let body = reply.json()?;
    assert_ne!(completed_at_of(&body)?, "2000-01-01T00:00:00.000Z");
    assert_eq!(shape(completed_at_of(&body)?), DATE_SHAPE);
    Ok(())
}

#[tokio::test]
async fn other_methods_return_405_even_without_a_session() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "pendiente").await?;

    for cookie in [None, Some(cookie.as_str())] {
        for method in [Method::GET, Method::PUT, Method::PATCH, Method::DELETE] {
            let reply = call(&app.router, cookie, method.clone(), "1", String::new()).await?;

            assert_eq!(reply.status, StatusCode::METHOD_NOT_ALLOWED, "{method}");
            assert_eq!(error_code(&reply)?, "method_not_allowed");
        }
    }
    assert_eq!(completed_rows(&app.pool).await?, 0);
    Ok(())
}

#[tokio::test]
async fn a_trailing_slash_returns_the_uniform_404() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "pendiente").await?;

    for cookie in [None, Some(cookie.as_str())] {
        let reply = task_action(
            &app.router,
            cookie,
            Method::POST,
            "/api/tasks/1/complete/",
            String::new(),
        )
        .await?;

        assert_eq!(reply.status, StatusCode::NOT_FOUND, "{cookie:?}");
        assert_eq!(error_code(&reply)?, "not_found");
    }
    assert_eq!(completed_rows(&app.pool).await?, 0);
    Ok(())
}

#[tokio::test]
async fn with_the_pool_closed_it_returns_503() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "pendiente").await?;
    app.pool.close().await;

    let reply = complete_request(&app.router, Some(&cookie), "1").await?;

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

    let reply = complete_request(&app.router, Some(&cookie), "1").await?;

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
async fn the_list_after_completing_shows_the_same_completed_at_and_null_for_the_rest()
-> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    for text in ["uno", "dos", "tres"] {
        add_task(&app, &cookie, text).await?;
    }
    let completed = complete_request(&app.router, Some(&cookie), "2")
        .await?
        .json()?;

    let listed = list_tasks(&app.router, &cookie).await?;

    let tasks = listed["tasks"].as_array().ok_or("falta tasks")?;
    let ids: Vec<&Value> = tasks.iter().map(|task| &task["id"]).collect();
    let completed_ats: Vec<&Value> = tasks.iter().map(|task| &task["completedAt"]).collect();
    assert_eq!(ids, [3, 2, 1]);
    assert_eq!(
        completed_ats,
        [&Value::Null, &completed["completedAt"], &Value::Null]
    );
    assert_eq!(completed_rows(&app.pool).await?, 1);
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

    assert_eq!(listed["tasks"][0]["completedAt"], Value::Null);
    assert_eq!(listed["tasks"][0]["text"], "antigua");
    Ok(())
}
