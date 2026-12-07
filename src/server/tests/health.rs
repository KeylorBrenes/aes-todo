use std::error::Error;
use std::path::Path;

use axum::Router;
use axum::http::{Method, StatusCode};
use serde_json::Value;
use sqlx::SqlitePool;

mod common;
use common::{send, start};

async fn get(router: Router, uri: &str) -> Result<(StatusCode, Value), Box<dyn Error>> {
    let reply = send(&router, Method::GET, uri, None, None, String::new()).await?;

    Ok((reply.status, serde_json::from_str(&reply.text)?))
}

async fn applied_migrations(pool: &SqlitePool) -> Result<i64, Box<dyn Error>> {
    let count = sqlx::query_scalar("SELECT COUNT(*) FROM _sqlx_migrations")
        .fetch_one(pool)
        .await?;

    Ok(count)
}

fn assert_created_database(db_path: &Path) {
    assert!(
        db_path.exists(),
        "no se creó la base de datos en {}",
        db_path.display()
    );
}

#[tokio::test]
async fn health_creates_the_database_and_applies_migrations() -> Result<(), Box<dyn Error>> {
    let app = start().await?;

    assert_created_database(&app.db_path);
    let project_migrations = i64::try_from(sqlx::migrate!("./migrations").iter().count())?;
    assert_eq!(applied_migrations(&app.pool).await?, project_migrations);

    let (status, body) = get(app.router, "/api/health").await?;

    assert_eq!(status, StatusCode::OK);
    assert_eq!(body, serde_json::json!({ "status": "ok" }));
    Ok(())
}

#[tokio::test]
async fn health_reports_database_unavailable_when_the_pool_is_closed() -> Result<(), Box<dyn Error>>
{
    let app = start().await?;
    app.pool.close().await;

    let (status, body) = get(app.router, "/api/health").await?;

    assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(body["error"]["code"], "database_unavailable");
    Ok(())
}

#[tokio::test]
async fn unknown_api_route_returns_the_uniform_not_found_body() -> Result<(), Box<dyn Error>> {
    let app = start().await?;

    let (status, body) = get(app.router, "/api/nada").await?;

    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(body["error"]["code"], "not_found");
    Ok(())
}

#[tokio::test]
async fn api_root_with_trailing_slash_returns_the_uniform_not_found_body()
-> Result<(), Box<dyn Error>> {
    let app = start().await?;

    let (status, text) = send(&app.router, Method::GET, "/api/", None, None, String::new())
        .await
        .map(|reply| (reply.status, reply.text))?;

    assert_eq!(status, StatusCode::NOT_FOUND, "cuerpo: {text}");
    let body: Value = serde_json::from_str(&text)?;
    assert_eq!(body["error"]["code"], "not_found");
    Ok(())
}

#[tokio::test]
async fn health_rejects_other_methods_with_the_uniform_error_body() -> Result<(), Box<dyn Error>> {
    let app = start().await?;

    let (status, text) = send(
        &app.router,
        Method::POST,
        "/api/health",
        None,
        None,
        String::new(),
    )
    .await
    .map(|reply| (reply.status, reply.text))?;

    assert_eq!(status, StatusCode::METHOD_NOT_ALLOWED, "cuerpo: {text}");
    let body: Value = serde_json::from_str(&text)?;
    assert_eq!(body["error"]["code"], "method_not_allowed");
    assert!(body["error"]["message"].is_string());
    Ok(())
}
