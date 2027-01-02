use super::{queries, Library};
use crate::parsers::limits;
use serde_json::{json, Value};
use sqlx::{Executor, SqlitePool};
use std::collections::HashSet;
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};

const TABLES: [&str; 9] = [
    "books",
    "categories",
    "book_categories",
    "chapters",
    "bookmarks",
    "highlights",
    "reading_progress",
    "reading_stats",
    "settings",
];

async fn snapshot(pool: &SqlitePool) -> sqlx::Result<Value> {
    let mut tx = pool.begin().await?;
    let mut data = json!({"version":1,"format":"sunny-read"});
    for table in TABLES {
        let sql = format!("SELECT * FROM {table}");
        let rows = sqlx::query(&sql)
            .try_map(queries::decode)
            .fetch_all(&mut *tx)
            .await?;
        data[table] = Value::Array(rows);
    }
    tx.commit().await?;
    Ok(data)
}

fn invalid() -> sqlx::Error {
    sqlx::Error::Protocol("备份版本、字段或关联数据无效".into())
}

async fn restore(pool: &SqlitePool, data: &Value, commit: bool) -> sqlx::Result<i64> {
    if data["version"] != 1 || data["format"] != "sunny-read" {
        return Err(invalid());
    }
    let mut tx = pool.begin().await?;
    tx.execute("PRAGMA defer_foreign_keys=ON").await?;
    let allowed: HashSet<String> = sqlx::query_scalar(
        "SELECT file_path FROM books WHERE id NOT IN (SELECT book_id FROM pending_paths)",
    )
    .fetch_all(&mut *tx)
    .await?
    .into_iter()
    .collect();
    let old: i64 = sqlx::query_scalar("SELECT count(*) FROM books")
        .fetch_one(&mut *tx)
        .await?;
    for table in TABLES.iter().rev() {
        tx.execute(format!("DELETE FROM {table}").as_str()).await?;
    }
    // 字段名取自本机表结构，备份文件只能提供绑定值。
    for table in TABLES {
        let columns: Vec<String> = sqlx::query_scalar("SELECT name FROM pragma_table_info(?)")
            .bind(table)
            .fetch_all(&mut *tx)
            .await?;
        let rows = data[table].as_array().ok_or_else(invalid)?;
        if rows.iter().any(|r| {
            !r.is_object()
                || columns
                    .iter()
                    .any(|k| r.get(k).is_none() || r[k].is_array() || r[k].is_object())
        }) {
            return Err(invalid());
        }
        let fields = columns
            .iter()
            .map(|k| format!("json_extract(value,'$.{k}')"))
            .collect::<Vec<_>>()
            .join(",");
        // 旧库可能含同书同日多行。遇到新库唯一约束时只累加同书同日记录。
        let mut sql = format!("INSERT INTO {table} SELECT {fields} FROM json_each(?)");
        if table == "reading_stats" {
            sql.push_str(" WHERE true ON CONFLICT DO UPDATE SET duration_seconds=duration_seconds+excluded.duration_seconds,pages_read=pages_read+excluded.pages_read WHERE reading_stats.book_id=excluded.book_id AND reading_stats.date=excluded.date");
        }
        let inserted = sqlx::query(&sql)
            .bind(data[table].to_string())
            .execute(&mut *tx)
            .await?;
        if inserted.rows_affected() != rows.len() as u64 {
            return Err(invalid());
        }
    }
    for b in data["books"].as_array().unwrap() {
        let path = b["file_path"].as_str().ok_or_else(invalid)?;
        if !allowed.contains(path) {
            sqlx::query("INSERT INTO pending_paths(book_id) VALUES(?)")
                .bind(b["id"].as_str().ok_or_else(invalid)?)
                .execute(&mut *tx)
                .await?;
        }
    }
    // 备份中的标量类型也须符合本地应用的数据约定。
    for book in data["books"].as_array().unwrap() {
        if !book["id"].is_string()
            || !book["title"].is_string()
            || !book["progress"].is_number()
            || !book["file_size"].is_u64()
            || !book["format"].is_string()
        {
            return Err(invalid());
        }
    }
    for table in ["bookmarks", "highlights", "reading_progress"] {
        let sql=format!("SELECT 1 FROM {table} a JOIN chapters c ON a.chapter_id=c.id WHERE a.book_id<>c.book_id");
        if sqlx::query(&sql).fetch_optional(&mut *tx).await?.is_some() {
            return Err(invalid());
        }
    }
    for sql in ["PRAGMA foreign_key_check",
        "SELECT 1 FROM chapters c JOIN chapters p ON c.parent_id=p.id WHERE c.book_id<>p.book_id OR c.play_order<=p.play_order OR c.level>128",
        "SELECT 1 FROM books WHERE id IS NULL OR title IS NULL OR progress NOT BETWEEN 0 AND 1",
        "SELECT 1 FROM reading_progress WHERE percentage NOT BETWEEN 0 AND 1",
        "SELECT 1 FROM chapters WHERE typeof(id)<>'text' OR typeof(href)<>'text' OR typeof(title)<>'text' OR typeof(play_order)<>'integer' OR level NOT BETWEEN 0 AND 128",
        "SELECT 1 FROM chapters GROUP BY book_id HAVING count(*)>20000"]{
        if sqlx::query(sql).fetch_optional(&mut *tx).await?.is_some(){return Err(invalid());}
    }
    if commit {
        tx.commit().await?;
    } else {
        tx.rollback().await?;
    }
    Ok(old)
}

#[tauri::command]
pub async fn library_backup(
    app: tauri::AppHandle,
    library: tauri::State<'_, Library>,
    restore_file: bool,
    theme: String,
    language: String,
) -> Result<Option<Value>, String> {
    let pool = library.pool()?;
    let picker = app.dialog().file().add_filter("Sunny Read", &["json"]);
    if !restore_file {
        let Some(file) = picker
            .set_file_name("sunny-read-backup.json")
            .blocking_save_file()
        else {
            return Ok(None);
        };
        let path = file.into_path().map_err(|e| e.to_string())?;
        if !path
            .extension()
            .is_some_and(|e| e.eq_ignore_ascii_case("json"))
        {
            return Err("请选择 JSON 文件".into());
        }
        let mut data = snapshot(pool).await.map_err(|e| e.to_string())?;
        data["theme"] = json!(theme);
        data["language"] = json!(language);
        let bytes = serde_json::to_vec(&data).map_err(|e| e.to_string())?;
        if bytes.len() > limits::FILE {
            return Err("备份超过 256 MiB".into());
        }
        std::fs::write(path, bytes).map_err(|e| e.to_string())?;
        return Ok(Some(json!({"saved":true})));
    }
    let Some(file) = picker.blocking_pick_file() else {
        return Ok(None);
    };
    let path = file.into_path().map_err(|e| e.to_string())?;
    let bytes = limits::file(&path, limits::FILE)?;
    let data: Value = serde_json::from_slice(&bytes).map_err(|e| e.to_string())?;
    drop(bytes);
    let old = restore(pool, &data, false)
        .await
        .map_err(|e| e.to_string())?;
    let count = |k: &str| data[k].as_array().map_or(0, Vec::len);
    let msg = if language == "en" {
        format!("Backup contains {} books, {} bookmarks, {} notes and {} reading sessions. Replace all {} current books, history and preferences? Original files are kept. Relink changed paths after restoring. Back up the current library first.", count("books"),count("bookmarks"),count("highlights"),count("reading_stats"),old)
    } else {
        format!("备份包含 {} 本书、{} 个书签、{} 条笔记、{} 条统计。\n将整体替换当前 {} 本书及所有记录和偏好，不做合并。原书不会删除，新路径需重新关联。请确保已有当前书库的备份。继续恢复吗？",count("books"),count("bookmarks"),count("highlights"),count("reading_stats"),old)
    };
    if !app
        .dialog()
        .message(msg)
        .title(if language == "en" {
            "Restore preview"
        } else {
            "恢复预览"
        })
        .buttons(MessageDialogButtons::OkCancel)
        .blocking_show()
    {
        return Ok(None);
    }
    restore(pool, &data, true)
        .await
        .map_err(|e| e.to_string())?;
    Ok(Some(
        json!({"theme":data["theme"],"language":data["language"]}),
    ))
}

#[test]
fn backup_preview_restore_and_rollback() {
    tauri::async_runtime::block_on(async {
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        super::migrate(&mut *pool.acquire().await.unwrap(), |_| Ok(()))
            .await
            .unwrap();
        pool.execute("INSERT INTO books(id,file_path,format,title) VALUES('b','b.txt','txt','原书');INSERT INTO bookmarks(id,book_id,position) VALUES('k','b','frac:0')").await.unwrap();
        let mut data = snapshot(&pool).await.unwrap();
        data["reading_stats"] = json!([
            {"id":"one","book_id":"b","date":"2026-01-01","duration_seconds":4,"pages_read":0,"created_at":"2026-01-01"},
            {"id":"two","book_id":"b","date":"2026-01-01","duration_seconds":7,"pages_read":2,"created_at":"2026-01-01"}
        ]);
        pool.execute("DELETE FROM books").await.unwrap();
        assert_eq!(restore(&pool, &data, false).await.unwrap(), 0);
        assert_eq!(restore(&pool, &data, true).await.unwrap(), 0);
        assert_eq!(
            sqlx::query_scalar::<_, i64>("SELECT count(*) FROM pending_paths")
                .fetch_one(&pool)
                .await
                .unwrap(),
            1
        );
        assert_eq!(
            snapshot(&pool).await.unwrap()["reading_stats"][0]["duration_seconds"],
            11
        );
        data["bookmarks"][0]["book_id"] = json!("missing");
        assert!(restore(&pool, &data, true).await.is_err());
        assert_eq!(snapshot(&pool).await.unwrap()["bookmarks"][0]["id"], "k");
        data["version"] = json!(2);
        assert!(restore(&pool, &data, false).await.is_err());
    })
}
