use super::Library;
use serde_json::{Map, Value};
use sqlx::{sqlite::SqliteRow, Column, Row, SqlitePool, TypeInfo, ValueRef};

// SQL 和数据库位置都由后端指定，前端只能传操作名和绑定值。书籍路径仅可通过导入添加。
const BOOKS: &str = "SELECT id,title,author,cover_path AS coverPath,file_path AS filePath,format,
    file_size AS fileSize,import_date AS importDate,last_read AS lastRead,progress,rating,status,
    description,publisher,isbn,language,page_count AS pageCount,current_chapter_index AS currentChapterIndex,
    current_cfi AS currentCfi FROM books";

fn statement(name: &str) -> Result<String, String> {
    let sql = match name {
        "categories" => "SELECT id,name FROM categories ORDER BY name",
        "assignments" => "SELECT book_id AS bookId,category_id AS categoryId FROM book_categories",
        "deleteCategory" => "DELETE FROM categories WHERE id=?",
        "books" => return Ok(format!("{BOOKS} ORDER BY last_read DESC")),
        "book" => return Ok(format!("{BOOKS} WHERE id=?")),
        "editBook" => "UPDATE books SET title=coalesce(?,title),author=coalesce(?,author),
            rating=coalesce(?,rating),status=coalesce(?,status),updated_at=datetime('now') WHERE id=?",
        "deleteBook" => "DELETE FROM books WHERE id=?",
        "chapters" => "SELECT id,book_id AS bookId,title,level,href,play_order AS playOrder,
            parent_id AS parentId FROM chapters WHERE book_id=? ORDER BY play_order",
        "editChapter" => "UPDATE chapters SET title=?,level=?,parent_id=? WHERE id=?",
        "progress" => "SELECT book_id,chapter_id,cfi,character_offset,percentage FROM reading_progress WHERE book_id=?",
        "stats" => "SELECT * FROM reading_stats ORDER BY date DESC",
        "addTime" => "INSERT INTO reading_stats (id,book_id,date,duration_seconds,pages_read)
            VALUES (?,?,?,?,?) ON CONFLICT DO UPDATE SET duration_seconds=duration_seconds+excluded.duration_seconds,
            pages_read=pages_read+excluded.pages_read",
        "bookmarks" => "SELECT * FROM bookmarks WHERE book_id=coalesce(?,book_id) ORDER BY created_at DESC",
        "addBookmark" => "INSERT INTO bookmarks (id,book_id,chapter_id,position,title,note) VALUES (?,?,?,?,?,?)",
        "editBookmark" => "UPDATE bookmarks SET title=coalesce(?,title),note=coalesce(?,note) WHERE id=?",
        "deleteBookmark" => "DELETE FROM bookmarks WHERE id=?",
        "highlights" => "SELECT * FROM highlights WHERE book_id=coalesce(?,book_id) ORDER BY created_at DESC",
        "addHighlight" => "INSERT INTO highlights (id,book_id,chapter_id,start_cfi,end_cfi,text,color,note)
            VALUES (?,?,?,?,?,?,?,?)",
        "editHighlight" => "UPDATE highlights SET note=coalesce(?,note),color=coalesce(?,color),
            updated_at=datetime('now') WHERE id=?",
        "deleteHighlight" => "DELETE FROM highlights WHERE id=?",
        "setting" => "SELECT value FROM settings WHERE key=?",
        "setSetting" => "INSERT OR REPLACE INTO settings (key,value,updated_at) VALUES (?,?,datetime('now'))",
        _ => return Err("不支持的书库操作".into()),
    };
    Ok(sql.into())
}

pub(super) fn decode(row: SqliteRow) -> sqlx::Result<Value> {
    let mut object = Map::new();
    for (i, column) in row.columns().iter().enumerate() {
        let raw = row.try_get_raw(i)?;
        let value = if raw.is_null() {
            Value::Null
        } else {
            match raw.type_info().name() {
                "INTEGER" => Value::from(row.try_get::<i64, _>(i)?),
                "REAL" => Value::from(row.try_get::<f64, _>(i)?),
                _ => Value::from(row.try_get::<String, _>(i)?),
            }
        };
        if column.name() == "coverPath"
            && value
                .as_str()
                .is_some_and(|url| !crate::parsers::limits::valid_cover(url))
        {
            object.insert("coverPath".into(), Value::Null);
        } else {
            object.insert(column.name().to_owned(), value);
        }
    }
    Ok(Value::Object(object))
}

pub(super) async fn run(
    pool: &SqlitePool,
    name: &str,
    params: Vec<Value>,
) -> Result<Vec<Value>, String> {
    let sql = statement(name)?;
    if sql.matches('?').count() != params.len() {
        return Err("书库参数数量不匹配".into());
    }
    let mut query = sqlx::query(&sql);
    for value in params {
        query = match value {
            Value::Null => query.bind(None::<String>),
            Value::String(s) => query.bind(s),
            Value::Number(n) if n.is_i64() => query.bind(n.as_i64()),
            Value::Number(n) => query.bind(n.as_f64()),
            _ => return Err("不支持的书库参数".into()),
        }
    }
    if sql.starts_with("UPDATE ") || sql.starts_with("DELETE ") {
        let result=query.execute(pool).await.map_err(|e|e.to_string())?;
        if result.rows_affected()==0{return Err("记录已不存在，请重新加载".into());}
        return Ok(Vec::new());
    }
    query
        .try_map(decode)
        .fetch_all(pool)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn library_query(
    library: tauri::State<'_, Library>,
    name: String,
    params: Vec<Value>,
) -> Result<Vec<Value>, String> {
    run(library.pool()?, &name, params).await
}
