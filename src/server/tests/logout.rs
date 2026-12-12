use std::error::Error;

use axum::Router;
use axum::http::{Method, StatusCode, header};
use serde_json::{Value, json};

mod common;
use common::{
    LOCKOUT_SECONDS, PASSWORD, Reply, get_session, send, session_rows, sign_in, start_with_account,
};

const CLEARING_COOKIE: &str = "aes_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0";

async fn sign_out(router: &Router, cookie: Option<&str>) -> Result<Reply, Box<dyn Error>> {
    send(
        router,
        Method::DELETE,
        "/api/session",
        None,
        cookie,
        String::new(),
    )
    .await
}

async fn session_view(router: &Router, cookie: &str) -> Result<Value, Box<dyn Error>> {
    let reply = get_session(router, Some(cookie)).await?;

    reply.json()
}

fn assert_cleared(reply: &Reply) {
    assert_eq!(reply.status, StatusCode::NO_CONTENT, "{}", reply.text);
    assert_eq!(reply.text, "");
    assert_eq!(reply.header(header::SET_COOKIE), Some(CLEARING_COOKIE));
}

#[tokio::test]
async fn signing_out_returns_204_without_body_and_clears_the_cookie() -> Result<(), Box<dyn Error>>
{
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;

    let reply = sign_out(&app.router, Some(&cookie)).await?;

    assert_cleared(&reply);
    Ok(())
}

#[tokio::test]
async fn the_old_cookie_no_longer_identifies_anyone_and_the_row_is_gone()
-> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    assert_eq!(session_rows(&app.pool).await?, 1);

    sign_out(&app.router, Some(&cookie)).await?;

    let view = session_view(&app.router, &cookie).await?;
    assert_eq!(view, json!({ "accountExists": true, "username": null }));
    assert_eq!(session_rows(&app.pool).await?, 0);
    Ok(())
}

#[tokio::test]
async fn signing_out_leaves_the_other_sessions_valid() -> Result<(), Box<dyn Error>> {
    let (app, created_cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    let other_cookie = sign_in(&app.router, "ana", PASSWORD).await?.cookie_pair()?;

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
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;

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
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;

    let reply = send(
        &app.router,
        Method::DELETE,
        "/api/session",
        Some("application/json"),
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
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    app.pool.close().await;

    let reply = sign_out(&app.router, Some(&cookie)).await?;

    assert_eq!(reply.status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(reply.json()?["error"]["code"], "database_unavailable");
    assert!(reply.header(header::SET_COOKIE).is_none());
    Ok(())
}

#[tokio::test]
async fn after_signing_out_the_owner_can_sign_in_again() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    sign_out(&app.router, Some(&cookie)).await?;

    let reply = sign_in(&app.router, "ana", PASSWORD).await?;

    assert_eq!(reply.status, StatusCode::OK, "{}", reply.text);
    let new_cookie = reply.cookie_pair()?;
    assert_eq!(
        session_view(&app.router, &new_cookie).await?["username"],
        "ana"
    );
    Ok(())
}
