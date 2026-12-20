//! Прогон проверок по настоящей базе `world.db`. Только чтение; если базы нет, тест пропускается.

use std::collections::{BTreeMap, HashSet};
use std::path::PathBuf;

use magic_core::Store;
use magic_core::validate::{KnownRefs, Severity, validate_with};

#[test]
fn validate_all_real_rooms_without_panics() {
    let path = std::env::var_os("MAGIC_WORLD_DB")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../data/world.db"));
    if !path.exists() {
        eprintln!("world.db не найдена ({}), тест пропущен", path.display());
        return;
    }

    let store = Store::open_read_only(&path).expect("открытие базы только для чтения");
    let rooms = store.rooms().expect("список комнат");
    let known: HashSet<i64> = rooms.iter().map(|r| r.id).collect();
    let worlds = store.world_ids().expect("список миров");
    let zones = store.zone_ids().expect("список зон");
    let refs = KnownRefs { rooms: &known, worlds: Some(&worlds), zones: Some(&zones) };

    let mut counts: BTreeMap<(&'static str, &'static str), usize> = BTreeMap::new();
    let mut total = 0;
    let mut unreadable = 0;
    let mut errors = Vec::new();
    for summary in &rooms {
        let (room, objects) = match (store.room(summary.id), store.objects(summary.id)) {
            (Ok(room), Ok(objects)) => (room, objects),
            _ => {
                unreadable += 1;
                continue;
            }
        };
        for issue in validate_with(&room, &objects, &refs) {
            if issue.severity == Severity::Error {
                errors.push((summary.id, issue.clone()));
            }
            let severity = match issue.severity {
                Severity::Error => "Error",
                Severity::Warning => "Warning",
            };
            *counts.entry((issue.code, severity)).or_default() += 1;
            total += 1;
        }
    }

    eprintln!("комнат: {}, не загружено: {unreadable}, замечаний: {total}", rooms.len());
    for ((code, severity), n) in &counts {
        eprintln!("{code:<24} {severity:<8} {n}");
    }
    assert_eq!(unreadable, 0, "проверки должны охватывать все комнаты базы");
    assert!(errors.is_empty(), "проверки блокируют сохранение реальных комнат: {errors:?}");
}
