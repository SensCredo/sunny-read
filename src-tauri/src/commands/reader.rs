use super::access;
use crate::models::ChapterContent;
use crate::parsers::azw3::Azw3Parser;
use crate::parsers::epub::EpubParser;
use crate::parsers::txt::TxtParser;
use crate::{db::Library, parsers::limits};
use serde::{Deserialize, Serialize};

use std::path::Path;

#[tauri::command]
pub async fn read_chapter(
    library: tauri::State<'_, Library>,
    file_path: String,
    format: String,
    href: String,
    raw: Option<bool>,
) -> Result<ChapterContent, String> {
    let path = access::registered(&library, &file_path, &format).await?;
    access::blocking(move || {
        let mut images = limits::Images::default();
        let content = match format.as_str() {
            "epub" => {
                let html = EpubParser::read_chapter(&path, &href)?;
                embed_epub_images(&path, &href, &html, &mut images)?
            }
            "azw3" => Azw3Parser::read_chapter(&path, &href, Some(&mut images))?,
            _ => read_chapter_content(&path, &format, &href)?,
        };
        limits::check_render(&content, format == "txt")?;
        let content = if txt::markdown(&path) && !raw.unwrap_or(false) {
            crate::parsers::txt::render_markdown(&content)?
        } else {
            content
        };
        let word_count = content.chars().count() as u32;
        Ok(ChapterContent {
            chapter_id: String::new(),
            title: String::new(),
            content,
            images: images.urls,
            word_count,
        })
    })
    .await
}

/// Dispatch chapter content reading without image embedding (search fast path)
fn read_chapter_content(path: &Path, format: &str, href: &str) -> Result<String, String> {
    match format {
        "epub" => EpubParser::read_chapter(path, href),
        "azw3" => Azw3Parser::read_chapter(path, href, None),
        "txt" => {
            let text = TxtParser::read_full_text(path)?;
            TxtParser::chapter_text(&text, href).map(str::to_owned)
        }
        _ => Err(format!("Unsupported format: {}", format)),
    }
}

#[derive(Debug, Deserialize)]
pub struct SearchChapter {
    pub id: String,
    pub href: String,
    pub title: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChapterMatch {
    pub chapter_id: String,
    pub chapter_title: String,
    pub snippet: String,
    pub count: usize,
}

#[derive(Debug, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SearchReport {
    matches: Vec<ChapterMatch>,
    skipped: usize,
    truncated: bool,
}

fn html_to_plain(html: &str) -> String {
    let document = scraper::Html::parse_fragment(html);
    let mut text = String::new();
    for node in document.tree.nodes() {
        if let Some(t) = node.value().as_text() {
            if !node.ancestors().any(|n| {
                n.value().as_element().is_some_and(|e| {
                    matches!(
                        e.name(),
                        "script" | "style" | "title" | "head" | "template" | "svg"
                    )
                })
            }) {
                text.push_str(t);
            }
        }
    }
    text
}

// Regex 返回原文的字节边界。只取匹配前后各 ctx 个字符，避免整章转成 Vec<char>。
fn build_snippet(text: &str, hit: regex::Match<'_>, ctx: usize) -> String {
    let start = text[..hit.start()]
        .char_indices()
        .rev()
        .nth(ctx.saturating_sub(1))
        .map_or(0, |(i, _)| i);
    let end = text[hit.end()..]
        .char_indices()
        .nth(ctx)
        .map_or(text.len(), |(i, _)| hit.end() + i);
    let mut s = text[start..end].to_owned();
    s = s.replace(['\n', '\r', '\t', '\u{00a0}'], " ");
    if start > 0 {
        s.insert_str(0, "…");
    }
    if end < text.len() {
        s.push('…');
    }
    s
}

use crate::parsers::{azw3::Azw3Book, txt};
use sqlx::{Row, SqlitePool};
use std::sync::atomic::{AtomicU64, Ordering};
static EPOCH: AtomicU64 = AtomicU64::new(0);

#[tauri::command]
pub fn begin_search() -> u64 {
    EPOCH.fetch_add(1, Ordering::SeqCst) + 1
}

fn active(epoch: u64) -> Result<(), String> {
    if epoch != 0 && epoch != EPOCH.load(Ordering::SeqCst) {
        return Err("已取消搜索".into());
    }
    Ok(())
}

#[tauri::command]
pub async fn search_book(
    library: tauri::State<'_, Library>,
    book_id: String,
    query: String,
    epoch: u64,
    raw: Option<bool>,
) -> Result<SearchReport, String> {
    active(epoch)?;
    let pool = library.pool()?;
    let (path, format): (String, String) =
        sqlx::query_as("SELECT file_path,format FROM books WHERE id=?")
            .bind(&book_id)
            .fetch_one(pool)
            .await
            .map_err(|e| e.to_string())?;
    let path = access::registered(&library, &path, &format).await?;
    let meta = path.metadata().map_err(|e| e.to_string())?;
    let stamp = format!("v1-{}-{:?}", meta.len(), meta.modified());
    let chapters =
        sqlx::query("SELECT id,title,href FROM chapters WHERE book_id=? ORDER BY play_order")
            .bind(&book_id)
            .fetch_all(pool)
            .await
            .map_err(|e| e.to_string())?
            .into_iter()
            .map(|r| SearchChapter {
                id: r.get(0),
                title: r.get(1),
                href: r.get(2),
            })
            .collect::<Vec<_>>();
    let raw = raw.unwrap_or(false);
    let q = query.trim();
    if q.is_empty() || q.len() > 4096 || chapters.len() > limits::CHAPTERS {
        return Err("搜索范围过大".into());
    }
    let pattern = pattern(q)?;
    if !raw {
        if let Ok(Some(report)) =
            cached(pool, &book_id, &stamp, q, &pattern, chapters.len(), epoch).await
        {
            return Ok(report);
        }
    }
    active(epoch)?;
    let (report, rows) = scan(path, format, pattern, chapters, epoch, raw).await?;
    active(epoch)?;
    if !raw && !rows.is_empty() && report.skipped == 0 {
        // 可选的全文索引写入失败时仍返回源文件结果。
        let _ = index(pool, &book_id, &stamp, rows, epoch).await;
    }
    Ok(report)
}

fn pattern(q: &str) -> Result<regex::Regex, String> {
    regex::RegexBuilder::new(&regex::escape(q))
        .case_insensitive(true)
        .build()
        .map_err(|e| e.to_string())
}

fn collect(report: &mut SearchReport, pattern: &regex::Regex, id: &str, title: &str, text: &str) {
    let mut hits = pattern.find_iter(text);
    if let Some(first) = hits.next() {
        if report.matches.len() >= 200 {
            report.truncated = true;
            return;
        }
        report.matches.push(ChapterMatch {
            chapter_id: id.into(),
            chapter_title: title.into(),
            snippet: build_snippet(text, first, 40),
            count: 1 + hits.count(),
        });
    }
}

async fn cached(
    pool: &SqlitePool,
    id: &str,
    stamp: &str,
    q: &str,
    re: &regex::Regex,
    count: usize,
    epoch: u64,
) -> sqlx::Result<Option<SearchReport>> {
    let size:i64=sqlx::query_scalar("SELECT count(*) FROM body_fts f JOIN chapters c ON c.id=f.cid WHERE f.bid=? AND f.stamp=? AND c.book_id=f.bid")
        .bind(id).bind(stamp).fetch_one(pool).await?;
    if size == 0 || size as usize != count {
        return Ok(None);
    }
    // 三元组索引可匹配连续中文，单字和双字在缓存正文上逐字查找。
    let mut sql="SELECT f.cid,c.title,f.body FROM body_fts f JOIN chapters c ON c.id=f.cid WHERE f.bid=? AND f.stamp=? AND c.book_id=f.bid".to_string();
    let use_fts = q.chars().count() >= 3;
    if use_fts {
        sql.push_str(" AND f.body MATCH ?");
    }
    sql.push_str(" ORDER BY c.play_order");
    let mut query = sqlx::query(&sql).bind(id).bind(stamp);
    if use_fts {
        query = query.bind(format!("\"{}\"", q.replace('"', "\"\"")));
    }
    let mut report = SearchReport::default();
    for r in query.fetch_all(pool).await? {
        if active(epoch).is_err() {
            return Ok(None);
        }
        collect(&mut report, re, r.get(0), r.get(1), r.get(2));
        if report.truncated {
            break;
        }
    }
    Ok(Some(report))
}

async fn index(
    pool: &SqlitePool,
    id: &str,
    stamp: &str,
    rows: Vec<(String, String)>,
    epoch: u64,
) -> sqlx::Result<()> {
    let mut tx = pool.begin().await?;
    sqlx::query("DELETE FROM body_fts WHERE bid=?")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    for (cid, text) in rows {
        if active(epoch).is_err() {
            return tx.rollback().await;
        }
        let r=sqlx::query("INSERT INTO body_fts(bid,cid,stamp,body) SELECT book_id,id,?,? FROM chapters WHERE id=? AND book_id=?")
            .bind(stamp).bind(text).bind(cid).bind(id).execute(&mut *tx).await?;
        if r.rows_affected() != 1 {
            return tx.rollback().await;
        }
    }
    tx.commit().await
}

async fn scan(
    path: std::path::PathBuf,
    format: String,
    pattern: regex::Regex,
    chapters: Vec<SearchChapter>,
    epoch: u64,
    raw: bool,
) -> Result<(SearchReport, Vec<(String, String)>), String> {
    access::blocking(move || {
        active(epoch)?;
        let text = if format == "txt" {
            Some(TxtParser::read_full_text(&path)?)
        } else {
            None
        };
        let mut azw = if format == "azw3" {
            Some(Azw3Book::load(&path)?)
        } else {
            None
        };
        let mut epub = if format == "epub" {
            Some(limits::archive(&path)?)
        } else {
            None
        };
        let mut report = SearchReport::default();
        let mut rows = Vec::new();
        let mut size = 0;
        for ch in chapters {
            active(epoch)?;
            let plain = if let Some(text) = &text {
                TxtParser::chapter_text(text, &ch.href).and_then(|s| {
                    if !raw && txt::markdown(&path) {
                        txt::render_markdown(s).map(|html| html_to_plain(&html))
                    } else {
                        Ok(s.to_owned())
                    }
                })
            } else {
                let html = if let Some(azw) = &mut azw {
                    azw.chapter(&path, &ch.href, None)
                } else if let Some(zip) = &mut epub {
                    EpubParser::read_entry_lenient(zip, &ch.href)
                } else {
                    return Err("格式错误".into());
                };
                html.and_then(|s| {
                    limits::check_render(&s, false)?;
                    Ok(html_to_plain(&s))
                })
            };
            let Ok(plain) = plain else {
                report.skipped += 1;
                continue;
            };
            collect(&mut report, &pattern, &ch.id, &ch.title, &plain);
            size += plain.len();
            if !raw && size <= limits::TEXT {
                rows.push((ch.id, plain));
            } else {
                rows.clear();
            }
            if size > 512 * limits::MIB {
                return Err("搜索正文总量超限".into());
            }
        }
        Ok((report, rows))
    })
    .await
}

fn embed_epub_images(
    path: &Path,
    href: &str,
    html: &str,
    images: &mut limits::Images,
) -> Result<String, String> {
    let mut archive = limits::archive(path)?;
    let href = href.split('#').next().unwrap_or(href);
    let names: std::collections::HashSet<String> =
        archive.file_names().map(str::to_owned).collect();
    // 将常见的 SVG 封面包装还原为书内图片，纯矢量图先在 Rust 光栅化。
    let svg = regex::Regex::new(r"(?is)<svg\b[^>]*>.*?</svg\s*>").unwrap();
    let image =
        regex::Regex::new(r#"(?is)<image\b[^>]*?\b(?:xlink:)?href\s*=\s*["']([^"'<>]+)["']"#)
            .unwrap();
    let mut expanded = String::with_capacity(html.len());
    let mut cursor = 0;
    for (i, m) in svg.find_iter(html).enumerate() {
        if i >= 128 {
            return Err("SVG 数量过多".into());
        }
        expanded.push_str(&html[cursor..m.start()]);
        let source = if let Some(cap) = image.captures(m.as_str()) {
            Some(cap[1].to_string())
        } else if let Ok(png) = limits::svg(m.as_str().as_bytes()) {
            Some(images.add(&png)?)
        } else {
            None
        };
        if let Some(src) = source {
            expanded.push_str(&format!(r#"<img src="{src}">"#));
        }
        cursor = m.end();
    }
    expanded.push_str(&html[cursor..]);
    images.rewrite(&expanded, |src| {
        if src.contains(':') || src.starts_with("//") {
            return Ok(None);
        }
        let src = src.split(['?', '#']).next().unwrap_or("");
        let ext = src.rsplit('.').next().unwrap_or("").to_ascii_lowercase();
        if !matches!(
            ext.as_str(),
            "jpg" | "jpeg" | "png" | "gif" | "webp" | "svg"
        ) {
            return Ok(None);
        }
        let key = crate::parsers::epub::normalize_epub_href(href, src);
        let name = if names.contains(&key) {
            &key
        } else {
            let base = key.rsplit('/').next().unwrap_or(&key);
            let mut hits = names.iter().filter(|n| {
                n.rsplit('/')
                    .next()
                    .is_some_and(|s| s.eq_ignore_ascii_case(base))
            });
            let Some(first) = hits.next() else {
                return Ok(None);
            };
            if hits.next().is_some() {
                return Ok(None);
            }
            first
        };
        let bytes = limits::entry(&mut archive, name, limits::IMAGE)?;
        if ext == "svg" {
            Ok(limits::svg(&bytes).ok())
        } else {
            Ok(Some(bytes))
        }
    })
}

fn normalize_path(path: &str) -> String {
    let mut parts: Vec<&str> = Vec::new();
    for seg in path.split('/') {
        match seg {
            ".." => {
                parts.pop();
            }
            "." | "" => {}
            s => parts.push(s),
        }
    }
    parts.join("/")
}

pub(super) fn extract_cover(path: &Path) -> Result<Option<String>, String> {
    match access::format(path)? {
        "azw3" => return Azw3Parser::extract_cover(path).map(Some),
        "epub" => {}
        _ => return Ok(None),
    }
    let mut archive = limits::archive(path)?;
    let opf_path = EpubParser::find_opf_path_static(&mut archive)?;
    let opf = String::from_utf8(limits::entry(&mut archive, &opf_path, limits::ENTRY)?)
        .map_err(|e| e.to_string())?;
    let Some(href) = find_cover_manual(&opf, &opf_path) else {
        return Ok(None);
    };
    let name = normalize_path(&href);
    if !archive.file_names().any(|n| n == name) {
        return Ok(None);
    }
    let bytes = limits::entry(&mut archive, &name, limits::IMAGE)?;
    if name.to_ascii_lowercase().ends_with(".svg") {
        return Ok(limits::svg(&bytes).and_then(|png| limits::cover(&png)).ok());
    }
    limits::cover(&bytes).map(Some)
}

fn find_cover_manual(opf: &str, opf_path: &str) -> Option<String> {
    use quick_xml::events::Event;
    use quick_xml::Reader;

    let mut reader = Reader::from_str(opf);
    reader.config_mut().trim_text(true);
    let mut cover_id: Option<String> = None;
    let mut items: Vec<(String, String, String)> = Vec::new();
    let mut in_manifest = false;
    let mut buf = Vec::new();

    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(ref e)) | Ok(Event::Empty(ref e)) => {
                let tag = std::str::from_utf8(e.name().as_ref())
                    .unwrap_or("")
                    .to_lowercase();
                if tag.ends_with("manifest") {
                    in_manifest = true;
                }
                let attrs: Vec<(String, String)> = e
                    .attributes()
                    .filter_map(|a| a.ok())
                    .map(|a| {
                        (
                            String::from_utf8_lossy(a.key.as_ref()).to_lowercase(),
                            String::from_utf8_lossy(&a.value).to_string(),
                        )
                    })
                    .collect();
                if tag.ends_with("meta") {
                    let n = attrs
                        .iter()
                        .find(|(k, _)| k.ends_with("name"))
                        .map(|(_, v)| v.as_str())
                        .unwrap_or("");
                    let c = attrs
                        .iter()
                        .find(|(k, _)| k.ends_with("content"))
                        .map(|(_, v)| v.clone())
                        .unwrap_or_default();
                    if n == "cover" {
                        cover_id = Some(c);
                    }
                }
                if in_manifest && tag.ends_with("item") {
                    let id = attrs
                        .iter()
                        .find(|(k, _)| k.ends_with("id"))
                        .map(|(_, v)| v.clone())
                        .unwrap_or_default();
                    let href = attrs
                        .iter()
                        .find(|(k, _)| k.ends_with("href"))
                        .map(|(_, v)| v.clone())
                        .unwrap_or_default();
                    let mt = attrs
                        .iter()
                        .find(|(k, _)| k == "media-type")
                        .map(|(_, v)| v.clone())
                        .unwrap_or_default();
                    items.push((id, href, mt));
                }
            }
            Ok(Event::End(ref e)) => {
                if std::str::from_utf8(e.name().as_ref())
                    .unwrap_or("")
                    .to_lowercase()
                    .ends_with("manifest")
                {
                    in_manifest = false;
                }
            }
            Ok(Event::Eof) | Err(_) => break,
            _ => {}
        }
        buf.clear();
    }

    // Resolve by cover id first, then by "cover" in item id
    let href = cover_id
        .as_deref()
        .and_then(|cid| items.iter().find(|(id, _, _)| id == cid))
        .map(|(_, h, _)| h.clone())
        .or_else(|| {
            items
                .iter()
                .find(|(id, _, mt)| id.to_lowercase().contains("cover") && mt.starts_with("image/"))
                .map(|(_, h, _)| h.clone())
        })?;

    Some(resolve_path(opf_path, &href))
}

fn resolve_path(base: &str, href: &str) -> String {
    if href.contains("://") {
        return href.to_string();
    }
    let dir = Path::new(base)
        .parent()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();
    if dir.is_empty() {
        href.to_string()
    } else {
        format!("{}/{}", dir, href).replace('\\', "/")
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn txt_search_preserves_literal_text_and_reports_invalid_ranges() {
        let path = std::env::temp_dir().join(format!("sunny-test-{}.txt", uuid::Uuid::new_v4()));
        let text = "中文 <a> & <A> 🌞";
        fs::write(&path, text).unwrap();
        let chapters = [1, text.len()]
            .into_iter()
            .map(|end| SearchChapter {
                id: end.to_string(),
                href: format!("offset:0:{}", end),
                title: "正文".to_string(),
            })
            .collect();
        let report = tauri::async_runtime::block_on(scan(
            path.clone(),
            "txt".into(),
            pattern("<a>").unwrap(),
            chapters,
            0,
            false,
        ));
        fs::remove_file(path).unwrap();
        let (report, _) = report.unwrap();
        assert_eq!(report.skipped, 1);
        assert!(!report.truncated);
        assert_eq!(report.matches.len(), 1);
        assert_eq!(report.matches[0].count, 2);
        assert_eq!(report.matches[0].snippet, text);
    }

    #[test]
    #[ignore = "设置 AZW3_TEST_FILE，单独测量真实长书的首次搜索"]
    fn measure_long_book() {
        let path = std::path::PathBuf::from(std::env::var_os("AZW3_TEST_FILE").unwrap());
        let book = Azw3Parser::parse(&path).unwrap();
        let chapters = book
            .chapters
            .into_iter()
            .map(|c| SearchChapter {
                id: c.id,
                title: c.title,
                href: c.href,
            })
            .collect::<Vec<_>>();
        let total = chapters.len();
        let start = std::time::Instant::now();
        let (report, _) = tauri::async_runtime::block_on(scan(
            path,
            "azw3".into(),
            pattern("天地").unwrap(),
            chapters,
            0,
            false,
        ))
        .unwrap();
        println!(
            "chapters={total}, matches={}, scan={:?}",
            report.matches.len(),
            start.elapsed()
        );
        assert_eq!(report.skipped, 0);
    }

    #[test]
    fn epub_image_resolution_and_svg_wrapper() {
        use std::io::Write;
        let path = std::env::temp_dir().join(format!("{}.epub", uuid::Uuid::new_v4()));
        let mut zip = zip::ZipWriter::new(fs::File::create(&path).unwrap());
        for (dir, size) in [("A", 4), ("B", 8)] {
            zip.start_file(
                format!("{dir}/图.SVG"),
                zip::write::SimpleFileOptions::default(),
            )
            .unwrap();
            write!(zip,r#"<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="8"><rect width="4" height="8"/></svg>"#).unwrap();
        }
        zip.finish().unwrap();
        let mut imgs = limits::Images::default();
        let html=embed_epub_images(&path,"Text/ch.xhtml",r#"<img src="../A/图.SVG"><svg><image xlink:href="../B/%E5%9B%BE.SVG"/></svg><img src="图.SVG">"#,&mut imgs).unwrap();
        assert_eq!(imgs.urls.len(), 2);
        assert_ne!(imgs.urls[0], imgs.urls[1]);
        assert!(html.contains("sunny-image-1"));
        fs::remove_file(path).unwrap();
    }

    #[test]
    fn html_inline_and_trigram_cache() {
        assert_eq!(
            html_to_plain("<p>桑<em>葚</em>阅读</p><script>hidden</script>"),
            "桑葚阅读"
        );
        tauri::async_runtime::block_on(async {
            let pool = sqlx::sqlite::SqlitePoolOptions::new()
                .max_connections(1)
                .connect("sqlite::memory:")
                .await
                .unwrap();
            crate::db::migrate(&mut *pool.acquire().await.unwrap(), |_| Ok(()))
                .await
                .unwrap();
            use sqlx::Executor;
            pool.execute("INSERT INTO books(id,title,file_path,format) VALUES('b','b','a.txt','txt');INSERT INTO chapters(id,book_id,title,href) VALUES('c','b','标题','a')").await.unwrap();
            index(
                &pool,
                "b",
                "v",
                vec![("c".into(), "桑葚阅读桑葚阅读".into())],
                0,
            )
            .await
            .unwrap();
            for q in ["桑", "桑葚", "桑葚阅读"] {
                let report = cached(&pool, "b", "v", q, &pattern(q).unwrap(), 1, 0)
                    .await
                    .unwrap()
                    .unwrap();
                assert_eq!(report.matches[0].count, 2);
            }
            assert!(cached(&pool, "b", "v2", "a", &pattern("a").unwrap(), 1, 0)
                .await
                .unwrap()
                .is_none());
            pool.execute("DELETE FROM books").await.unwrap();
            assert_eq!(
                sqlx::query_scalar::<_, i64>("SELECT count(*) FROM body_fts")
                    .fetch_one(&pool)
                    .await
                    .unwrap(),
                0
            );
        });
    }

    #[test]
    fn snippet_uses_original_unicode_boundaries() {
        let text = format!("{}中文[书]🌞完", "İ".repeat(100));
        let pattern = regex::Regex::new(&regex::escape("[书]")).unwrap();
        assert_eq!(
            build_snippet(&text, pattern.find(&text).unwrap(), 1),
            "…文[书]🌞…"
        );
    }
}
