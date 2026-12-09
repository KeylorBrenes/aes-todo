use std::collections::BTreeMap;

use axum::Json;
use axum::extract::State;
use axum::extract::rejection::JsonRejection;
use axum::http::StatusCode;
use serde::{Deserialize, Serialize};

use super::AppState;
use super::error::ApiError;
use super::signed_in::SignedIn;
use crate::domain::label::{Label, LabelColor, LabelName, LabelNameError};
use crate::store::label::{self, CreateLabelError};

#[derive(Deserialize)]
pub(crate) struct CreateLabelBody {
    name: String,
    color: String,
}

#[derive(Serialize)]
pub(crate) struct LabelBody {
    id: i64,
    name: String,
    color: String,
}

#[derive(Serialize)]
pub(crate) struct LabelListBody {
    labels: Vec<LabelBody>,
}

impl From<Label> for LabelBody {
    fn from(label: Label) -> Self {
        Self {
            id: label.id,
            name: label.name,
            color: label.color,
        }
    }
}

/// `GET /api/labels`: las etiquetas, por `id` ascendente.
pub(crate) async fn list_labels(
    _: SignedIn,
    State(state): State<AppState>,
) -> Result<Json<LabelListBody>, ApiError> {
    let labels = label::list(&state.pool).await.map_err(|error| {
        tracing::error!(%error, "no se pudieron consultar las etiquetas");
        ApiError::database_unavailable("La base de datos no responde")
    })?;

    Ok(Json(LabelListBody {
        labels: labels.into_iter().map(LabelBody::from).collect(),
    }))
}

/// `POST /api/labels`: guarda una etiqueta con el nombre normalizado.
pub(crate) async fn create_label(
    _: SignedIn,
    State(state): State<AppState>,
    body: Result<Json<CreateLabelBody>, JsonRejection>,
) -> Result<(StatusCode, Json<LabelBody>), ApiError> {
    let Json(body) = body.map_err(|_| ApiError::invalid_body())?;
    let name = LabelName::parse(&body.name);
    let color = LabelColor::parse(&body.color);

    let mut fields = BTreeMap::new();
    if let Err(error) = &name {
        let code = match error {
            LabelNameError::Required => "required",
            LabelNameError::TooLong => "length",
        };
        fields.insert("name", code);
    }
    if color.is_none() {
        fields.insert("color", "invalid");
    }
    let (Ok(name), Some(color)) = (name, color) else {
        return Err(ApiError::validation_failed(fields));
    };

    let created = label::create(&state.pool, &name, color)
        .await
        .map_err(|error| match error {
            CreateLabelError::Taken => {
                ApiError::validation_failed(BTreeMap::from([("name", "taken")]))
            }
            CreateLabelError::Database(error) => {
                tracing::error!(%error, "no se pudo guardar la etiqueta");
                ApiError::database_unavailable("La base de datos no responde")
            }
        })?;

    Ok((StatusCode::CREATED, Json(LabelBody::from(created))))
}
