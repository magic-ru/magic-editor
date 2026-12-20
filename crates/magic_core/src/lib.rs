//! Ядро редактора игровых данных Magic: формат комнат, чтение и запись `world.db`.

pub mod catalog;
pub mod collaboration;
pub mod entity_drafts;
pub mod error;
pub mod grid;
pub mod model;
pub(crate) mod quest_abilities;
pub(crate) mod quest_branches;
pub(crate) mod quest_goals;
pub mod quest_validation;
pub mod quest_route;
pub mod quest_export;
pub mod quest_studio;
pub(crate) mod quest_writer;
pub mod rle;
pub mod store;
pub mod validate;
pub mod workspace;

pub use catalog::{
    Catalog, CatalogEdge, CatalogLink, CatalogLinks, CatalogMismatch, CatalogRecord, CatalogRows,
    CatalogTable, CatalogWarning,
};
pub use error::{Error, Result};
pub use model::{Room, RoomObject};
pub use store::{SaveMode, SaveReport, Store};
