use std::error::Error;

use axum::Router;
use axum::http::{Method, StatusCode, header};
use serde_json::json;

mod common;
use common::{LOCKOUT_SECONDS, Reply, get_session, send, session_rows, start, start_with_account};

const RENEWAL_ATTRIBUTES: &str = "; HttpOnly; SameSite=Strict; Path=/; Max-Age=34560000";

async fn sign_out(router: &Router, cookie: &str) -> Result<Reply, Box<dyn Error>> {
    send(
        router,
        Method::DELETE,
        "/api/session",
        None,
        Some(cookie),
        String::new(),
    )
    .await
}

#[tokio::test]
async fn a_valid_session_renews_the_cookie_with_the_same_value() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;

    let reply = get_session(&app.router, Some(&cookie)).await?;

    assert_eq!(reply.status, StatusCode::OK, "{}", reply.text);
    assert_eq!(
        reply.json()?,
        json!({ "accountExists": true, "username": "ana" })
    );
    assert_eq!(reply.headers.get_all(header::SET_COOKIE).iter().count(), 1);
    assert_eq!(
        reply.header(header::SET_COOKIE),
        Some(format!("{cookie}{RENEWAL_ATTRIBUTES}").as_str())
    );
    Ok(())
}

#[tokio::test]
async fn without_a_cookie_or_with_an_unknown_one_nothing_is_set() -> Result<(), Box<dyn Error>> {
    let (app, _) = start_with_account(LOCKOUT_SECONDS).await?;

    let without = get_session(&app.router, None).await?;
    let unknown = get_session(&app.router, Some("aes_session=desconocida")).await?;

    for reply in [without, unknown] {
        assert_eq!(reply.status, StatusCode::OK, "{}", reply.text);
        assert_eq!(
            reply.json()?,
            json!({ "accountExists": true, "username": null })
        );
        assert_eq!(reply.header(header::SET_COOKIE), None);
    }
    Ok(())
}

#[tokio::test]
async fn a_closed_session_is_not_renewed() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    let closed = sign_out(&app.router, &cookie).await?;
    assert_eq!(closed.status, StatusCode::NO_CONTENT, "{}", closed.text);

    let reply = get_session(&app.router, Some(&cookie)).await?;

    assert_eq!(reply.status, StatusCode::OK, "{}", reply.text);
    assert_eq!(
        reply.json()?,
        json!({ "accountExists": true, "username": null })
    );
    assert_eq!(reply.header(header::SET_COOKIE), None);
    Ok(())
}

#[tokio::test]
async fn a_cookie_without_an_account_is_not_renewed() -> Result<(), Box<dyn Error>> {
    let app = start().await?;

    let reply = get_session(&app.router, Some("aes_session=alguna")).await?;

    assert_eq!(reply.status, StatusCode::OK, "{}", reply.text);
    assert_eq!(
        reply.json()?,
        json!({ "accountExists": false, "username": null })
    );
    assert_eq!(reply.header(header::SET_COOKIE), None);
    Ok(())
}

#[tokio::test]
async fn with_the_database_down_it_is_503_without_set_cookie() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    app.pool.close().await;

    let reply = get_session(&app.router, Some(&cookie)).await?;

    assert_eq!(
        reply.status,
        StatusCode::SERVICE_UNAVAILABLE,
        "{}",
        reply.text
    );
    assert_eq!(reply.header(header::SET_COOKIE), None);
    Ok(())
}

#[tokio::test]
async fn renewing_neither_creates_nor_deletes_session_rows() -> Result<(), Box<dyn Error>> {
    let (app, cookie) = start_with_account(LOCKOUT_SECONDS).await?;
    let before = session_rows(&app.pool).await?;

    let reply = get_session(&app.router, Some(&cookie)).await?;

    assert_eq!(reply.status, StatusCode::OK, "{}", reply.text);
    assert_eq!(session_rows(&app.pool).await?, before);
    Ok(())
}
