use crate::models::BookMetadata;
use serde::Deserialize;
use sqlx::{sqlite::SqliteConnectOptions, Connection, Executor, SqliteConnection, SqlitePool};
use std::path::Path;
use tauri::Manager;
use tokio::sync::OnceCell;

pub mod queries;
pub mod backup;
pub mod manage;
#[cfg(test)]
mod tests;

#[derive(Default)]
pub struct Library(OnceCell<SqlitePool>);

impl Library {
    pub fn pool(&self) -> Result<&SqlitePool, String> {
        self.0.get().ok_or_else(|| "书库尚未初始化".into())
    }
}

#[tauri::command]
pub async fn init_library(
    app: tauri::AppHandle,
    library: tauri::State<'_, Library>,
) -> Result<(), String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join("sunny-read.db");
    library
        .0
        .get_or_try_init(|| open(&path))
        .await
        .map(|_| ())
        .map_err(|e| format!("书库初始化失败：{e}"))
}

const BOOKS: &str = include_str!("books.sql");
const SCHEMA: &str = include_str!("schema.sql");

async fn open(path: &Path) -> sqlx::Result<SqlitePool> {
    let options = SqliteConnectOptions::new()
        .filename(path)
        .create_if_missing(true);
    // 迁移独占一个短生命周期的连接，外键开关不会泄漏到应用连接池。
    let mut conn = SqliteConnection::connect_with(&options.clone().foreign_keys(false)).await?;
    migrate(&mut conn, |_| Ok(())).await?;
    conn.close().await?;
    SqlitePool::connect_with(options.foreign_keys(true)).await
}

pub(crate) async fn migrate(
    conn: &mut SqliteConnection,
    checkpoint: impl Fn(&str) -> sqlx::Result<()>,
) -> sqlx::Result<()> {
    let mut tx = conn.begin_with("BEGIN IMMEDIATE").await?;
    let old: Option<String> =
        sqlx::query_scalar("SELECT sql FROM sqlite_master WHERE type='table' AND name='books'")
            .fetch_optional(&mut *tx)
            .await?;
    let pending: i64 =
        sqlx::query_scalar("SELECT count(*) FROM sqlite_master WHERE name='books_new'")
            .fetch_one(&mut *tx)
            .await?;
    if pending != 0 {
        return Err(sqlx::Error::Protocol(
            "检测到旧版未完成的 books_new 迁移，请先备份并检查书库".into(),
        ));
    }
    let ddl = old.unwrap_or_default().to_ascii_lowercase();
    if ddl.contains("check") && !ddl.contains("azw3") {
        let objects: Vec<String> = sqlx::query_scalar(
            "SELECT sql FROM sqlite_master WHERE tbl_name='books' AND type IN ('index','trigger') AND sql IS NOT NULL")
            .fetch_all(&mut *tx).await?;
        let create = BOOKS.replace("IF NOT EXISTS books", "books_new");
        tx.execute(create.as_str()).await?;
        checkpoint("create")?;
        let columns: Vec<String> =
            sqlx::query_scalar("SELECT name FROM pragma_table_info('books')")
                .fetch_all(&mut *tx)
                .await?;
        // 按列名复制，新增列使用默认值。未知旧列会使 INSERT 失败并回滚，避免静默丢列。
        let fields = columns
            .iter()
            .map(|s| format!("\"{}\"", s.replace('"', "\"\"")))
            .collect::<Vec<_>>()
            .join(",");
        let copy = format!("INSERT INTO books_new ({fields}) SELECT {fields} FROM books");
        tx.execute(copy.as_str()).await?;
        checkpoint("copy")?;
        tx.execute("DROP TABLE books").await?;
        checkpoint("drop")?;
        tx.execute("ALTER TABLE books_new RENAME TO books").await?;
        for sql in objects {
            tx.execute(sql.as_str()).await?;
        }
        checkpoint("rename")?;
        if sqlx::query("PRAGMA foreign_key_check")
            .fetch_optional(&mut *tx)
            .await?
            .is_some()
        {
            return Err(sqlx::Error::Protocol(
                "旧书库外键检查失败，升级已撤销".into(),
            ));
        }
        checkpoint("verify")?;
    } else {
        tx.execute(BOOKS).await?;
    }
    tx.execute(SCHEMA).await?;
    if let Err(error) = tx.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_reading_stats_book_date ON reading_stats(book_id,date)").await {
        if !error.as_database_error().is_some_and(|e| e.is_unique_violation()) { return Err(error); }
    }
    if tx.execute("CREATE VIRTUAL TABLE IF NOT EXISTS body_fts USING fts5(bid UNINDEXED,cid UNINDEXED,stamp UNINDEXED,body,tokenize='trigram')").await.is_ok() {
        tx.execute("CREATE TRIGGER IF NOT EXISTS clear_body_index BEFORE DELETE ON books BEGIN DELETE FROM body_fts WHERE bid=OLD.id; END").await?;
    } else {
        tx.execute("DROP TRIGGER IF EXISTS clear_body_index").await?;
    }
    tx.commit().await
}

pub async fn insert_book(
    pool: &SqlitePool,
    id: &str,
    path: &str,
    book: &BookMetadata,
) -> Result<(), String> {
    if book.chapters.is_empty() {
        return Err("没有找到可阅读的章节".into());
    }
    let chapters = serde_json::to_string(&book.chapters).map_err(|e| e.to_string())?;
    let mut tx = pool.begin().await.map_err(|e| e.to_string())?;
    sqlx::query(
        "INSERT INTO books (id,title,author,cover_path,file_path,format,file_size,
                 description,publisher,isbn,language,page_count) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    )
    .bind(id)
    .bind(&book.title)
    .bind(&book.author)
    .bind(&book.cover_path)
    .bind(path)
    .bind(&book.format)
    .bind(book.file_size as i64)
    .bind(&book.description)
    .bind(&book.publisher)
    .bind(&book.isbn)
    .bind(&book.language)
    .bind(book.page_count)
    .execute(&mut *tx)
    .await
    .map_err(|e| {
        if e.as_database_error()
            .is_some_and(|e| e.is_unique_violation())
        {
            "该文件已在书库中".to_string()
        } else {
            e.to_string()
        }
    })?;
    sqlx::query("INSERT INTO chapters (id,book_id,title,level,href,play_order,parent_id)
        SELECT json_extract(value,'$.id'),?,json_extract(value,'$.title'),json_extract(value,'$.level'),
        json_extract(value,'$.href'),json_extract(value,'$.play_order'),json_extract(value,'$.parent_id')
        FROM json_each(?)")
        .bind(id).bind(chapters).execute(&mut *tx).await.map_err(|e| e.to_string())?;
    tx.commit().await.map_err(|e| e.to_string())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Position {
    book_id: String,
    chapter_id: String,
    cfi: Option<String>,
    character_offset: i64,
    percentage: f64,
}

#[tauri::command]
pub async fn save_progress(
    library: tauri::State<'_, Library>,
    position: Position,
    chapter_index: i64,
) -> Result<(), String> {
    persist_progress(library.pool()?, &position, chapter_index)
        .await
        .map_err(|e| e.to_string())
}

async fn persist_progress(pool: &SqlitePool, p: &Position, index: i64) -> sqlx::Result<()> {
    if !(0.0..=1.0).contains(&p.percentage) || index < 0 || p.character_offset < 0 {
        return Err(sqlx::Error::Protocol("无效的阅读位置".into()));
    }
    let mut tx = pool.begin().await?;
    sqlx::query(
        "INSERT INTO reading_progress (id,book_id,chapter_id,cfi,character_offset,percentage)
        VALUES (?,?,?,?,?,?) ON CONFLICT(book_id) DO UPDATE SET chapter_id=excluded.chapter_id,
        cfi=excluded.cfi,character_offset=excluded.character_offset,percentage=excluded.percentage,
        updated_at=datetime('now')",
    )
    .bind(format!("progress_{}", p.book_id))
    .bind(&p.book_id)
    .bind(&p.chapter_id)
    .bind(&p.cfi)
    .bind(p.character_offset)
    .bind(p.percentage)
    .execute(&mut *tx)
    .await?;
    let updated = sqlx::query(
        "UPDATE books SET progress=?,last_read=strftime('%Y-%m-%dT%H:%M:%fZ','now'),
        current_chapter_index=?,current_cfi=?,updated_at=datetime('now')
        WHERE id=? AND EXISTS(SELECT 1 FROM chapters WHERE id=? AND book_id=books.id)",
    )
    .bind(p.percentage)
    .bind(index)
    .bind(&p.cfi)
    .bind(&p.book_id)
    .bind(&p.chapter_id)
    .execute(&mut *tx)
    .await?;
    if updated.rows_affected() != 1 {
        return Err(sqlx::Error::Protocol("书籍与章节不匹配".into()));
    }
    tx.commit().await
}
