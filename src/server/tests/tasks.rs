use std::error::Error;

use axum::Router;
use axum::http::{Method, StatusCode, header};
use serde_json::{Value, json};
use sqlx::SqlitePool;

mod common;
use common::{Reply, error_code, send, shape, signed_in_app};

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

const DATE_SHAPE: &str = "9999-99-99T99:99:99.999Z";

fn created_at_of(task: &Value) -> Result<&str, Box<dyn Error>> {
    Ok(task["createdAt"].as_str().ok_or("falta createdAt")?)
}

#[tokio::test]
async fn creating_returns_201_with_the_id_and_the_normalized_text() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;

    let reply = post_text(&app.router, Some(&cookie), "  uno\r\ndos\rtres \n").await?;

    assert_eq!(reply.status, StatusCode::CREATED, "{}", reply.text);
    let body = reply.json()?;
    assert_eq!(body["id"], 1);
    assert_eq!(body["text"], "uno\ndos\ntres");
    assert_eq!(shape(created_at_of(&body)?), DATE_SHAPE);
    assert_eq!(body["startedAt"], Value::Null);
    assert_eq!(body["completedAt"], Value::Null);
    assert_eq!(body["deletedAt"], Value::Null);
    assert_eq!(body.as_object().ok_or("no es un objeto")?.len(), 6);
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

    let body = reply.json()?;
    let tasks = body["tasks"].as_array().ok_or("falta tasks")?;
    let ids: Vec<i64> = tasks
        .iter()
        .filter_map(|task| task["id"].as_i64())
        .collect();
    let texts: Vec<&str> = tasks
        .iter()
        .filter_map(|task| task["text"].as_str())
        .collect();
    assert_eq!(ids, [3, 2, 1]);
    assert_eq!(texts, ["repetida", "repetida", "primera"]);
    for task in tasks {
        assert_eq!(shape(created_at_of(task)?), DATE_SHAPE);
        assert_eq!(task["startedAt"], Value::Null);
        assert_eq!(task["completedAt"], Value::Null);
        assert_eq!(task["deletedAt"], Value::Null);
    }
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

    assert_eq!(shape(&created_at), DATE_SHAPE, "{created_at}");
    Ok(())
}

#[tokio::test]
async fn the_date_of_the_201_is_the_stored_one_and_the_list_returns_the_same()
-> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;

    let created = post_text(&app.router, Some(&cookie), "con fecha").await?;
    let listed = get_tasks(&app.router, Some(&cookie)).await?;

    let stored: String = sqlx::query_scalar("SELECT created_at FROM task")
        .fetch_one(&app.pool)
        .await?;
    assert_eq!(created_at_of(&created.json()?)?, stored);
    assert_eq!(created_at_of(&listed.json()?["tasks"][0])?, stored);
    Ok(())
}

#[tokio::test]
async fn an_old_stored_date_is_delivered_as_it_is() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;
    post_text(&app.router, Some(&cookie), "antigua").await?;
    sqlx::query("UPDATE task SET created_at = '2001-02-03T04:05:06.789Z'")
        .execute(&app.pool)
        .await?;

    let listed = get_tasks(&app.router, Some(&cookie)).await?;

    assert_eq!(
        created_at_of(&listed.json()?["tasks"][0])?,
        "2001-02-03T04:05:06.789Z"
    );
    Ok(())
}

#[tokio::test]
async fn a_created_at_sent_by_the_client_is_ignored() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;
    let body = json!({ "text": "con fecha ajena", "createdAt": "2001-02-03T04:05:06.789Z" });

    let reply = post_task_body(&app.router, JSON, Some(&cookie), body.to_string()).await?;

    assert_eq!(reply.status, StatusCode::CREATED, "{}", reply.text);
    let stored: String = sqlx::query_scalar("SELECT created_at FROM task")
        .fetch_one(&app.pool)
        .await?;
    assert_ne!(stored, "2001-02-03T04:05:06.789Z");
    assert_eq!(created_at_of(&reply.json()?)?, stored);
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
        let reply = send(
            &app.router,
            Method::GET,
            "/api/tasks/",
            None,
            cookie,
            String::new(),
        )
        .await?;

        assert_eq!(reply.status, StatusCode::NOT_FOUND);
        assert_eq!(error_code(&reply)?, "not_found");
    }
    Ok(())
}

#[tokio::test]
async fn a_task_path_accepts_only_patch_and_its_edges_are_uniform() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;

    for cookie in [None, Some(cookie.as_str())] {
        for method in [Method::GET, Method::POST, Method::PUT, Method::DELETE] {
            let reply = patch_request(&app.router, cookie, method.clone(), "1", "").await?;

            assert_eq!(reply.status, StatusCode::METHOD_NOT_ALLOWED, "{method}");
            assert_eq!(error_code(&reply)?, "method_not_allowed");
        }
        for uri in ["/api/tasks/1/", "/api/tasks/1/x"] {
            let reply = send(&app.router, Method::PATCH, uri, JSON, cookie, "{}".into()).await?;

            assert_eq!(reply.status, StatusCode::NOT_FOUND, "{uri}");
            assert_eq!(error_code(&reply)?, "not_found");
        }
    }
    Ok(())
}

async fn patch_request(
    router: &Router,
    cookie: Option<&str>,
    method: Method,
    id: &str,
    body: &str,
) -> Result<Reply, Box<dyn Error>> {
    let path = format!("/api/tasks/{id}");
    let content_type = (!body.is_empty()).then_some("application/json");

    send(
        router,
        method,
        &path,
        content_type,
        cookie,
        body.to_string(),
    )
    .await
}

async fn patch_body(
    router: &Router,
    cookie: Option<&str>,
    id: &str,
    body: Value,
) -> Result<Reply, Box<dyn Error>> {
    patch_request(router, cookie, Method::PATCH, id, &body.to_string()).await
}

async fn patch_text(
    router: &Router,
    cookie: Option<&str>,
    id: &str,
    text: &str,
) -> Result<Reply, Box<dyn Error>> {
    patch_body(router, cookie, id, json!({ "text": text })).await
}

async fn stored_text(pool: &SqlitePool, id: i64) -> Result<String, Box<dyn Error>> {
    Ok(sqlx::query_scalar("SELECT text FROM task WHERE id = ?")
        .bind(id)
        .fetch_one(pool)
        .await?)
}

#[tokio::test]
async fn patching_returns_200_with_the_normalized_text_and_the_same_dates()
-> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;
    let created = post_text(&app.router, Some(&cookie), "antes")
        .await?
        .json()?;

    let reply = patch_text(&app.router, Some(&cookie), "1", "  a\r\nb  ").await?;

    assert_eq!(reply.status, StatusCode::OK, "{}", reply.text);
    let body = reply.json()?;
    assert_eq!(body["id"], 1);
    assert_eq!(body["text"], "a\nb");
    assert_eq!(body["createdAt"], created["createdAt"]);
    assert_eq!(body["startedAt"], Value::Null);
    assert_eq!(body["completedAt"], Value::Null);
    assert_eq!(body["deletedAt"], Value::Null);
    assert_eq!(reply.header(header::SET_COOKIE), None);
    assert_eq!(stored_text(&app.pool, 1).await?, "a\nb");
    Ok(())
}

#[tokio::test]
async fn patching_keeps_the_start_time_of_a_started_task() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;
    post_text(&app.router, Some(&cookie), "antes").await?;
    let started = send(
        &app.router,
        Method::POST,
        "/api/tasks/1/start",
        None,
        Some(&cookie),
        String::new(),
    )
    .await?
    .json()?;

    let reply = patch_text(&app.router, Some(&cookie), "1", "después").await?;

    assert_eq!(reply.status, StatusCode::OK, "{}", reply.text);
    let body = reply.json()?;
    assert_eq!(body["startedAt"], started["startedAt"]);
    assert_ne!(body["startedAt"], Value::Null);
    assert_eq!(body["createdAt"], started["createdAt"]);
    Ok(())
}

#[tokio::test]
async fn patching_changes_only_the_requested_task_and_keeps_the_list_order()
-> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;
    for text in ["primera", "segunda", "tercera"] {
        post_text(&app.router, Some(&cookie), text).await?;
    }

    patch_text(&app.router, Some(&cookie), "2", "cambiada").await?;

    let listed = get_tasks(&app.router, Some(&cookie)).await?.json()?;
    let tasks = listed["tasks"].as_array().ok_or("falta tasks")?;
    let texts: Vec<&str> = tasks.iter().filter_map(|t| t["text"].as_str()).collect();
    let ids: Vec<i64> = tasks.iter().filter_map(|t| t["id"].as_i64()).collect();
    assert_eq!(ids, [3, 2, 1]);
    assert_eq!(texts, ["tercera", "cambiada", "primera"]);
    Ok(())
}

#[tokio::test]
async fn patching_with_the_same_text_returns_200_and_changes_nothing() -> Result<(), Box<dyn Error>>
{
    let (app, cookie) = signed_in_app().await?;
    let created = post_text(&app.router, Some(&cookie), "igual")
        .await?
        .json()?;

    let reply = patch_text(&app.router, Some(&cookie), "1", "igual").await?;

    assert_eq!(reply.status, StatusCode::OK, "{}", reply.text);
    assert_eq!(reply.json()?, created);
    Ok(())
}

#[tokio::test]
async fn a_patched_text_with_quotes_html_emoji_and_line_breaks_comes_back_intact()
-> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;
    post_text(&app.router, Some(&cookie), "antes").await?;
    let text = "'; DROP TABLE task; -- \"x\" <script>alert(1)</script> 😀\n\nfin";

    let reply = patch_text(&app.router, Some(&cookie), "1", text).await?;
    let listed = get_tasks(&app.router, Some(&cookie)).await?;

    assert_eq!(reply.json()?["text"], text);
    assert_eq!(listed.json()?["tasks"][0]["text"], text);
    Ok(())
}

#[tokio::test]
async fn patching_with_500_characters_is_accepted_and_501_is_length() -> Result<(), Box<dyn Error>>
{
    let (app, cookie) = signed_in_app().await?;
    post_text(&app.router, Some(&cookie), "antes").await?;

    let accepted = patch_text(&app.router, Some(&cookie), "1", &"😀".repeat(500)).await?;
    let rejected = patch_text(&app.router, Some(&cookie), "1", &"a".repeat(501)).await?;

    assert_eq!(accepted.status, StatusCode::OK);
    assert_eq!(rejected.status, StatusCode::BAD_REQUEST);
    assert_eq!(error_code(&rejected)?, "validation_failed");
    assert_eq!(
        rejected.json()?["error"]["fields"],
        json!({ "text": "length" })
    );
    assert_eq!(stored_text(&app.pool, 1).await?, "😀".repeat(500));
    Ok(())
}

#[tokio::test]
async fn patching_with_an_empty_text_is_required_even_for_a_missing_task()
-> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;
    post_text(&app.router, Some(&cookie), "antes").await?;

    for id in ["1", "99"] {
        for text in ["", " \t\r\n\u{3000}"] {
            let reply = patch_text(&app.router, Some(&cookie), id, text).await?;

            assert_eq!(reply.status, StatusCode::BAD_REQUEST, "{id} {text:?}");
            assert_eq!(error_code(&reply)?, "validation_failed");
            assert_eq!(
                reply.json()?["error"]["fields"],
                json!({ "text": "required" })
            );
        }
    }
    assert_eq!(stored_text(&app.pool, 1).await?, "antes");
    Ok(())
}

#[tokio::test]
async fn patching_ignores_the_dates_and_the_id_sent_by_the_client() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;
    let created = post_text(&app.router, Some(&cookie), "antes")
        .await?
        .json()?;
    let body = json!({
        "text": "después",
        "id": 7,
        "createdAt": "2001-02-03T04:05:06.789Z",
        "startedAt": "2001-02-03T04:05:06.789Z",
    });

    let reply = patch_body(&app.router, Some(&cookie), "1", body).await?;

    assert_eq!(reply.status, StatusCode::OK, "{}", reply.text);
    assert_eq!(
        reply.json()?,
        json!({
            "id": 1,
            "text": "después",
            "createdAt": created["createdAt"],
            "startedAt": null,
            "completedAt": null,
            "deletedAt": null
        })
    );
    assert_eq!(task_rows(&app.pool).await?, 1);
    Ok(())
}

#[tokio::test]
async fn patching_with_bodies_that_are_not_json_with_a_text_returns_invalid_body()
-> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;
    post_text(&app.router, Some(&cookie), "antes").await?;
    let cases: [(Option<&str>, &str); 6] = [
        (JSON, "no es json"),
        (JSON, ""),
        (JSON, "{}"),
        (JSON, r#"{"text":1}"#),
        (JSON, r#"{"text":null}"#),
        (None, r#"{"text":"hola"}"#),
    ];

    for (content_type, body) in cases {
        let path = "/api/tasks/1";
        let (method, cookie) = (Method::PATCH, Some(cookie.as_str()));
        let reply = send(&app.router, method, path, content_type, cookie, body.into()).await?;

        assert_eq!(
            reply.status,
            StatusCode::BAD_REQUEST,
            "{content_type:?} {body:?}"
        );
        assert_eq!(error_code(&reply)?, "invalid_body");
    }
    assert_eq!(stored_text(&app.pool, 1).await?, "antes");
    Ok(())
}

#[tokio::test]
async fn patching_a_missing_or_invalid_id_returns_404() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;
    post_text(&app.router, Some(&cookie), "antes").await?;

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
        let reply = patch_text(&app.router, Some(&cookie), id, "nuevo").await?;

        assert_eq!(reply.status, StatusCode::NOT_FOUND, "{id}");
        assert_eq!(error_code(&reply)?, "not_found");
        assert_eq!(reply.json()?["error"]["message"], "La tarea no existe");
    }
    assert_eq!(stored_text(&app.pool, 1).await?, "antes");
    Ok(())
}

#[tokio::test]
async fn patching_without_a_valid_session_returns_401_and_changes_nothing()
-> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;
    post_text(&app.router, Some(&cookie), "antes").await?;
    send(
        &app.router,
        Method::DELETE,
        "/api/session",
        None,
        Some(&cookie),
        String::new(),
    )
    .await?;

    for cookie in [None, Some("aes_session=desconocida"), Some(cookie.as_str())] {
        for id in ["1", "99", "abc"] {
            let reply = patch_text(&app.router, cookie, id, "nuevo").await?;

            assert_eq!(reply.status, StatusCode::UNAUTHORIZED, "{cookie:?} {id}");
            assert_eq!(error_code(&reply)?, "unauthorized");
        }
    }
    assert_eq!(stored_text(&app.pool, 1).await?, "antes");
    Ok(())
}

#[tokio::test]
async fn patching_with_the_pool_closed_or_without_the_table_returns_503()
-> Result<(), Box<dyn Error>> {
    let (broken, cookie) = signed_in_app().await?;
    sqlx::query("ALTER TABLE task RENAME TO task_old")
        .execute(&broken.pool)
        .await?;
    let (closed, closed_cookie) = signed_in_app().await?;
    closed.pool.close().await;

    for (router, cookie) in [(&broken.router, &cookie), (&closed.router, &closed_cookie)] {
        let reply = patch_text(router, Some(cookie), "1", "nuevo").await?;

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
async fn patching_and_creating_with_the_same_raw_text_store_the_same_text()
-> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;
    post_text(&app.router, Some(&cookie), "antes").await?;
    let samples = [
        "tarea",
        "  tarea  ",
        "a\r\nb\rc\nd",
        "\r\n\r\nhola\r\n",
        "\u{a0}hola\u{3000}",
        "😀 \r\n 😀",
        "a\r\r\nb",
        "  \t uno\t\r dos \n ",
        "uno\r\ndos\rtres\ncuatro",
        "  uno   dos\t\ttres  ",
        "'; DROP TABLE task; -- \"x\" <script>alert(1)</script> 😀\n\nfin",
    ];

    for raw in samples {
        let created = post_text(&app.router, Some(&cookie), raw).await?.json()?;
        let patched = patch_text(&app.router, Some(&cookie), "1", raw)
            .await?
            .json()?;

        assert_eq!(patched["text"], created["text"], "{raw:?}");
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
