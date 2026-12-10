use std::error::Error;

use axum::Router;
use axum::http::{Method, StatusCode, header};
use serde_json::{Value, json};
use sqlx::SqlitePool;

mod common;
use common::{
    LOCKOUT_SECONDS, Reply, add_task, error_code, list_tasks, send, start_request,
    start_with_account, stored_dates, task_action,
};

const OLD_DATE: &str = "2001-02-03T04:05:06.789Z";
const END_DATE: &str = "2002-03-04T05:06:07.890Z";

fn unstart_path(id: &str) -> String {
    format!("/api/tasks/{id}/unstart")
}

async fn unstart_request(
    router: &Router,
    cookie: Option<&str>,
    id: &str,
) -> Result<Reply, Box<dyn Error>> {
    let path = unstart_path(id);

    task_action(router, cookie, Method::POST, &path, String::new()).await
}

async fn set_dates(
    pool: &SqlitePool,
    id: i64,
    started_at: Option<&str>,
    completed_at: Option<&str>,
) -> Result<(), Box<dyn Error>> {
    sqlx::query("UPDATE task SET started_at = ?, completed_at = ? WHERE id = ?")
        .bind(started_at)
        .bind(completed_at)
        .bind(id)
        .execute(pool)
        .await?;

    Ok(())
}

async fn started_rows(pool: &SqlitePool) -> Result<i64, Box<dyn Error>> {
    Ok(
        sqlx::query_scalar("SELECT COUNT(*) FROM task WHERE started_at IS NOT NULL")
            .fetch_one(pool)
            .await?,
    )
}

#[tokio::test]
async fn undoing_a_started_task_returns_200_with_null_dates_and_leaves_the_others()
-> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "uno").await?;
    add_task(&app, &cookie, "dos").await?;
    let first = start_request(&app.router, Some(&cookie), "1")
        .await?
        .json()?;
    let second = start_request(&app.router, Some(&cookie), "2")
        .await?
        .json()?;
    let second_before = stored_dates(&app.pool, 2).await?;

    let reply = unstart_request(&app.router, Some(&cookie), "1").await?;

    assert_eq!(reply.status, StatusCode::OK, "{}", reply.text);
    let body = reply.json()?;
    assert_eq!(body["startedAt"], Value::Null);
    assert_eq!(body["completedAt"], Value::Null);
    assert_eq!(body["id"], 1);
    assert_eq!(body["text"], "uno");
    assert_eq!(body["createdAt"], first["createdAt"]);
    assert_eq!(body.as_object().ok_or("no es un objeto")?.len(), 5);
    assert_eq!(reply.header(header::SET_COOKIE), None);
    assert_eq!(stored_dates(&app.pool, 1).await?, (None, None));
    assert_eq!(stored_dates(&app.pool, 2).await?, second_before);
    assert_eq!(second_before.0.as_deref(), second["startedAt"].as_str());
    Ok(())
}

#[tokio::test]
async fn undoing_a_task_that_was_not_started_returns_it_as_it_is() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "pendiente").await?;

    let reply = unstart_request(&app.router, Some(&cookie), "1").await?;

    assert_eq!(reply.status, StatusCode::OK, "{}", reply.text);
    let body = reply.json()?;
    assert_eq!(body["startedAt"], Value::Null);
    assert_eq!(body["completedAt"], Value::Null);
    assert_eq!(body["text"], "pendiente");
    assert_eq!(stored_dates(&app.pool, 1).await?, (None, None));
    Ok(())
}

#[tokio::test]
async fn undoing_again_returns_200_with_the_same_task() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "pendiente").await?;
    start_request(&app.router, Some(&cookie), "1").await?;
    let first = unstart_request(&app.router, Some(&cookie), "1").await?;

    let again = unstart_request(&app.router, Some(&cookie), "1").await?;

    assert_eq!(again.status, StatusCode::OK, "{}", again.text);
    assert_eq!(again.json()?, first.json()?);
    assert_eq!(stored_dates(&app.pool, 1).await?, (None, None));
    Ok(())
}

#[tokio::test]
async fn undoing_a_completed_task_returns_409_and_changes_nothing() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "iniciada").await?;
    add_task(&app, &cookie, "sin iniciar").await?;
    set_dates(&app.pool, 1, Some(OLD_DATE), Some(END_DATE)).await?;
    set_dates(&app.pool, 2, None, Some(END_DATE)).await?;

    for (id, started_at) in [(1, Some(OLD_DATE)), (2, None)] {
        let reply = unstart_request(&app.router, Some(&cookie), &id.to_string()).await?;

        assert_eq!(reply.status, StatusCode::CONFLICT, "{}", reply.text);
        assert_eq!(
            reply.json()?,
            json!({ "error": { "code": "task_completed", "message": "La tarea está completada" } })
        );
        assert_eq!(
            stored_dates(&app.pool, id).await?,
            (started_at.map(str::to_string), Some(END_DATE.to_string()))
        );
    }
    Ok(())
}

#[tokio::test]
async fn starting_after_undoing_gives_a_new_started_at() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "pendiente").await?;
    set_dates(&app.pool, 1, Some(OLD_DATE), None).await?;
    unstart_request(&app.router, Some(&cookie), "1").await?;

    let reply = start_request(&app.router, Some(&cookie), "1").await?;

    assert_eq!(reply.status, StatusCode::OK, "{}", reply.text);
    let started_at = reply.json()?["startedAt"]
        .as_str()
        .ok_or("falta startedAt")?
        .to_string();
    assert_ne!(started_at, OLD_DATE);
    assert_eq!(
        stored_dates(&app.pool, 1).await?.0.as_deref(),
        Some(started_at.as_str())
    );
    Ok(())
}

#[tokio::test]
async fn undoing_without_a_valid_session_returns_401_and_changes_nothing()
-> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "pendiente").await?;
    start_request(&app.router, Some(&cookie), "1").await?;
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
            let reply = unstart_request(&app.router, cookie, id).await?;

            assert_eq!(reply.status, StatusCode::UNAUTHORIZED, "{cookie:?} {id}");
            assert_eq!(error_code(&reply)?, "unauthorized");
        }
    }
    assert_eq!(started_rows(&app.pool).await?, 1);
    Ok(())
}

#[tokio::test]
async fn undoing_an_id_that_does_not_exist_or_is_not_a_positive_integer_returns_404()
-> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "pendiente").await?;
    start_request(&app.router, Some(&cookie), "1").await?;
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
        let reply = unstart_request(&app.router, Some(&cookie), id).await?;

        assert_eq!(reply.status, StatusCode::NOT_FOUND, "{id}");
        assert_eq!(error_code(&reply)?, "not_found", "{id}");
    }
    assert_eq!(started_rows(&app.pool).await?, 1);
    Ok(())
}

#[tokio::test]
async fn undoing_ignores_a_body_sent_by_the_client() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "pendiente").await?;
    start_request(&app.router, Some(&cookie), "1").await?;
    let body = json!({ "startedAt": "2000-01-01T00:00:00.000Z" }).to_string();

    let reply = task_action(
        &app.router,
        Some(&cookie),
        Method::POST,
        &unstart_path("1"),
        body,
    )
    .await?;

    assert_eq!(reply.status, StatusCode::OK, "{}", reply.text);
    assert_eq!(reply.json()?["startedAt"], Value::Null);
    assert_eq!(stored_dates(&app.pool, 1).await?, (None, None));
    Ok(())
}

#[tokio::test]
async fn undoing_with_other_methods_returns_405_even_without_a_session()
-> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "pendiente").await?;
    start_request(&app.router, Some(&cookie), "1").await?;

    for cookie in [None, Some(cookie.as_str())] {
        for method in [Method::GET, Method::PUT, Method::PATCH, Method::DELETE] {
            let reply = task_action(
                &app.router,
                cookie,
                method.clone(),
                &unstart_path("1"),
                String::new(),
            )
            .await?;

            assert_eq!(reply.status, StatusCode::METHOD_NOT_ALLOWED, "{method}");
            assert_eq!(error_code(&reply)?, "method_not_allowed");
        }
    }
    assert_eq!(started_rows(&app.pool).await?, 1);
    Ok(())
}

#[tokio::test]
async fn a_trailing_slash_returns_the_uniform_404() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "pendiente").await?;
    start_request(&app.router, Some(&cookie), "1").await?;

    for cookie in [None, Some(cookie.as_str())] {
        let reply = task_action(
            &app.router,
            cookie,
            Method::POST,
            "/api/tasks/1/unstart/",
            String::new(),
        )
        .await?;

        assert_eq!(reply.status, StatusCode::NOT_FOUND, "{cookie:?}");
        assert_eq!(error_code(&reply)?, "not_found");
    }
    assert_eq!(started_rows(&app.pool).await?, 1);
    Ok(())
}

#[tokio::test]
async fn undoing_with_the_pool_closed_returns_503() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "pendiente").await?;
    app.pool.close().await;

    let reply = unstart_request(&app.router, Some(&cookie), "1").await?;

    assert_eq!(reply.status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(error_code(&reply)?, "database_unavailable");
    Ok(())
}

#[tokio::test]
async fn undoing_with_a_valid_session_and_no_task_table_returns_503() -> Result<(), Box<dyn Error>>
{
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    sqlx::query("ALTER TABLE task RENAME TO task_old")
        .execute(&app.pool)
        .await?;

    let reply = unstart_request(&app.router, Some(&cookie), "1").await?;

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
async fn the_list_after_undoing_shows_null_in_the_same_place() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    for (text, id) in [("uno", "1"), ("dos", "2"), ("tres", "3")] {
        add_task(&app, &cookie, text).await?;
        start_request(&app.router, Some(&cookie), id).await?;
    }
    unstart_request(&app.router, Some(&cookie), "2").await?;

    let listed = list_tasks(&app.router, &cookie).await?;

    let tasks = listed["tasks"].as_array().ok_or("falta tasks")?;
    let ids: Vec<&Value> = tasks.iter().map(|task| &task["id"]).collect();
    let unstarted: Vec<bool> = tasks
        .iter()
        .map(|task| task["startedAt"].is_null())
        .collect();
    assert_eq!(ids, [3, 2, 1]);
    assert_eq!(unstarted, [false, true, false]);
    assert_eq!(started_rows(&app.pool).await?, 2);
    Ok(())
}
