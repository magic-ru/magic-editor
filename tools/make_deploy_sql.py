"""SQL-скрипт с разницей между двумя базами мира (комнаты и объекты).

Запуск: python -I tools/make_deploy_sql.py <база_сервера> <правленая_база> <файл.sql>
Базы открываются только на чтение. Скрипт идёт одной транзакцией: новые и изменённые строки
заменяются целиком, удалённые убираются.
"""
import sqlite3
import sys
from pathlib import Path

TABLES = (("rooms", "room_id"), ("room_objects", "object_id"))


def rows(db, table, key):
    cursor = db.execute(f"select * from {table}")
    columns = [d[0] for d in cursor.description]
    return columns, {row[columns.index(key)]: row for row in cursor}


def quote(db, value):
    return db.execute("select quote(?)", (value,)).fetchone()[0]


def main():
    base_path, edited_path, out_path = (Path(arg) for arg in sys.argv[1:4])
    base = sqlite3.connect(f"file:{base_path.as_posix()}?mode=ro", uri=True)
    edited = sqlite3.connect(f"file:{edited_path.as_posix()}?mode=ro", uri=True)

    lines = ["BEGIN;"]
    summary = []
    for table, key in TABLES:
        columns, old = rows(base, table, key)
        _, new = rows(edited, table, key)
        removed = sorted(set(old) - set(new))
        changed = sorted(k for k in new if old.get(k) != new[k])
        if removed:
            ids = ",".join(str(k) for k in removed)
            lines.append(f"DELETE FROM {table} WHERE {key} IN ({ids});")
        names = ", ".join(columns)
        for k in changed:
            values = ", ".join(quote(edited, v) for v in new[k])
            lines.append(f"INSERT OR REPLACE INTO {table} ({names}) VALUES ({values});")
        summary.append(f"{table}: удалить {len(removed)}, добавить или заменить {len(changed)} "
                       f"(новых {len(set(new) - set(old))})")
    lines.append("COMMIT;")

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(summary))
    print(f"скрипт: {out_path} ({len(lines) - 2} операций)")


if __name__ == "__main__":
    main()
