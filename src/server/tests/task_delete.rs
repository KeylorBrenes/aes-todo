use std::error::Error;

use axum::http::{Method, StatusCode};
use serde_json::{Value, json};
use sqlx::SqlitePool;

mod common;
use common::{
    LOCKOUT_SECONDS, TestApp, add_task, error_code, list_tasks, send, shape, start_request,
    start_with_account, stored_dates, task_action,
};

const DATE_SHAPE: &str = "9999-99-99T99:99:99.999Z";
const ACTIONS: [&str; 2] = ["delete", "restore"];

/// `POST /api/tasks/{id}/{action}` con la sesión dada, sin cuerpo.
async fn call(
    app: &TestApp,
    cookie: Option<&str>,
    action: &str,
    id: &str,
) -> Result<common::Reply, Box<dyn Error>> {
    let path = format!("/api/tasks/{id}/{action}");

    task_action(&app.router, cookie, Method::POST, &path, String::new()).await
}

/// Lo mismo, comprobando que responde 200, y devuelve el cuerpo.
async fn act(app: &TestApp, cookie: &str, action: &str, id: &str) -> Result<Value, Box<dyn Error>> {
    let reply = call(app, Some(cookie), action, id).await?;

    assert_eq!(reply.status, StatusCode::OK, "{}", reply.text);
    reply.json()
}

async fn task_rows(pool: &SqlitePool) -> Result<i64, Box<dyn Error>> {
    Ok(sqlx::query_scalar("SELECT COUNT(*) FROM task")
        .fetch_one(pool)
        .await?)
}

#[tokio::test]
async fn deleting_returns_the_task_with_its_deleted_at_and_keeps_the_row()
-> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "pendiente").await?;

    let body = act(&app, &cookie, "delete", "1").await?;

    let deleted_at = body["deletedAt"].as_str().ok_or("falta deletedAt")?;
    assert_eq!(shape(deleted_at), DATE_SHAPE);
    assert_eq!(body["id"], 1);
    assert_eq!(body["text"], "pendiente");
    assert_eq!(body["startedAt"], Value::Null);
    assert_eq!(body["completedAt"], Value::Null);
    assert_eq!(body.as_object().ok_or("no es un objeto")?.len(), 6);
    assert_eq!(task_rows(&app.pool).await?, 1);
    assert_eq!(
        stored_dates(&app.pool, 1).await?.2.as_deref(),
        Some(deleted_at)
    );
    Ok(())
}

#[tokio::test]
async fn deleting_twice_keeps_the_first_deleted_at() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "pendiente").await?;
    let first = act(&app, &cookie, "delete", "1").await?;

    let second = act(&app, &cookie, "delete", "1").await?;

    assert_eq!(second, first);
    Ok(())
}

#[tokio::test]
async fn deleting_a_started_and_a_completed_task_keeps_their_dates() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "iniciada").await?;
    add_task(&app, &cookie, "completada").await?;
    start_request(&app.router, Some(&cookie), "1").await?;
    act(&app, &cookie, "complete", "2").await?;
    let before = [
        stored_dates(&app.pool, 1).await?,
        stored_dates(&app.pool, 2).await?,
    ];

    for id in ["1", "2"] {
        act(&app, &cookie, "delete", id).await?;
    }

    for (index, id) in [1, 2].into_iter().enumerate() {
        let (started, completed, deleted) = stored_dates(&app.pool, id).await?;
        assert_eq!((&started, &completed), (&before[index].0, &before[index].1));
        assert!(deleted.is_some());
    }
    assert!(before[0].0.is_some() && before[1].1.is_some());
    Ok(())
}

#[tokio::test]
async fn restoring_clears_deleted_at_and_keeps_everything_else() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "pendiente").await?;
    start_request(&app.router, Some(&cookie), "1").await?;
    let mut before = act(&app, &cookie, "complete", "1").await?;
    act(&app, &cookie, "delete", "1").await?;

    let restored = act(&app, &cookie, "restore", "1").await?;

    before["deletedAt"] = Value::Null;
    assert_eq!(restored, before);
    assert_eq!(stored_dates(&app.pool, 1).await?.2, None);
    Ok(())
}

#[tokio::test]
async fn restoring_a_task_that_is_not_deleted_changes_nothing() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "pendiente").await?;
    let before = stored_dates(&app.pool, 1).await?;

    let body = act(&app, &cookie, "restore", "1").await?;

    assert_eq!(body["deletedAt"], Value::Null);
    assert_eq!(body["text"], "pendiente");
    assert_eq!(stored_dates(&app.pool, 1).await?, before);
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
        "+1",
        "01",
        "99999999999999999999",
    ];

    for action in ACTIONS {
        for id in ids {
            let reply = call(&app, Some(&cookie), action, id).await?;

            assert_eq!(reply.status, StatusCode::NOT_FOUND, "{action} {id}");
            assert_eq!(error_code(&reply)?, "not_found", "{action} {id}");
        }
    }
    assert_eq!(stored_dates(&app.pool, 1).await?.2, None);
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

    for action in ACTIONS {
        for cookie in cookies {
            for id in ["1", "99"] {
                let reply = call(&app, cookie, action, id).await?;

                assert_eq!(reply.status, StatusCode::UNAUTHORIZED, "{action} {id}");
                assert_eq!(error_code(&reply)?, "unauthorized");
            }
        }
    }
    assert_eq!(stored_dates(&app.pool, 1).await?.2, None);
    Ok(())
}

#[tokio::test]
async fn other_methods_return_405_and_a_body_sent_by_the_client_is_ignored()
-> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "pendiente").await?;

    for action in ACTIONS {
        let path = format!("/api/tasks/1/{action}");
        for method in [Method::GET, Method::PUT, Method::DELETE] {
            let reply =
                task_action(&app.router, Some(&cookie), method, &path, String::new()).await?;

            assert_eq!(reply.status, StatusCode::METHOD_NOT_ALLOWED, "{action}");
            assert_eq!(error_code(&reply)?, "method_not_allowed");
        }
        let body = json!({ "deletedAt": "2000-01-01T00:00:00.000Z" }).to_string();
        let reply = task_action(&app.router, Some(&cookie), Method::POST, &path, body).await?;

        assert_eq!(reply.status, StatusCode::OK, "{action} {}", reply.text);
    }
    Ok(())
}

#[tokio::test]
async fn with_the_pool_closed_it_returns_503() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "pendiente").await?;
    app.pool.close().await;

    for action in ACTIONS {
        let reply = call(&app, Some(&cookie), action, "1").await?;

        assert_eq!(reply.status, StatusCode::SERVICE_UNAVAILABLE, "{action}");
        assert_eq!(error_code(&reply)?, "database_unavailable");
    }
    Ok(())
}

async fn listed_ids(app: &TestApp, cookie: &str) -> Result<Vec<i64>, Box<dyn Error>> {
    let body = list_tasks(&app.router, cookie).await?;
    let tasks = body["tasks"].as_array().ok_or("falta tasks")?;

    Ok(tasks
        .iter()
        .filter_map(|task| task["id"].as_i64())
        .collect())
}

#[tokio::test]
async fn the_list_skips_a_deleted_task_and_restoring_puts_it_back_in_its_place()
-> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    for text in ["uno", "dos", "tres"] {
        add_task(&app, &cookie, text).await?;
    }

    act(&app, &cookie, "delete", "2").await?;

    assert_eq!(listed_ids(&app, &cookie).await?, [3, 1]);
    act(&app, &cookie, "restore", "2").await?;
    assert_eq!(listed_ids(&app, &cookie).await?, [3, 2, 1]);
    Ok(())
}

#[tokio::test]
async fn editing_starting_completing_or_unstarting_a_deleted_task_returns_404()
-> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    add_task(&app, &cookie, "original").await?;
    start_request(&app.router, Some(&cookie), "1").await?;
    act(&app, &cookie, "delete", "1").await?;
    let before = stored_dates(&app.pool, 1).await?;
    let edit = json!({ "text": "cambiado" }).to_string();
    let calls = [
        (Method::PATCH, "/api/tasks/1", edit),
        (Method::POST, "/api/tasks/1/start", String::new()),
        (Method::POST, "/api/tasks/1/complete", String::new()),
        (Method::POST, "/api/tasks/1/unstart", String::new()),
    ];

    for (method, path, body) in calls {
        let reply = task_action(&app.router, Some(&cookie), method, path, body).await?;

        assert_eq!(reply.status, StatusCode::NOT_FOUND, "{path}");
        assert_eq!(error_code(&reply)?, "not_found", "{path}");
    }

    assert_eq!(stored_dates(&app.pool, 1).await?, before);
    let text: String = sqlx::query_scalar("SELECT text FROM task WHERE id = 1")
        .fetch_one(&app.pool)
        .await?;
    assert_eq!(text, "original");
    Ok(())
}
