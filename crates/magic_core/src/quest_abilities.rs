use rusqlite::{Connection, OptionalExtension, params, types::Value as SqlValue};
use serde_json::{Value, json};

type Result<T> = std::result::Result<T, String>;

// These stock hostile abilities are compiled by both battle engines and have
// target resolution suitable for AbilityQuest events.
const SUPPORTED: &[(i64, &str, &str, &str)] = &[
    (1, "Простой удар", "Воин · с 1 уровня", "warrior"),
    (3, "Выстрел от бедра", "Диверсант · с 1 уровня", "diversant"),
    (4, "Укол", "Шаман · с 1 уровня", "shaman"),
    (230, "Огненный шар", "Маг · с 1 уровня", "mage"),
    (279, "Копьё духов", "Шаман · с 1 уровня", "shaman"),
];

fn load(db: &Connection, skill: &str) -> Result<(i64, Value, SqlValue)> {
    let id = skill
        .parse::<i64>()
        .map_err(|_| "Выберите доступное боевое умение".to_string())?;
    if !SUPPORTED
        .iter()
        .any(|(supported, _, _, _)| *supported == id)
    {
        return Err("Это боевое умение не поддерживает цель задания".into());
    }
    let stored: Option<SqlValue> = db
        .query_row(
            "SELECT attributes FROM abilities WHERE ability_id=?1",
            [id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    let stored = stored.ok_or_else(|| "Боевое умение не найдено".to_string())?;
    let bytes = match &stored {
        SqlValue::Text(s) => s.as_bytes().to_vec(),
        SqlValue::Blob(b) => b.clone(),
        _ => return Err("У записи боевого умения неверный формат".into()),
    };
    let attrs: Value = serde_json::from_slice(&bytes)
        .map_err(|_| "Не удалось прочитать параметры боевого умения".to_string())?;
    if attrs
        .get("class")
        .and_then(Value::as_str)
        .is_none_or(|c| !c.starts_with("Ability"))
        || attrs.get("hostility").and_then(Value::as_str) != Some("hostile")
    {
        return Err("Запись не является поддерживаемым боевым умением".into());
    }
    let expected_class = SUPPORTED
        .iter()
        .find(|(candidate, _, _, _)| *candidate == id)
        .unwrap()
        .3;
    let class_ability: Option<String> = db
        .query_row(
            "SELECT char_class FROM class_abilities WHERE ability_id=?1 AND req_level=1",
            [id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    if class_ability.as_deref() != Some(expected_class) {
        return Err("Умение не подтверждено как классовое боевое умение".into());
    }
    if !attrs.get("param").is_none_or(Value::is_null) && !attrs["param"].is_object() {
        return Err("У параметров умения неподдерживаемый формат".into());
    }
    Ok((id, attrs, stored))
}

pub fn options(db: &Connection) -> Result<Vec<Value>> {
    let mut result = Vec::new();
    for (id, name, detail, _) in SUPPORTED {
        let key = id.to_string();
        let (_, attrs, _) = match load(db, &key) {
            Ok(row) => row,
            Err(error) if error == "Боевое умение не найдено" => continue,
            Err(error) => return Err(error),
        };
        let occupied = attrs["param"]["quest_id"]
            .as_str()
            .is_some_and(|s| !s.is_empty())
            || attrs["param"]["quest_id"].as_i64().is_some();
        if !occupied {
            result.push(json!({"id":key,"name":name,"detail":detail}));
        }
    }
    Ok(result)
}

pub fn validate(db: &Connection, skill: &str) -> Result<()> {
    let (_, attrs, _) = load(db, skill)?;
    let current = &attrs["param"]["quest_id"];
    if !current.is_null() && current != "" {
        return Err("Это умение уже связано с другим заданием".into());
    }
    Ok(())
}

pub fn bind(db: &Connection, id: &str, skill: &str) -> Result<()> {
    if id.trim().is_empty() {
        return Err("Не указан идентификатор задания".into());
    }
    let (ability_id, mut attrs, stored) = load(db, skill)?;
    let current = &attrs["param"]["quest_id"];
    if !current.is_null() && current != "" {
        return Err("Это умение уже связано с другим заданием".into());
    }
    if !attrs.get("param").is_some_and(Value::is_object) {
        attrs["param"] = json!({});
    }
    attrs["param"]["quest_id"] = Value::String(id.to_owned());
    let serialized = attrs.to_string();
    let payload = match stored {
        SqlValue::Blob(_) => SqlValue::Blob(serialized.into_bytes()),
        _ => SqlValue::Text(serialized),
    };
    let changed = db
        .execute(
            "UPDATE abilities SET attributes=?1 WHERE ability_id=?2
             AND (json_extract(CAST(attributes AS TEXT),'$.param.quest_id') IS NULL
                  OR json_extract(CAST(attributes AS TEXT),'$.param.quest_id')='')",
            params![payload, ability_id],
        )
        .map_err(|e| e.to_string())?;
    if changed != 1 {
        return Err("Умение уже изменилось или связано с другим заданием".into());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn db() -> Connection {
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch("CREATE TABLE abilities(ability_id INTEGER PRIMARY KEY, attributes BLOB);
            INSERT INTO abilities VALUES
            (1, '{\"class\":\"Ability\",\"name\":\"Простой удар\",\"hostility\":\"hostile\",\"param\":{\"damage\":3}}'),
            (3, '{\"class\":\"Ability\",\"name\":\"Выстрел от бедра\",\"hostility\":\"hostile\",\"param\":{\"quest_id\":\"occupied\",\"damage\":7}}'),
            (4, '{\"class\":\"Ability\",\"name\":\"Укол\",\"hostility\":\"hostile\",\"param\":{\"damage\":4}}'),
            (230, '{\"class\":\"Ability::PowerDmg\",\"name\":\"Огненный шар\",\"hostility\":\"hostile\",\"param\":{\"damage\":10}}'),
            (279, '{\"class\":\"Ability::MixedDmg\",\"name\":\"Копье духов\",\"hostility\":\"hostile\",\"param\":{\"damage\":12}}');
            CREATE TABLE class_abilities(ability_id INTEGER, char_class TEXT, req_level INTEGER);
            INSERT INTO class_abilities VALUES(1,'warrior',1),(3,'diversant',1),(4,'shaman',1),(230,'mage',1),(279,'shaman',1);").unwrap();
        db
    }

    #[test]
    fn options_omit_bound_skills_and_return_string_ids() {
        let db = db();
        let options = options(&db).unwrap();
        assert_eq!(options.len(), 4);
        assert!(
            options
                .iter()
                .all(|o| o["id"].is_string() && o["detail"].is_string())
        );
        assert!(!options.iter().any(|o| o["id"] == "3"));
        assert!(
            options
                .iter()
                .any(|o| o["id"] == "1" && o["detail"] == "Воин · с 1 уровня")
        );
    }

    #[test]
    fn binding_preserves_existing_params_and_stores_string_quest_id() {
        let db = db();
        bind(&db, "own_quest", "230").unwrap();
        let attrs: String = db
            .query_row(
                "SELECT CAST(attributes AS TEXT) FROM abilities WHERE ability_id=230",
                [],
                |r| r.get(0),
            )
            .unwrap();
        let attrs: Value = serde_json::from_str(&attrs).unwrap();
        assert_eq!(attrs["param"]["quest_id"], "own_quest");
        assert_eq!(attrs["param"]["damage"], 10);
        assert_eq!(attrs["name"], "Огненный шар");
    }

    #[test]
    fn binding_refuses_to_overwrite_and_keeps_original_bytes() {
        let db = db();
        let before: String = db
            .query_row(
                "SELECT CAST(attributes AS TEXT) FROM abilities WHERE ability_id=3",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert!(validate(&db, "3").is_err());
        assert!(bind(&db, "new_quest", "3").is_err());
        let after: String = db
            .query_row(
                "SELECT CAST(attributes AS TEXT) FROM abilities WHERE ability_id=3",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(before, after);
    }

    #[test]
    fn binding_does_not_replace_non_object_params_and_accepts_string_skill_ids() {
        let db = db();
        db.execute(
            "UPDATE abilities SET attributes=?1 WHERE ability_id=4",
            ["{\"class\":\"Ability\",\"hostility\":\"hostile\",\"param\":\"legacy\"}"],
        )
        .unwrap();
        let before: String = db
            .query_row(
                "SELECT CAST(attributes AS TEXT) FROM abilities WHERE ability_id=4",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert!(validate(&db, "4").is_err());
        assert!(bind(&db, "q", "4").is_err());
        let after: String = db
            .query_row(
                "SELECT CAST(attributes AS TEXT) FROM abilities WHERE ability_id=4",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(before, after);
        assert!(validate(&db, "230").is_ok());
    }
}
