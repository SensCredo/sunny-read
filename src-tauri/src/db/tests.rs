use super::*;
use crate::models::ChapterInfo;
use serde_json::json;
use tauri::async_runtime::block_on;

#[test]
fn thousand_book_shelf_excludes_cover_payload() {
    block_on(async {
        let db = TempDb::new();
        let pool = open(&db.0).await.unwrap();
        let cover = format!("data:image/png;base64,{}", "A".repeat(10240));
        sqlx::query("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<1000)
            INSERT INTO books(id,title,file_path,format,cover_path)
            SELECT i, 'Title', i || '.epub', 'epub', ? FROM n")
            .bind(&cover)
            .execute(&pool)
            .await
            .unwrap();
        let books = queries::run(&pool, "books", vec![]).await.unwrap();
        assert_eq!(books.len(), 1000);
        assert!(books.iter().all(|b| b["coverPath"].is_null() && b["hasCover"] == 1));
        let bytes = serde_json::to_vec(&books).unwrap().len();
        let mut full = books;
        for row in &mut full {
            row.as_object_mut().unwrap().remove("hasCover");
            row["coverPath"] = json!(cover);
        }
        let previous = serde_json::to_vec(&full).unwrap().len();
        println!("1000 books, JSON bytes with covers {previous}, metadata {bytes}");
        assert!(bytes * 20 < previous);
        pool.close().await;
    })
}

#[test]
fn reading_access_tracks_exact_book_registration() {
    use crate::commands::access::registered;
    block_on(async {
        let db = TempDb::new();
        let file = TempDb(db.0.with_extension("txt"));
        std::fs::write(&file.0, "正文").unwrap();
        let canonical = dunce::canonicalize(&file.0).unwrap();
        let path = canonical.to_str().unwrap();
        let library = Library::default();
        let pool = library.0.get_or_try_init(|| open(&db.0)).await.unwrap();
        assert!(registered(&library, path, "txt").await.is_err());
        sqlx::query("INSERT INTO books(id,title,file_path,format) VALUES ('b','book',?,'txt')")
            .bind(path)
            .execute(pool)
            .await
            .unwrap();
        assert_eq!(registered(&library, path, "txt").await.unwrap(), canonical);
        assert!(registered(&library, path, "epub").await.is_err());
        queries::run(pool, "deleteBook", vec![json!("b")])
            .await
            .unwrap();
        assert!(registered(&library, path, "txt").await.is_err());
        assert!(canonical.exists());
        pool.close().await;
    })
}

#[test]
fn incomplete_previous_migration_is_preserved() {
    block_on(async {
        let path = TempDb::new();
        let mut db = legacy(&path.0).await;
        db.execute("CREATE TABLE books_new AS SELECT * FROM books")
            .await
            .unwrap();
        assert!(migrate(&mut db, |_| Ok(()))
            .await
            .unwrap_err()
            .to_string()
            .contains("books_new"));
        check_data(&mut db).await;
        assert_eq!(
            sqlx::query_scalar::<_, String>("SELECT title FROM books_new")
                .fetch_one(&mut db)
                .await
                .unwrap(),
            "书名"
        );
        db.close().await.unwrap();
    })
}

struct TempDb(std::path::PathBuf);
impl TempDb {
    fn new() -> Self {
        Self(std::env::temp_dir().join(format!("sunny-{}.db", uuid::Uuid::new_v4())))
    }
}
impl Drop for TempDb {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

async fn legacy(path: &Path) -> SqliteConnection {
    let opt = SqliteConnectOptions::new()
        .filename(path)
        .create_if_missing(true)
        .foreign_keys(false);
    let mut db = SqliteConnection::connect_with(&opt).await.unwrap();
    db.execute(BOOKS.replace(",'azw3'", "").as_str())
        .await
        .unwrap();
    db.execute(SCHEMA).await.unwrap();
    db.execute("CREATE INDEX by_title ON books(title);
        INSERT INTO books(id,title,file_path,format) VALUES('b','书名','b.txt','txt');
        INSERT INTO chapters(id,book_id,title,href) VALUES('c','b','正文','offset:0:3');
        INSERT INTO bookmarks(id,book_id,chapter_id,position) VALUES('m','b','c','frac:0.4');
        INSERT INTO highlights(id,book_id,chapter_id,start_cfi,end_cfi,text) VALUES('n','b','c','1','2','原文');
        INSERT INTO reading_progress(id,book_id,chapter_id,percentage) VALUES('p','b','c',0.4);
        INSERT INTO reading_stats(id,book_id,date,duration_seconds) VALUES('s','b','2026-01-01',23);
        INSERT INTO categories(id,name) VALUES('g','分类');
        INSERT INTO book_categories VALUES('b','g');").await.unwrap();
    db
}

async fn check_data(conn: &mut SqliteConnection) {
    let count: i64 = sqlx::query_scalar("SELECT count(*) FROM books b
        JOIN chapters c ON c.book_id=b.id JOIN bookmarks m ON m.chapter_id=c.id
        JOIN highlights h ON h.chapter_id=c.id JOIN reading_progress p ON p.chapter_id=c.id
        JOIN reading_stats s ON s.book_id=b.id JOIN book_categories g ON g.book_id=b.id
        WHERE b.title='书名' AND m.position='frac:0.4' AND h.text='原文' AND p.percentage=0.4 AND s.duration_seconds=23")
        .fetch_one(&mut *conn).await.unwrap();
    assert_eq!(count, 1);
    assert!(sqlx::query("PRAGMA foreign_key_check")
        .fetch_all(&mut *conn)
        .await
        .unwrap()
        .is_empty());
    assert_eq!(
        sqlx::query_scalar::<_, i64>("SELECT count(*) FROM sqlite_master WHERE name='by_title'")
            .fetch_one(&mut *conn)
            .await
            .unwrap(),
        1
    );
}

#[test]
fn upgrade_rolls_back_each_stage_and_survives_restart() {
    block_on(async {
        let path = TempDb::new();
        let mut db = legacy(&path.0).await;
        for fail in ["create", "copy", "drop", "rename", "verify"] {
            let result = migrate(&mut db, |stage| {
                if stage == fail {
                    Err(sqlx::Error::Protocol("interrupted".into()))
                } else {
                    Ok(())
                }
            })
            .await;
            assert!(
                matches!(result,Err(sqlx::Error::Protocol(ref msg)) if msg=="interrupted"),
                "{result:?}"
            );
            check_data(&mut db).await;
            let ddl: String =
                sqlx::query_scalar("SELECT sql FROM sqlite_master WHERE name='books'")
                    .fetch_one(&mut db)
                    .await
                    .unwrap();
            assert!(!ddl.contains("azw3"));
        }
        db.close().await.unwrap();
        for _ in 0..2 {
            let pool = open(&path.0).await.unwrap();
            let mut conn = pool.acquire().await.unwrap();
            check_data(&mut conn).await;
            assert_eq!(
                sqlx::query_scalar::<_, i64>("PRAGMA foreign_keys")
                    .fetch_one(&mut *conn)
                    .await
                    .unwrap(),
                1
            );
            conn.execute("INSERT INTO books(id,title,file_path,format) VALUES ('new','new','new.azw3','azw3'); DELETE FROM books WHERE id='new'").await.unwrap();
            drop(conn);
            pool.close().await;
        }
    })
}

#[test]
fn orphaned_data_prevents_destructive_upgrade() {
    block_on(async {
        let path = TempDb::new();
        let mut db = legacy(&path.0).await;
        db.execute("UPDATE highlights SET chapter_id='missing'")
            .await
            .unwrap();
        assert!(migrate(&mut db, |_| Ok(())).await.is_err());
        assert_eq!(
            sqlx::query_scalar::<_, String>("SELECT chapter_id FROM highlights")
                .fetch_one(&mut db)
                .await
                .unwrap(),
            "missing"
        );
        db.close().await.unwrap();
    })
}

#[test]
fn import_and_progress_are_atomic_even_on_second_statement_failure() {
    block_on(async {
        let path = TempDb::new();
        let pool = open(&path.0).await.unwrap();
        let ch = ChapterInfo {
            id: "c".into(),
            title: "正文".into(),
            href: "offset:0:3".into(),
            level: 0,
            play_order: 1,
            parent_id: None,
        };
        let mut book = BookMetadata {
            title: "测试".into(),
            author: String::new(),
            format: "txt".into(),
            cover_path: None,
            file_size: 3,
            description: String::new(),
            publisher: String::new(),
            isbn: String::new(),
            language: String::new(),
            page_count: 1,
            chapters: vec![ch.clone(), ch],
        };
        assert!(insert_book(&pool, "b", "b.txt", &book).await.is_err());
        assert!(queries::run(&pool, "books", vec![])
            .await
            .unwrap()
            .is_empty());
        book.chapters.pop();
        insert_book(&pool, "b", "b.txt", &book).await.unwrap();
        assert!(insert_book(&pool, "other", "b.txt", &book).await.is_err());
        assert!(queries::run(&pool, "arbitrary", vec![]).await.is_err());
        assert!(queries::run(&pool, "deleteBook", vec![]).await.is_err());
        let mut p = Position {
            book_id: "b".into(),
            chapter_id: "c".into(),
            cfi: Some("frac:0.5".into()),
            character_offset: 20,
            percentage: 0.5,
        };
        persist_progress(&pool, &p, 0).await.unwrap();
        pool.execute("CREATE TRIGGER fail BEFORE UPDATE ON books BEGIN SELECT RAISE(ABORT,'interrupted'); END").await.unwrap();
        p.percentage = 0.9;
        assert!(persist_progress(&pool, &p, 0).await.is_err());
        pool.close().await;
        let pool = open(&path.0).await.unwrap();
        let book = queries::run(&pool, "book", vec![json!("b")]).await.unwrap();
        let progress = queries::run(&pool, "progress", vec![json!("b")])
            .await
            .unwrap();
        assert_eq!(book[0]["progress"], 0.5);
        assert_eq!(book[0]["currentCfi"], "frac:0.5");
        assert_eq!(progress[0]["percentage"], 0.5);
        assert_eq!(progress[0]["character_offset"], 20);
        pool.close().await;
    })
}
