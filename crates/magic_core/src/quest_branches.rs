//! Validation and compilation of nested quest dialogue choices.
use rusqlite::Connection;
use serde_json::Value;

use crate::quest_writer::{Action, answer, dialog};

fn choices(value: &Value) -> Result<&[Value], String> {
    value
        .as_array()
        .map(Vec::as_slice)
        .ok_or_else(|| "Ответы должны быть списком".to_owned())
}

fn action(value: &Value) -> Result<&str, String> {
    match value.get("action").and_then(Value::as_str) {
        Some(v @ ("accept" | "exit" | "more")) => Ok(v),
        _ => Err("У ответа должно быть действие accept, exit или more".into()),
    }
}

fn validate_nodes(
    nodes: &[Value],
    depth: usize,
    total: &mut usize,
    legacy_targets: &[Value],
) -> Result<bool, String> {
    if nodes.is_empty() {
        return Err("В каждом диалоге должен быть хотя бы один ответ".into());
    }
    if nodes.len() > 8 {
        return Err("В одном диалоге может быть не больше 8 ответов".into());
    }
    if depth > 7 {
        return Err("Ветвь диалога превышает глубину 7".into());
    }
    *total += nodes.len();
    if *total > 120 {
        return Err("В диалоге может быть не больше 120 ответов".into());
    }
    let mut can_accept = false;
    let mut labels = std::collections::HashSet::new();
    for node in nodes {
        let label = node
            .get("text")
            .and_then(Value::as_str)
            .ok_or("У ответа должен быть текст")?;
        if label.trim().is_empty() {
            return Err("Текст ответа не может быть пустым".into());
        }
        if label.chars().count() > 300 {
            return Err("Текст ответа не может быть длиннее 300 символов".into());
        }
        if !labels.insert(label.trim().to_lowercase()) {
            return Err("Тексты ответов в одном диалоге должны различаться".into());
        }
        match action(node)? {
            "accept" => can_accept = true,
            "exit" => {}
            "more" => {
                if depth == 7 {
                    return Err("Ветвь диалога превышает глубину 7".into());
                }
                let reply = node
                    .get("reply")
                    .and_then(Value::as_str)
                    .ok_or("Для ответа «ещё» нужна реплика")?;
                if reply.trim().is_empty() {
                    return Err("Реплика ответа «ещё» не может быть пустой".into());
                }
                if reply.chars().count() > 4096 {
                    return Err("Реплика ответа «ещё» не может быть длиннее 4096 символов".into());
                }
                if let Some(value) = node.get("children") {
                    let nested = value
                        .as_array()
                        .ok_or("Вложенные ответы должны быть списком")?;
                    if nested.is_empty() {
                        return Err("Список вложенных ответов не может быть пустым".into());
                    }
                    if validate_nodes(nested, depth + 1, total, legacy_targets)? {
                        can_accept = true;
                    }
                } else if !legacy_targets
                    .iter()
                    .any(|choice| matches!(action(choice), Ok("accept" | "exit")))
                {
                    return Err("Ответ «ещё» должен вести к принятию или выходу".into());
                } else if legacy_targets
                    .iter()
                    .any(|choice| matches!(action(choice), Ok("accept")))
                {
                    can_accept = true;
                }
            }
            _ => unreachable!(),
        }
    }
    Ok(can_accept)
}

/// Checks the shape and reachability of the answer tree before any writes.
pub fn validate(project: &Value) -> Result<(), String> {
    let nodes = choices(
        project
            .get("answers")
            .ok_or_else(|| "Нет ответов для диалога".to_owned())?,
    )?;
    let mut total = 0;
    let legacy_targets = nodes
        .iter()
        .filter(|v| matches!(action(v), Ok("accept" | "exit")))
        .cloned()
        .collect::<Vec<_>>();
    if !validate_nodes(nodes, 1, &mut total, &legacy_targets)? {
        return Err("Из начала диалога нельзя принять задание".into());
    }
    Ok(())
}

fn string<'a>(value: &'a Value, key: &str) -> Result<&'a str, String> {
    value
        .get(key)
        .and_then(Value::as_str)
        .ok_or_else(|| format!("{key}: ожидалась строка"))
}

fn positive_id(value: &Value, key: &str) -> Result<i64, String> {
    value
        .get(key)
        .and_then(|v| v.as_i64().or_else(|| v.as_str()?.parse().ok()))
        .filter(|n| *n > 0)
        .ok_or_else(|| format!("{key}: ожидался положительный ID"))
}

/// Writes the quest start dialogue and all of its descendants in the reserved slot.
pub fn write(
    db: &Connection,
    id: &str,
    project: &Value,
    base: i64,
    requirements: &Value,
) -> Result<(), String> {
    validate(project)?;
    if base < 1 || base > i64::MAX - 799 {
        return Err("Некорректная база ID диалога".into());
    }
    let giver = positive_id(project, "giver")?;
    let start_text = string(project, "startText")?;
    let nodes = choices(&project["answers"])?;
    let legacy = nodes
        .iter()
        .filter(|v| matches!(action(v), Ok("accept" | "exit")))
        .cloned()
        .collect::<Vec<_>>();
    let (answer_count, dialog_count) = expanded_size(nodes, &legacy)?;
    if answer_count > 790 || dialog_count > 798 {
        return Err("Ветви диалога превышают зарезервированный диапазон ID".into());
    }
    dialog(db, base, giver, "quest_start", start_text)?;
    let mut next_dialog = base + 2;
    let mut next_answer = base + 10;
    write_nodes(
        db,
        id,
        nodes,
        &legacy,
        base,
        base,
        giver,
        requirements,
        &mut next_dialog,
        &mut next_answer,
    )
}

fn expanded_size(nodes: &[Value], legacy_targets: &[Value]) -> Result<(usize, usize), String> {
    let mut answers = nodes.len();
    let mut dialogs = 0;
    for node in nodes
        .iter()
        .filter(|node| matches!(action(node), Ok("more")))
    {
        let nested = node.get("children").and_then(Value::as_array);
        let child_nodes = if let Some(children) = nested {
            children.as_slice()
        } else {
            legacy_targets
        };
        let (child_answers, child_dialogs) = expanded_size(child_nodes, legacy_targets)?;
        answers += child_answers;
        dialogs += 1 + child_dialogs;
    }
    Ok((answers, dialogs))
}

fn write_nodes(
    db: &Connection,
    quest_id: &str,
    nodes: &[Value],
    legacy_targets: &[Value],
    base: i64,
    dialog_id: i64,
    npc: i64,
    requirements: &Value,
    next_dialog: &mut i64,
    next_answer: &mut i64,
) -> Result<(), String> {
    for node in nodes {
        if *next_answer > base + 799 {
            return Err("Ветви диалога превышают зарезервированный диапазон ID".into());
        }
        let answer_id = *next_answer;
        *next_answer += 1;
        let label = string(node, "text")?;
        match action(node)? {
            "accept" => answer(
                db,
                answer_id,
                dialog_id,
                label,
                Action::Accept(quest_id),
                requirements,
            )?,
            "exit" => answer(db, answer_id, dialog_id, label, Action::Exit, &Value::Null)?,
            "more" => {
                let explicit = node.get("children").and_then(Value::as_array);
                let child_nodes = if let Some(children) = explicit {
                    children.as_slice()
                } else {
                    legacy_targets
                };
                let child_id = *next_dialog;
                *next_dialog += 1;
                if child_id > base + 799 {
                    return Err("Ветви диалога превышают зарезервированный диапазон ID".into());
                }
                dialog(db, child_id, npc, "quest_more", string(node, "reply")?)?;
                answer(
                    db,
                    answer_id,
                    dialog_id,
                    label,
                    Action::Next(child_id),
                    &Value::Null,
                )?;
                write_nodes(
                    db,
                    quest_id,
                    child_nodes,
                    legacy_targets,
                    base,
                    child_id,
                    npc,
                    requirements,
                    next_dialog,
                    next_answer,
                )?;
            }
            _ => unreachable!(),
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::{
        fs,
        time::{SystemTime, UNIX_EPOCH},
    };

    #[test]
    fn accepts_nested_and_legacy_routes() {
        let nested = json!({"answers":[{"text":"More","action":"more","reply":"Details","children":[{"text":"Take","action":"accept","reply":""},{"text":"Leave","action":"exit","reply":""}]}]});
        assert!(validate(&nested).is_ok());

        let legacy = json!({"answers":[{"text":"More","action":"more","reply":"Details"},{"text":"Take","action":"accept","reply":""},{"text":"Leave","action":"exit","reply":""}]});
        assert!(validate(&legacy).is_ok());
    }

    #[test]
    fn rejects_unreachable_acceptance_and_too_many_choices() {
        let no_accept = json!({"answers":[{"text":"More","action":"more","reply":"Details","children":[{"text":"Leave","action":"exit","reply":""}]}]});
        assert!(validate(&no_accept).unwrap_err().contains("принять"));

        let too_many = json!({"answers":(0..9).map(|_| json!({"text":"Leave","action":"exit","reply":""})).collect::<Vec<_>>()});
        assert!(validate(&too_many).is_err());
    }

    #[test]
    fn validates_server_limits_and_legacy_rules() {
        let duplicate = json!({"answers":[{"text":"Same","action":"accept","reply":""},{"text":"Same","action":"exit","reply":""}]});
        assert!(validate(&duplicate).unwrap_err().contains("различаться"));
        let empty_child = json!({"answers":[{"text":"More","action":"more","reply":"Details","children":[]},{"text":"Take","action":"accept","reply":""}]});
        assert!(validate(&empty_child).is_err());
        let blank_reply = json!({"answers":[{"text":"More","action":"more","reply":"  "},{"text":"Take","action":"accept","reply":""}]});
        assert!(validate(&blank_reply).is_err());
        let long_reply = json!({"answers":[{"text":"More","action":"more","reply":"x".repeat(4097),"children":[{"text":"Take","action":"accept","reply":""}]}]});
        assert!(validate(&long_reply).is_err());

        let mut too_deep = json!({"text":"Take","action":"accept","reply":""});
        for i in (0..7).rev() {
            too_deep = json!({"text":format!("More {i}"),"action":"more","reply":"Details","children":[too_deep]});
        }
        assert!(
            validate(&json!({"answers":[too_deep]}))
                .unwrap_err()
                .contains("глубину")
        );
    }

    #[test]
    fn writes_nested_and_legacy_answers_to_the_database() {
        let Ok(source) = std::env::var("MAGIC_WORLD_DB") else {
            return;
        };
        let path = std::env::temp_dir().join(format!(
            "magic-quest-branches-{}-{}.db",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::copy(source, &path).unwrap();
        let db = Connection::open(&path).unwrap();
        let project = json!({"giver":"54","startText":"Start","answers":[
            {"text":"Tell me more","action":"more","reply":"First details","children":[
                {"text":"Another detail","action":"more","reply":"Second details","children":[
                    {"text":"Accept quest","action":"accept","reply":""},{"text":"No thanks","action":"exit","reply":""}]}
            ]},
            {"text":"Accept directly","action":"accept","reply":""},
            {"text":"Leave","action":"exit","reply":""}
        ]});
        write(&db, "branches_test", &project, 900_000_000, &json!(["req"])).unwrap();
        assert_eq!(
            db.query_row(
                "SELECT count(*) FROM dialogs WHERE dialog_id IN (900000000,900000002,900000003)",
                [],
                |r| r.get::<_, i64>(0)
            )
            .unwrap(),
            3
        );
        assert_eq!(db.query_row("SELECT count(*) FROM dialog_answers WHERE class='NextDialog' AND answer_id BETWEEN 900000010 AND 900000799", [], |r| r.get::<_, i64>(0)).unwrap(), 2);
        assert_eq!(db.query_row("SELECT count(*) FROM dialog_answers WHERE class='TakeQuest' AND quest_id='branches_test'", [], |r| r.get::<_, i64>(0)).unwrap(), 2);

        let legacy = json!({"giver":"54","startText":"Start","answers":[
            {"text":"Tell me more","action":"more","reply":"Details"},
            {"text":"Accept quest","action":"accept","reply":""},
            {"text":"Leave","action":"exit","reply":""}
        ]});
        write(
            &db,
            "branches_legacy_test",
            &legacy,
            900_001_000,
            &json!(["req"]),
        )
        .unwrap();
        assert_eq!(db.query_row("SELECT count(*) FROM dialog_answers WHERE class='NextDialog' AND answer_id BETWEEN 900001010 AND 900001799", [], |r| r.get::<_, i64>(0)).unwrap(), 1);
        assert_eq!(db.query_row("SELECT count(*) FROM dialog_answers WHERE class='TakeQuest' AND quest_id='branches_legacy_test'", [], |r| r.get::<_, i64>(0)).unwrap(), 2);
        drop(db);
        let _ = fs::remove_file(path);
    }
}
