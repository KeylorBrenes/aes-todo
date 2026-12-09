use std::error::Error;

use axum::Router;
use axum::http::{Method, StatusCode, header};
use serde_json::{Value, json};
use sqlx::SqlitePool;

mod common;
use common::{LOCKOUT_SECONDS, Reply, TestApp, send, start_with_account};

const JSON: Option<&str> = Some("application/json");

async fn post_label(
    router: &Router,
    cookie: Option<&str>,
    name: &str,
    color: &str,
) -> Result<Reply, Box<dyn Error>> {
    post_label_body(
        router,
        JSON,
        cookie,
        json!({ "name": name, "color": color }).to_string(),
    )
    .await
}

async fn post_label_body(
    router: &Router,
    content_type: Option<&str>,
    cookie: Option<&str>,
    body: String,
) -> Result<Reply, Box<dyn Error>> {
    send(
        router,
        Method::POST,
        "/api/labels",
        content_type,
        cookie,
        body,
    )
    .await
}

async fn get_labels(router: &Router, cookie: Option<&str>) -> Result<Reply, Box<dyn Error>> {
    send(
        router,
        Method::GET,
        "/api/labels",
        None,
        cookie,
        String::new(),
    )
    .await
}

async fn label_rows(pool: &SqlitePool) -> Result<i64, Box<dyn Error>> {
    Ok(sqlx::query_scalar("SELECT COUNT(*) FROM label")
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

fn fields_of(reply: &Reply) -> Result<Value, Box<dyn Error>> {
    Ok(reply.json()?["error"]["fields"].clone())
}

#[tokio::test]
async fn creating_returns_201_with_the_id_and_the_trimmed_name() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;

    let reply = post_label(&app.router, Some(&cookie), "  Casa  ", "tomato").await?;

    assert_eq!(reply.status, StatusCode::CREATED, "{}", reply.text);
    assert_eq!(
        reply.json()?,
        json!({ "id": 1, "name": "Casa", "color": "tomato" })
    );
    assert_eq!(reply.header(header::SET_COOKIE), None);
    Ok(())
}

#[tokio::test]
async fn the_eight_palette_colors_are_accepted() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;
    let colors = [
        "tomato", "amber", "olive", "teal", "blue", "violet", "pink", "slate",
    ];

    for (index, color) in colors.iter().enumerate() {
        let reply = post_label(&app.router, Some(&cookie), &format!("e{index}"), color).await?;

        assert_eq!(reply.status, StatusCode::CREATED, "{color}");
        assert_eq!(reply.json()?["color"], *color);
    }
    Ok(())
}

#[tokio::test]
async fn listing_without_labels_returns_an_empty_list() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;

    let reply = get_labels(&app.router, Some(&cookie)).await?;

    assert_eq!(reply.status, StatusCode::OK);
    assert_eq!(reply.json()?, json!({ "labels": [] }));
    Ok(())
}

#[tokio::test]
async fn listing_returns_all_by_ascending_id_with_the_names_as_stored() -> Result<(), Box<dyn Error>>
{
    let (app, cookie) = signed_in_app().await?;
    for (name, color) in [("zorro", "blue"), ("Árbol", "olive"), ("casa", "slate")] {
        post_label(&app.router, Some(&cookie), name, color).await?;
    }

    let reply = get_labels(&app.router, Some(&cookie)).await?;

    assert_eq!(reply.status, StatusCode::OK);
    assert_eq!(
        reply.json()?,
        json!({ "labels": [
            { "id": 1, "name": "zorro", "color": "blue" },
            { "id": 2, "name": "Árbol", "color": "olive" },
            { "id": 3, "name": "casa", "color": "slate" },
        ] })
    );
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
        let listed = get_labels(&app.router, cookie).await?;
        let created = post_label(&app.router, cookie, "No", "tomato").await?;
        let invalid = post_label_body(&app.router, JSON, cookie, "no es json".to_string()).await?;

        for reply in [listed, created, invalid] {
            assert_eq!(reply.status, StatusCode::UNAUTHORIZED, "{cookie:?}");
            assert_eq!(error_code(&reply)?, "unauthorized");
            assert_eq!(reply.header(header::SET_COOKIE), None, "{cookie:?}");
        }
    }
    assert_eq!(label_rows(&app.pool).await?, 0);
    Ok(())
}

#[tokio::test]
async fn the_limit_of_30_code_points_is_accepted_also_with_emoji() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;

    for name in ["a".repeat(30), "😀".repeat(30)] {
        let reply = post_label(&app.router, Some(&cookie), &name, "teal").await?;

        assert_eq!(reply.status, StatusCode::CREATED, "{name}");
        assert_eq!(reply.json()?["name"], name);
    }
    Ok(())
}

#[tokio::test]
async fn a_name_that_is_empty_or_too_long_is_rejected_and_nothing_is_saved()
-> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;
    let cases = [
        ("", "required"),
        ("   ", "required"),
        ("\u{3000}", "required"),
        (&"a".repeat(31), "length"),
        (&"😀".repeat(31), "length"),
    ];

    for (name, code) in cases {
        let reply = post_label(&app.router, Some(&cookie), name, "tomato").await?;

        assert_eq!(reply.status, StatusCode::BAD_REQUEST, "{code}");
        assert_eq!(error_code(&reply)?, "validation_failed");
        assert_eq!(fields_of(&reply)?, json!({ "name": code }));
    }
    assert_eq!(label_rows(&app.pool).await?, 0);
    Ok(())
}

#[tokio::test]
async fn a_repeated_name_ignores_case_and_edges_but_not_accents() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;
    post_label(&app.router, Some(&cookie), "Casa", "tomato").await?;
    post_label(&app.router, Some(&cookie), "éxito", "blue").await?;

    for name in ["casa", " CASA ", "Casa", "ÉXITO"] {
        let reply = post_label(&app.router, Some(&cookie), name, "amber").await?;

        assert_eq!(reply.status, StatusCode::BAD_REQUEST, "{name}");
        assert_eq!(error_code(&reply)?, "validation_failed");
        assert_eq!(fields_of(&reply)?, json!({ "name": "taken" }), "{name}");
    }
    assert_eq!(label_rows(&app.pool).await?, 2);
    Ok(())
}

#[tokio::test]
async fn a_name_that_differs_only_by_an_accent_is_a_different_label() -> Result<(), Box<dyn Error>>
{
    let (app, cookie) = signed_in_app().await?;
    post_label(&app.router, Some(&cookie), "Cafe", "tomato").await?;

    let reply = post_label(&app.router, Some(&cookie), "Café", "tomato").await?;

    assert_eq!(reply.status, StatusCode::CREATED);
    assert_eq!(label_rows(&app.pool).await?, 2);
    Ok(())
}

#[tokio::test]
async fn two_simultaneous_posts_of_the_same_name_leave_only_one() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;

    let (first, second) = tokio::join!(
        post_label(&app.router, Some(&cookie), "Casa", "tomato"),
        post_label(&app.router, Some(&cookie), "casa", "blue"),
    );

    let mut statuses = [first?.status, second?.status];
    statuses.sort();
    assert_eq!(statuses, [StatusCode::CREATED, StatusCode::BAD_REQUEST]);
    assert_eq!(label_rows(&app.pool).await?, 1);
    Ok(())
}

#[tokio::test]
async fn a_color_outside_the_palette_is_invalid_and_nothing_is_saved() -> Result<(), Box<dyn Error>>
{
    let (app, cookie) = signed_in_app().await?;

    for color in ["Tomato", " tomato", "red", ""] {
        let reply = post_label(&app.router, Some(&cookie), "Casa", color).await?;

        assert_eq!(reply.status, StatusCode::BAD_REQUEST, "{color:?}");
        assert_eq!(error_code(&reply)?, "validation_failed");
        assert_eq!(fields_of(&reply)?, json!({ "color": "invalid" }));
    }
    assert_eq!(label_rows(&app.pool).await?, 0);
    Ok(())
}

#[tokio::test]
async fn an_empty_name_and_an_invalid_color_report_both_fields() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;

    let reply = post_label(&app.router, Some(&cookie), "", "red").await?;

    assert_eq!(reply.status, StatusCode::BAD_REQUEST);
    assert_eq!(
        fields_of(&reply)?,
        json!({ "name": "required", "color": "invalid" })
    );
    assert_eq!(label_rows(&app.pool).await?, 0);
    Ok(())
}

#[tokio::test]
async fn bodies_that_are_not_json_or_miss_a_field_return_invalid_body() -> Result<(), Box<dyn Error>>
{
    let (app, cookie) = signed_in_app().await?;
    let cases: Vec<(Option<&str>, String)> = vec![
        (JSON, "no es json".to_string()),
        (JSON, String::new()),
        (JSON, "{}".to_string()),
        (JSON, json!({ "color": "tomato" }).to_string()),
        (JSON, json!({ "name": "Casa" }).to_string()),
        (JSON, json!({ "name": "Casa", "color": 3 }).to_string()),
        (JSON, json!({ "name": null, "color": "tomato" }).to_string()),
        (
            None,
            json!({ "name": "Casa", "color": "tomato" }).to_string(),
        ),
    ];

    for (content_type, body) in cases {
        let reply = post_label_body(&app.router, content_type, Some(&cookie), body.clone()).await?;

        assert_eq!(
            reply.status,
            StatusCode::BAD_REQUEST,
            "{content_type:?} {body:?}"
        );
        assert_eq!(error_code(&reply)?, "invalid_body");
    }
    assert_eq!(label_rows(&app.pool).await?, 0);
    Ok(())
}

#[tokio::test]
async fn an_unknown_field_is_ignored() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;
    let body = json!({ "name": "Casa", "color": "pink", "id": 99 }).to_string();

    let reply = post_label_body(&app.router, JSON, Some(&cookie), body).await?;

    assert_eq!(reply.status, StatusCode::CREATED);
    assert_eq!(reply.json()?["id"], 1);
    Ok(())
}

#[tokio::test]
async fn with_the_pool_closed_both_routes_return_503() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = signed_in_app().await?;
    app.pool.close().await;

    let listed = get_labels(&app.router, Some(&cookie)).await?;
    let created = post_label(&app.router, Some(&cookie), "Casa", "tomato").await?;

    for reply in [listed, created] {
        assert_eq!(reply.status, StatusCode::SERVICE_UNAVAILABLE);
        assert_eq!(error_code(&reply)?, "database_unavailable");
    }
    Ok(())
}
