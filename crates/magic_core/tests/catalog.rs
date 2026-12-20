use magic_core::Catalog;
use rusqlite::{Connection, params};
use serde_json::json;
use std::{
    collections::BTreeMap,
    path::PathBuf,
    sync::atomic::{AtomicU64, Ordering},
    time::{SystemTime, UNIX_EPOCH},
};

struct Fixture(PathBuf);
static NEXT_FIXTURE: AtomicU64 = AtomicU64::new(0);
impl Fixture {
    fn new() -> Self {
        let path = std::env::temp_dir().join(format!(
            "magic-catalog-{}-{}-{}.db",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos(),
            NEXT_FIXTURE.fetch_add(1, Ordering::Relaxed)
        ));
        let db = Connection::open(&path).unwrap();
        db.execute_batch("CREATE TABLE items(item_id INTEGER PRIMARY KEY,name TEXT,quality TEXT,attributes TEXT); CREATE TABLE ranks(rank_id TEXT PRIMARY KEY,class TEXT,attributes TEXT);").unwrap();
        for (id,name,attrs) in [
            (1,"ШЛЕМ 100%",json!({"name":"ШЛЕМ 100%","quality":"3.55","item_group":"helmet","unknown":{"keep":"001"}}).to_string()),
            (2,"Материал",json!({"name":"Материал","quality":null,"item_group":"materials"}).to_string()),
            (3,"сломанный JSON","{ broken".into()),
        ] { db.execute("INSERT INTO items VALUES(?1,?2,'0',?3)",params![id,name,attrs]).unwrap(); }
        for (id, class) in [
            ("achievement", "Rank::Achivement"),
            ("reputation", "Rank::Reputation"),
            ("pvp", "Rank::PvP"),
        ] {
            db.execute(
                "INSERT INTO ranks VALUES(?1,?2,?3)",
                params![
                    id,
                    "fallback",
                    json!({"class":class,"tier":"pve"}).to_string()
                ],
            )
            .unwrap();
        }
        Self(path)
    }
    fn catalog(&self) -> Catalog {
        Catalog::open_read_only(&self.0).unwrap()
    }
}
impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

#[test]
fn unicode_search_and_literal_metacharacters() {
    let fixture = Fixture::new();
    let catalog = fixture.catalog();
    assert_eq!(catalog.rows("items", Some("шлем"), 0, 50).unwrap().total, 1);
    assert_eq!(catalog.rows("items", Some("100%"), 0, 50).unwrap().total, 1);
    assert_eq!(catalog.rows("items", Some("%"), 0, 50).unwrap().total, 1);
    assert_eq!(
        catalog
            .rows("items", Some("' OR 1=1 --"), 0, 50)
            .unwrap()
            .total,
        0
    );
}
#[test]
fn filters_follow_json_with_column_fallback_and_keep_null_distinct() {
    let fixture = Fixture::new();
    let catalog = fixture.catalog();
    let filters = BTreeMap::from([("quality".into(), "3.55".into())]);
    let rows = catalog
        .rows_filtered("items", None, 0, 50, &filters)
        .unwrap();
    assert_eq!(rows.total, 1);
    assert_eq!(rows.rows[0].effective["quality"], "3.55");
    assert_eq!(
        rows.rows[0].attributes.as_ref().unwrap()["unknown"],
        json!({"keep":"001"})
    );
    assert_eq!(
        catalog
            .rows_filtered(
                "items",
                None,
                0,
                50,
                &BTreeMap::from([("quality".into(), "".into())])
            )
            .unwrap()
            .total,
        1
    );
    assert_eq!(
        catalog
            .rows_filtered(
                "items",
                None,
                0,
                50,
                &BTreeMap::from([("quality".into(), "0".into())])
            )
            .unwrap()
            .total,
        1
    );
}
#[test]
fn achievement_classification_and_facets_do_not_mix_reputations() {
    let fixture = Fixture::new();
    let catalog = fixture.catalog();
    let filter = BTreeMap::from([("class".into(), "Rank::Achivement".into())]);
    assert_eq!(
        catalog
            .rows_filtered("ranks", None, 0, 50, &filter)
            .unwrap()
            .total,
        1
    );
    let facets = catalog.facets("ranks", &["tier".into()], &filter).unwrap();
    assert_eq!(facets[0].values[0].value, "pve");
    assert_eq!(facets[0].values[0].count, 1);
    assert!(
        catalog
            .facets("ranks", &["class;DROP TABLE ranks".into()], &filter)
            .is_err()
    );
    assert!(
        catalog
            .rows_filtered(
                "items",
                None,
                0,
                50,
                &BTreeMap::from([("unsupported".into(), "x".into())])
            )
            .is_err()
    );
}
#[test]
fn malformed_json_is_preserved_and_identifiers_cannot_inject_sql() {
    let fixture = Fixture::new();
    let catalog = fixture.catalog();
    let record = catalog.record("items", "3").unwrap();
    assert!(record.json_error.is_some());
    assert!(record.attributes.is_none());
    assert_eq!(record.columns["attributes"], "{ broken");
    assert!(
        catalog
            .rows("items; DROP TABLE items", None, 0, 50)
            .is_err()
    );
    assert_eq!(catalog.rows("items", None, 0, 1000).unwrap().rows.len(), 3);
    assert_eq!(
        catalog.record("items", "1").unwrap().effective["name"],
        "ШЛЕМ 100%"
    );
}

#[test]
fn task_links_follow_known_class_instead_of_guessing_object_id_table() {
    let fixture = Fixture::new();
    let db = Connection::open(&fixture.0).unwrap();
    db.execute_batch("CREATE TABLE monsters(monster_id INTEGER PRIMARY KEY,attributes TEXT); CREATE TABLE rooms(room_id INTEGER PRIMARY KEY,attributes TEXT); CREATE TABLE room_objects(object_id INTEGER PRIMARY KEY,attributes TEXT); CREATE TABLE quests(quest_id TEXT PRIMARY KEY,attributes TEXT); CREATE TABLE dialog_answers(answer_id INTEGER PRIMARY KEY,attributes TEXT);").unwrap();
    db.execute("INSERT INTO monsters VALUES(10,'{}')", [])
        .unwrap();
    db.execute("INSERT INTO rooms VALUES(10,'{}')", []).unwrap();
    db.execute("INSERT INTO room_objects VALUES(10,'{}')", [])
        .unwrap();
    db.execute("INSERT INTO quests VALUES('q',?1)",[json!({"tasks":[{"class":"KillMob","object_id":[10,0]},{"class":"FindLocation","object_id":10},{"class":"Dialog","object_id":10},{"class":"Unknown","object_id":10}]}).to_string()]).unwrap();
    db.execute(
        "INSERT INTO dialog_answers VALUES(1,?1)",
        [json!({"text":"Русская реплика"}).to_string()],
    )
    .unwrap();
    drop(db);
    let catalog = fixture.catalog();
    let graph = catalog.links("quests", "q").unwrap();
    assert!(
        graph
            .edges
            .iter()
            .any(|edge| edge.path == "tasks[0].object_id[0]" && edge.to.table == "monsters")
    );
    assert!(
        graph
            .edges
            .iter()
            .any(|edge| edge.path == "tasks[1].object_id" && edge.to.table == "rooms")
    );
    assert!(
        graph
            .edges
            .iter()
            .any(|edge| edge.path == "tasks[2].object_id" && edge.to.table == "room_objects")
    );
    assert!(
        !graph
            .edges
            .iter()
            .any(|edge| edge.path == "tasks[3].object_id")
    );
    assert_eq!(
        catalog.record("dialog_answers", "1").unwrap().name,
        "Русская реплика"
    );
}
