use super::Library;
use crate::{
    commands::access,
    models::ChapterInfo,
    parsers::{limits, txt::TxtParser},
};
use sqlx::{Row, SqlitePool};
use tauri_plugin_dialog::DialogExt;

#[tauri::command]
pub async fn assign(
    library: tauri::State<'_, Library>,
    category: String,
    name: String,
    books: Vec<String>,
) -> Result<(), String> {
    save_category(library.pool()?, category, name, books).await
}

async fn save_category(
    pool: &SqlitePool,
    category: String,
    name: String,
    books: Vec<String>,
) -> Result<(), String> {
    let mut tx = pool.begin().await.map_err(err)?;
    if name.trim().is_empty() {
        return Err("分类名不能为空".into());
    }
    sqlx::query("INSERT INTO categories(id,name) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name").bind(&category).bind(name).execute(&mut *tx).await.map_err(err)?;
    sqlx::query("DELETE FROM book_categories WHERE category_id=?")
        .bind(&category)
        .execute(&mut *tx)
        .await
        .map_err(err)?;
    for id in books {
        sqlx::query("INSERT INTO book_categories(book_id,category_id) VALUES(?,?)")
            .bind(id)
            .bind(&category)
            .execute(&mut *tx)
            .await
            .map_err(err)?;
    }
    tx.commit().await.map_err(err)
}

fn err(e: sqlx::Error) -> String {
    e.to_string()
}

#[tauri::command]
pub async fn relink(
    app: tauri::AppHandle,
    library: tauri::State<'_, Library>,
    id: String,
) -> Result<bool, String> {
    let Some(file) = app.dialog().file().blocking_pick_file() else {
        return Ok(false);
    };
    let path = dunce::canonicalize(file.into_path().map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())?;
    limits::check_file(&path)?;
    let size = path.metadata().map_err(|e| e.to_string())?.len();
    let mut tx = library.pool()?.begin().await.map_err(err)?;
    let result = sqlx::query(
        "UPDATE books SET file_path=? WHERE id=? AND format=? AND (file_size=? OR file_size=0)",
    )
    .bind(path.to_str().ok_or("路径无效")?)
    .bind(&id)
    .bind(access::format(&path)?)
    .bind(size as i64)
    .execute(&mut *tx)
    .await
    .map_err(err)?;
    if result.rows_affected() != 1 {
        return Err("格式或大小不同，请选择相同版本的原书".into());
    }
    sqlx::query("DELETE FROM pending_paths WHERE book_id=?")
        .bind(&id)
        .execute(&mut *tx)
        .await
        .map_err(err)?;
    clear_index(&mut tx, &id).await.map_err(err)?;
    tx.commit().await.map_err(err)?;
    Ok(true)
}

async fn clear_index(db: &mut sqlx::SqliteConnection, id: &str) -> sqlx::Result<()> {
    if sqlx::query("SELECT 1 FROM sqlite_master WHERE name='body_fts'")
        .fetch_optional(&mut *db)
        .await?
        .is_some()
    {
        sqlx::query("DELETE FROM body_fts WHERE bid=?")
            .bind(id)
            .execute(db)
            .await?;
    }
    Ok(())
}

#[tauri::command]
pub async fn reparse(library: tauri::State<'_, Library>, id: String) -> Result<usize, String> {
    let pool = library.pool()?;
    let (file, size): (String, i64) =
        sqlx::query_as("SELECT file_path,file_size FROM books WHERE id=?")
            .bind(&id)
            .fetch_one(pool)
            .await
            .map_err(err)?;
    let path = access::registered(&library, &file, "txt").await?;
    let (text, chapters) = access::blocking(move || {
        let book = TxtParser::parse(&path)?;
        if size != 0 && size != book.file_size as i64 {
            return Err("原文件大小已变化，已保留旧目录".into());
        }
        Ok((TxtParser::read_full_text(&path)?, book.chapters))
    })
    .await?;
    remap(pool, &id, &text, &chapters).await?;
    Ok(chapters.len())
}

const UNMAPPED: &str = "无法可靠映射章节、位置或笔记，原记录已保留";
fn span(href: &str, text: &str) -> Result<(usize, usize), String> {
    let (a, b) = href
        .strip_prefix("offset:")
        .and_then(|s| s.split_once(':'))
        .ok_or(UNMAPPED)?;
    let a = a.parse().map_err(|_| UNMAPPED)?;
    let b = b.parse().map_err(|_| UNMAPPED)?;
    text.get(a..b).ok_or(UNMAPPED)?;
    Ok((a, b))
}

async fn remap(
    pool: &SqlitePool,
    id: &str,
    text: &str,
    chapters: &[ChapterInfo],
) -> Result<(), String> {
    if chapters.is_empty() {
        return Err(UNMAPPED.into());
    }
    let spans = chapters
        .iter()
        .map(|c| span(&c.href, text))
        .collect::<Result<Vec<_>, _>>()?;
    let mut tx = pool.begin().await.map_err(err)?;
    // 没有章内比例的老滚动记录只有像素，跨排版无法安全换算。
    if sqlx::query("SELECT 1 FROM reading_progress WHERE book_id=? AND coalesce(cfi,'')='' AND character_offset>0")
        .bind(id).fetch_optional(&mut *tx).await.map_err(err)?.is_some() {
        return Err(UNMAPPED.into());
    }
    let old: Vec<(String, String)> =
        sqlx::query_as("SELECT id,href FROM chapters WHERE book_id=? ORDER BY play_order")
            .bind(id)
            .fetch_all(&mut *tx)
            .await
            .map_err(err)?;
    if old.is_empty() {
        return Err(UNMAPPED.into());
    }
    let mut ranges = std::collections::HashMap::new();
    for (key, href) in &old {
        ranges.insert(key.clone(), span(href, text)?);
    }
    for c in chapters {
        sqlx::query("INSERT INTO chapters(id,book_id,title,href,play_order,level,parent_id) VALUES(?,?,?,?,?,?,?)")
            .bind(&c.id).bind(id).bind(&c.title).bind(&c.href).bind(c.play_order).bind(c.level).bind(&c.parent_id).execute(&mut *tx).await.map_err(err)?;
    }
    for (table, field) in [
        ("bookmarks", "position"),
        ("reading_progress", "cfi"),
        ("highlights", "text"),
    ] {
        let sql = format!("SELECT id,chapter_id,{field} FROM {table} WHERE book_id=?");
        for row in sqlx::query(&sql)
            .bind(id)
            .fetch_all(&mut *tx)
            .await
            .map_err(err)?
        {
            let key: String = row.get(0);
            let old_id: Option<String> = row.get(1);
            let (a, b) = *ranges.get(&old_id.ok_or(UNMAPPED)?).ok_or(UNMAPPED)?;
            let value: Option<String> = row.get(2);
            if table == "highlights" {
                let quote = value.as_deref().filter(|s| !s.is_empty()).ok_or(UNMAPPED)?;
                let mut hits = text[a..b].match_indices(quote);
                let pos = a + hits.next().ok_or(UNMAPPED)?.0;
                if hits.next().is_some() {
                    return Err(UNMAPPED.into());
                }
                let idx = spans
                    .partition_point(|&(_, end)| end <= pos)
                    .min(spans.len() - 1);
                let (start, end) = spans[idx];
                if pos < start || pos + quote.len() > end {
                    return Err(UNMAPPED.into());
                }
                let offset = text[start..pos].encode_utf16().count();
                sqlx::query("UPDATE highlights SET chapter_id=?,start_cfi=?,end_cfi=? WHERE id=?")
                    .bind(&chapters[idx].id)
                    .bind(format!("text:{offset}"))
                    .bind(format!("text:{}", offset + quote.encode_utf16().count()))
                    .bind(&key)
                    .execute(&mut *tx)
                    .await
                    .map_err(err)?;
                continue;
            }
            let frac = match value.as_deref() {
                None | Some("") | Some("0") => 0.,
                Some(s) => s
                    .strip_prefix("frac:")
                    .and_then(|f| f.parse::<f64>().ok())
                    .filter(|f| (0.0..=1.).contains(f))
                    .ok_or(UNMAPPED)?,
            };
            let pos = a + ((b - a) as f64 * frac).round() as usize;
            let idx = spans
                .partition_point(|&(_, end)| end <= pos)
                .min(spans.len() - 1);
            let (start, end) = spans[idx];
            if pos < start || pos > end {
                return Err(UNMAPPED.into());
            }
            let f = (pos - start) as f64 / (end - start).max(1) as f64;
            let cfi = format!("frac:{f:.5}");
            let percent = (idx as f64 + f) / chapters.len() as f64;
            if table == "bookmarks" {
                sqlx::query("UPDATE bookmarks SET chapter_id=?,position=? WHERE id=?")
                    .bind(&chapters[idx].id)
                    .bind(cfi)
                    .bind(key)
                    .execute(&mut *tx)
                    .await
                    .map_err(err)?;
            } else {
                sqlx::query("UPDATE reading_progress SET chapter_id=?,cfi=?,percentage=?,character_offset=0 WHERE id=?").bind(&chapters[idx].id).bind(&cfi).bind(percent).bind(key).execute(&mut *tx).await.map_err(err)?;
                sqlx::query(
                    "UPDATE books SET current_chapter_index=?,current_cfi=?,progress=? WHERE id=?",
                )
                .bind(idx as i64)
                .bind(cfi)
                .bind(percent)
                .bind(id)
                .execute(&mut *tx)
                .await
                .map_err(err)?;
            }
        }
    }
    for (key, _) in old {
        sqlx::query("DELETE FROM chapters WHERE id=?")
            .bind(key)
            .execute(&mut *tx)
            .await
            .map_err(err)?;
    }
    sqlx::query("UPDATE books SET page_count=? WHERE id=?")
        .bind(chapters.len() as i64)
        .bind(id)
        .execute(&mut *tx)
        .await
        .map_err(err)?;
    clear_index(&mut tx, id).await.map_err(err)?;
    tx.commit().await.map_err(err)
}

#[test]
fn category_membership_is_atomic() {
    tauri::async_runtime::block_on(async {
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        super::migrate(&mut *pool.acquire().await.unwrap(), |_| Ok(()))
            .await
            .unwrap();
        use sqlx::Executor;
        pool.execute("INSERT INTO books(id,title,file_path,format) VALUES('a','a','a.txt','txt'),('b','b','b.txt','txt')").await.unwrap();
        save_category(&pool, "g".into(), "组".into(), vec!["a".into(), "b".into()])
            .await
            .unwrap();
        assert!(
            save_category(&pool, "g".into(), "修改".into(), vec!["bad".into()])
                .await
                .is_err()
        );
        assert_eq!(
            super::queries::run(&pool, "assignments", vec![])
                .await
                .unwrap()
                .len(),
            2
        );
        assert_eq!(
            super::queries::run(&pool, "categories", vec![])
                .await
                .unwrap()[0]["name"],
            "组"
        );
        super::queries::run(&pool, "deleteCategory", vec!["g".into()])
            .await
            .unwrap();
        assert_eq!(
            super::queries::run(&pool, "books", vec![])
                .await
                .unwrap()
                .len(),
            2
        );
    })
}

#[test]
fn reparse_moves_references_or_rolls_back() {
    tauri::async_runtime::block_on(async {
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        super::migrate(&mut *pool.acquire().await.unwrap(), |_| Ok(()))
            .await
            .unwrap();
        use sqlx::Executor;
        pool.execute("INSERT INTO books(id,title,file_path,format) VALUES('b','b','a.txt','txt');
    INSERT INTO chapters(id,book_id,title,href) VALUES('c','b','旧','offset:0:10');
    INSERT INTO bookmarks(id,book_id,chapter_id,position) VALUES('m','b','c','frac:0.8');
    INSERT INTO reading_progress(id,book_id,chapter_id,cfi) VALUES('p','b','c','frac:0.8');
    INSERT INTO highlights(id,book_id,chapter_id,start_cfi,end_cfi,text) VALUES('n','b','c','','','789');").await.unwrap();
        let chapters = (0..2)
            .map(|i| ChapterInfo {
                id: i.to_string(),
                title: "new".into(),
                level: 0,
                href: format!("offset:{}:{}", i * 5, i * 5 + 5),
                play_order: i + 1,
                parent_id: None,
            })
            .collect::<Vec<_>>();
        assert!(remap(&pool, "b", "0123456780", &chapters).await.is_err());
        assert_eq!(
            sqlx::query_scalar::<_, i64>("SELECT count(*) FROM chapters")
                .fetch_one(&pool)
                .await
                .unwrap(),
            1
        );
        remap(&pool, "b", "0123456789", &chapters).await.unwrap();
        for t in ["highlights", "bookmarks", "reading_progress"] {
            assert_eq!(
                sqlx::query_scalar::<_, String>(&format!("SELECT chapter_id FROM {t}"))
                    .fetch_one(&pool)
                    .await
                    .unwrap(),
                "1"
            );
        }
    });
}
