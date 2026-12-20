//! Трёхстороннее объединение независимых правок черновика без отката чужих изменений.

use serde_json::{Map, Value};

pub fn merge_draft(base: &Value, local: &Value, remote: &Value) -> Result<Value, Vec<String>> {
    let mut conflicts = Vec::new();
    let mut result = remote.clone();
    result["room"] = merge_value(
        &base["room"],
        &local["room"],
        &remote["room"],
        "room",
        &mut conflicts,
    );
    result["objects"] = merge_objects(
        &base["objects"],
        &local["objects"],
        &remote["objects"],
        &mut conflicts,
    );
    if conflicts.is_empty() {
        Ok(result)
    } else {
        Err(conflicts)
    }
}

fn merge_value(
    base: &Value,
    local: &Value,
    remote: &Value,
    path: &str,
    conflicts: &mut Vec<String>,
) -> Value {
    if local == base {
        return remote.clone();
    }
    if remote == base || local == remote {
        return local.clone();
    }
    if path == "room.cells"
        || path == "room.tiles"
        || path == "room.subtiles"
        || path == "room.light"
        || path == "room.sublight"
    {
        if let (Some(b), Some(l), Some(r)) = (base.as_array(), local.as_array(), remote.as_array())
        {
            if b.len() == l.len() && b.len() == r.len() {
                return Value::Array(
                    (0..b.len())
                        .map(|i| {
                            merge_value(&b[i], &l[i], &r[i], &format!("{path}[{i}]"), conflicts)
                        })
                        .collect(),
                );
            }
        }
    }
    // Координаты меняются одним действием: отдельно объединять x и y опасно.
    if !path.ends_with(".coords") {
        if let (Some(b), Some(l), Some(r)) =
            (base.as_object(), local.as_object(), remote.as_object())
        {
            let keys: std::collections::BTreeSet<_> =
                b.keys().chain(l.keys()).chain(r.keys()).collect();
            let mut result = Map::new();
            for key in keys {
                let bv = b.get(key);
                let lv = l.get(key);
                let rv = r.get(key);
                let value = if lv == bv {
                    rv.cloned()
                } else if rv == bv || lv == rv {
                    lv.cloned()
                } else if let (Some(b), Some(l), Some(r)) = (bv, lv, rv) {
                    Some(merge_value(b, l, r, &format!("{path}.{key}"), conflicts))
                } else {
                    conflicts.push(format!("{path}.{key}"));
                    rv.cloned()
                };
                if let Some(value) = value {
                    result.insert(key.clone(), value);
                }
            }
            return Value::Object(result);
        }
    }
    conflicts.push(path.to_owned());
    remote.clone()
}

fn merge_objects(
    base: &Value,
    local: &Value,
    remote: &Value,
    conflicts: &mut Vec<String>,
) -> Value {
    let (Some(b), Some(l), Some(r)) = (base.as_array(), local.as_array(), remote.as_array()) else {
        conflicts.push("objects".to_owned());
        return remote.clone();
    };
    let keyed = |rows: &[Value]| -> Option<std::collections::BTreeMap<String, Value>> {
        let mut map = std::collections::BTreeMap::new();
        for row in rows {
            let id = row.get("id")?.as_i64()?.to_string();
            if map.insert(id, row.clone()).is_some() {
                return None;
            }
        }
        Some(map)
    };
    let (Some(b), Some(l), Some(r)) = (keyed(b), keyed(l), keyed(r)) else {
        if local == base {
            return remote.clone();
        }
        if remote == base || local == remote {
            return local.clone();
        }
        conflicts.push("objects: нужны стабильные ID".to_owned());
        return remote.clone();
    };
    let keys: std::collections::BTreeSet<_> = b.keys().chain(l.keys()).chain(r.keys()).collect();
    let mut result = Vec::new();
    for id in keys {
        let bv = b.get(id);
        let lv = l.get(id);
        let rv = r.get(id);
        let value = if lv == bv {
            rv.cloned()
        } else if rv == bv || lv == rv {
            lv.cloned()
        } else if let (Some(b), Some(l), Some(r)) = (bv, lv, rv) {
            Some(merge_value(b, l, r, &format!("objects[{id}]"), conflicts))
        } else {
            conflicts.push(format!("objects[{id}]"));
            rv.cloned()
        };
        if let Some(value) = value {
            result.push(value);
        }
    }
    Value::Array(result)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn independent_cells_and_objects_merge_without_erasing_unknown_fields() {
        let base = json!({"room":{"id":1,"cells":[0,0],"extra":{"opaque":"001"}},"objects":[{"id":1,"name":"old","attributes":{"coords":{"x":1,"y":1},"unknown":[null,"01"]}}]});
        let mut local = base.clone();
        local["room"]["cells"][0] = json!(2);
        local["objects"][0]["attributes"]["coords"] = json!({"x":2,"y":1});
        let mut remote = base.clone();
        remote["room"]["cells"][1] = json!(3);
        remote["objects"][0]["name"] = json!("theirs");
        let result = merge_draft(&base, &local, &remote).unwrap();
        assert_eq!(result["room"]["cells"], json!([2, 3]));
        assert_eq!(result["objects"][0]["name"], "theirs");
        assert_eq!(
            result["objects"][0]["attributes"]["unknown"],
            json!([null, "01"])
        );
    }
    #[test]
    fn competing_cell_or_position_reports_path() {
        let base = json!({"room":{"cells":[0]},"objects":[{"id":1,"attributes":{"coords":{"x":1,"y":1}}}]});
        let mut local = base.clone();
        local["room"]["cells"][0] = json!(2);
        local["objects"][0]["attributes"]["coords"]["x"] = json!(2);
        let mut remote = base.clone();
        remote["room"]["cells"][0] = json!(3);
        remote["objects"][0]["attributes"]["coords"]["y"] = json!(2);
        let paths = merge_draft(&base, &local, &remote).unwrap_err();
        assert!(paths.contains(&"room.cells[0]".into()));
        assert!(paths.contains(&"objects[1].attributes.coords".into()));
    }
    #[test]
    fn deletion_conflicts_with_modified_object_and_separate_new_ids_merge() {
        let base = json!({"room":{},"objects":[{"id":1,"name":"old"}]});
        let local = json!({"room":{},"objects":[]});
        let remote = json!({"room":{},"objects":[{"id":1,"name":"new"}]});
        assert!(merge_draft(&base, &local, &remote).is_err());
        let base = json!({"room":{},"objects":[]});
        let local = json!({"room":{},"objects":[{"id":-100}]});
        let remote = json!({"room":{},"objects":[{"id":-200}]});
        assert_eq!(
            merge_draft(&base, &local, &remote).unwrap()["objects"]
                .as_array()
                .unwrap()
                .len(),
            2
        );
    }
}
