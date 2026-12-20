use thiserror::Error;

pub type Result<T> = std::result::Result<T, Error>;

#[derive(Debug, Error)]
pub enum Error {
    #[error("база данных: {0}")]
    Sql(#[from] rusqlite::Error),

    #[error("JSON: {0}")]
    Json(#[from] serde_json::Error),

    #[error("поле {field}: {message}")]
    Format { field: &'static str, message: String },

    #[error("не найдено: {0}")]
    NotFound(String),

    #[error("недопустимые данные: {0}")]
    Invalid(String),
}

impl Error {
    pub(crate) fn format(field: &'static str, message: impl Into<String>) -> Self {
        Error::Format { field, message: message.into() }
    }
}
