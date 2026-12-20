//! Compile a checked quest blueprint into an isolated Classic world catalog.
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

fn text<'a>(v: &'a Value, key: &str) -> Result<&'a str, String> {
    v.get(key)
        .and_then(Value::as_str)
        .ok_or_else(|| format!("{key}: ожидалась строка"))
}
fn positive_id(v: &Value, key: &str) -> Result<i64, String> {
    let s = v.get(key).ok_or_else(|| format!("{key}: отсутствует"))?;
    let n = s
        .as_i64()
        .or_else(|| s.as_str().and_then(|x| x.parse().ok()))
        .filter(|n| *n > 0)
        .ok_or_else(|| format!("{key}: ожидался положительный ID"))?;
    Ok(n)
}
fn root(db: &Connection, npc: i64) -> Result<i64, String> {
    db.query_row(
        "SELECT d.dialog_id FROM room_objects o JOIN dialogs d
        ON d.dialog_id=json_extract(CAST(o.attributes AS TEXT),'$.dialog')
        WHERE o.object_id=?1 AND o.class='Room::NPC' AND coalesce(o.hidden,0)=0",
        [npc],
        |r| r.get(0),
    )
    .optional()
    .map_err(|e| e.to_string())?
    .ok_or("У NPC нет доступного диалога".into())
}

fn dialog(db: &Connection, id: i64, npc: i64, name: &str, message: &str) -> Result<(), String> {
    let a = json!({"schema":"Dialog","dialog_id":id.to_string(),"npc_name":npc.to_string(),"name":name,"message":message});
    db.execute("INSERT INTO dialogs(dialog_id,class,name,dialog_group,npc_name,schema,attributes,test) VALUES(?1,NULL,?2,NULL,?3,'Dialog',?4,'')",
        params![id,name,npc.to_string(),a.to_string()]).map_err(|e| e.to_string())?;
    Ok(())
}
enum Action<'a> {
    Next(i64),
    Accept(&'a str),
    TurnIn(&'a str),
    Exit,
}
fn answer(
    db: &Connection,
    id: i64,
    dialog: i64,
    label: &str,
    action: Action<'_>,
    requirements: &Value,
) -> Result<(), String> {
    let (class, quest, options) = match action {
        Action::Next(next) => (Some("NextDialog"), None, json!({"next_dialog_id":next})),
        Action::Accept(q) => (Some("TakeQuest"), Some(q), Value::Null),
        Action::TurnIn(q) => (Some("TurninQuest"), Some(q), Value::Null),
        Action::Exit => (None, None, Value::Null),
    };
    let attributes = json!({
        "schema":"DialogAnswer", "answer_id":id.to_string(), "dialog_id":dialog.to_string(),
        "text":label, "class":class, "quest_id":quest, "reqs":requirements, "params":options
    });
    db.execute(
        "INSERT INTO dialog_answers(answer_id,dialog_id,text,class,quest_id,schema,attributes,test)
         VALUES(?1,?2,?3,?4,?5,'DialogAnswer',?6,'')",
        params![id, dialog, label, class, quest, attributes.to_string()],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

/// Adds a quest and its dialogue routes to a copied world database.
pub fn write(db: &Connection, id: &str, project: &Value, base: i64) -> Result<(), String> {
    if !(1..=999_999_999).contains(&base) {
        return Err("некорректная база ID".into());
    }
    let title = text(project, "title")?;
    let description = text(project, "description")?;
    let giver = positive_id(project, "giver")?;
    let finisher = positive_id(project, "finisher")?;
    let offer = text(project, "offer")?;
    let start = text(project, "startText")?;
    let turn = text(project, "turnIn")?;
    let finish = text(project, "finishText")?;
    let claim = text(project, "claim")?;
    let objectives = project["objectives"]
        .as_array()
        .ok_or("objectives: ожидался массив")?;
    let choices = project["answers"]
        .as_array()
        .ok_or("answers: ожидался массив")?;
    let reward = &project["reward"];
    let money = reward["money"]
        .as_i64()
        .filter(|n| *n >= 0)
        .ok_or("reward.money: неверное число")?;
    let exp = reward["exp"]
        .as_i64()
        .filter(|n| *n >= 0)
        .ok_or("reward.exp: неверное число")?;
    let min = project["minLevel"]
        .as_i64()
        .filter(|n| *n >= 0)
        .ok_or("minLevel: неверное число")?;
    let interval = project["interval"]
        .as_f64()
        .filter(|n| n.is_finite() && *n >= 0.0)
        .ok_or("Проверьте интервал")?;
    let root_id = root(db, giver)?;
    let finish_root = root(db, finisher)?;
    // The slot belongs to this project across saves. Never reuse an existing
    // dialogue or silently renumber it when the base world changes.
    let taken: bool = db
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM dialogs WHERE dialog_id BETWEEN ?1 AND ?2)
        OR EXISTS(SELECT 1 FROM dialog_answers WHERE answer_id BETWEEN ?1 AND ?2)",
            [base, base + 999],
            |r| r.get(0),
        )
        .map_err(|e| e.to_string())?;
    if taken {
        return Err("Диапазон номеров диалогов уже занят".into());
    }
    let start_id = base;
    let finish_id = base + 1;
    let mut aid = base;
    let mut alloc_a = || {
        let id = aid;
        aid += 1;
        id
    };
    let mut req_list = vec![json!(["quest_not_taken", id])];
    if min > 1 {
        req_list.push(json!(["level_gt", min - 1]));
    }
    if let Some(q) = project["previous"].as_str().filter(|s| !s.is_empty()) {
        req_list.push(json!(["quest_complete", q]));
    }
    let reqs = Value::Array(req_list);
    let mut tasks = Vec::new();
    for o in objectives {
        let kind = text(o, "kind")?;
        let label = text(o, "label")?;
        let count = o["count"]
            .as_i64()
            .filter(|n| *n > 0)
            .ok_or("objective.count должен быть положительным")?;
        let target = o["target"].as_str().unwrap_or("");
        let mut t =
            json!({"class":kind,"name":label,"limit":count,"count":0,"done":0,"generated":0});
        if kind != "Map" {
            let target_id = target
                .parse::<i64>()
                .ok()
                .filter(|n| *n > 0)
                .ok_or("objective.target должен быть положительным ID")?;
            match kind {
                "FindLocation" => {
                    t["object_id"] = json!(target_id);
                    t["compass_room"] = json!(target_id);
                }
                "KillMob" => t["object_id"] = json!([target_id]),
                "WearItem" | "BuyItem" | "SellItem" | "ItemAdd" => t["item_id"] = json!(target_id),
                _ => return Err(format!("неподдерживаемая цель {kind}")),
            }
        }
        tasks.push(t);
    }
    let mut items = Vec::new();
    for item in reward["items"].as_array().ok_or("Нет списка наград")? {
        let iid = text(item, "id")?;
        let count = item["count"]
            .as_i64()
            .filter(|n| *n > 0)
            .ok_or("reward item count invalid")?;
        items.push(if count == 1 {
            iid.to_owned()
        } else {
            format!("{iid}x{count}")
        });
    }
    let quest = json!({
        "schema":"Quest", "quest_id":id,"name":title,"description":description,
        "expire_minutes":if interval==0.0 {Value::Null}else{project["interval"].clone()},
        "tasks":tasks,
        "reward":{"money":money,"exp":exp,"honour":reward["honour"],"items":items,"alter":[],"rank":{}}
    });
    db.execute(
        "INSERT INTO quests(quest_id,name,money,exp,schema,attributes,test)
         VALUES(?1,?2,?3,?4,'Quest',?5,'')",
        params![id, title, money, exp, quest.to_string()],
    )
    .map_err(|e| e.to_string())?;
    answer(db, alloc_a(), root_id, offer, Action::Next(start_id), &reqs)?;
    dialog(db, start_id, giver, "quest_start", start)?;
    // Each clarification can lead to any terminal choice, never back into itself.
    let mut pages = vec![start_id];
    for (i, a) in choices
        .iter()
        .enumerate()
        .filter(|(_, a)| a["action"] == "more")
    {
        let mid = base + 2 + i as i64;
        dialog(db, mid, giver, "quest_more", text(a, "reply")?)?;
        pages.push(mid);
    }
    for page in pages {
        for (i, a) in choices.iter().enumerate() {
            let (action, requirements) = match text(a, "action")? {
                "accept" => (Action::Accept(id), &reqs),
                "exit" => (Action::Exit, &Value::Null),
                "more" if page == start_id => (Action::Next(base + 2 + i as i64), &Value::Null),
                "more" => continue,
                _ => return Err("Неизвестное действие ответа".into()),
            };
            answer(db, alloc_a(), page, text(a, "text")?, action, requirements)?;
        }
    }
    answer(
        db,
        alloc_a(),
        finish_root,
        turn,
        Action::Next(finish_id),
        &json!([["quest_ready", id]]),
    )?;
    dialog(db, finish_id, finisher, "quest_finish", finish)?;
    answer(
        db,
        alloc_a(),
        finish_id,
        claim,
        Action::TurnIn(id),
        &Value::Null,
    )?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        fs,
        time::{SystemTime, UNIX_EPOCH},
    };

    #[test]
    fn writes_blueprint_to_a_copied_world() {
        let Ok(source) = std::env::var("MAGIC_WORLD_DB") else {
            return;
        };
        let path = std::env::temp_dir().join(format!(
            "magic-quest-writer-{}-{}.db",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::copy(source, &path).unwrap();
        let db = Connection::open(&path).unwrap();
        let p = json!({"title":"Writer test","description":"Description","giver":"54","finisher":"54","minLevel":4,"previous":"","interval":60,"offer":"Offer","startText":"Start","answers":[{"text":"Accept","action":"accept","reply":""},{"text":"More","action":"more","reply":"Details"},{"text":"Leave","action":"exit","reply":""}],"turnIn":"Here","finishText":"Done","claim":"Thanks","objectives":[{"kind":"KillMob","target":"175","count":2,"label":"Defeat two"},{"kind":"Map","target":"","count":1,"label":"Find place"}],"reward":{"money":10,"exp":20,"honour":0,"items":[{"id":"2534","count":2}]}});
        write(&db, "quest_writer_test", &p, 900_000_000).unwrap();
        assert_eq!(db.query_row("SELECT class FROM dialog_answers WHERE quest_id='quest_writer_test' AND class='TakeQuest'",[],|r|r.get::<_,String>(0)).unwrap(),"TakeQuest");
        assert_eq!(db.query_row("SELECT class FROM dialog_answers WHERE quest_id='quest_writer_test' AND class='TurninQuest'",[],|r|r.get::<_,String>(0)).unwrap(),"TurninQuest");
        assert_eq!(db.query_row("SELECT json_extract(CAST(attributes AS TEXT),'$.tasks[0].object_id') FROM quests WHERE quest_id='quest_writer_test'",[],|r|r.get::<_,String>(0)).unwrap(),"[175]");
        drop(db);
        let _ = fs::remove_file(path);
    }
}
