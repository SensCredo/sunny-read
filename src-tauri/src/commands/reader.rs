use super::access;
use crate::models::ChapterContent;
use crate::parsers::azw3::Azw3Parser;
use crate::parsers::epub::EpubParser;
use crate::parsers::txt::TxtParser;
use crate::{db::Library, parsers::limits};
use serde::{Deserialize, Serialize};
use std::borrow::Cow;
use std::path::Path;

#[tauri::command]
pub async fn read_chapter(
    library: tauri::State<'_, Library>,
    file_path: String,
    format: String,
    href: String,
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

/// Strip HTML tags and decode common entities into plain text
fn html_to_plain(html: &str) -> String {
    let mut out = String::with_capacity(html.len());
    let mut chars = html.chars().peekable();
    let mut in_tag = false;
    while let Some(c) = chars.next() {
        if in_tag {
            if c == '>' {
                in_tag = false;
                out.push(' ');
            }
            continue;
        }
        match c {
            '<' => {
                in_tag = true;
                out.push(' ');
            }
            '&' => {
                let mut entity = String::new();
                let mut matched: Option<char> = None;
                for _ in 0..10 {
                    if let Some(&n) = chars.peek() {
                        if n.is_ascii_alphanumeric() || n == '#' {
                            entity.push(n);
                            chars.next();
                            if let Some(';') = chars.peek() {
                                matched = match entity.as_str() {
                                    "amp" => Some('&'),
                                    "lt" => Some('<'),
                                    "gt" => Some('>'),
                                    "quot" => Some('"'),
                                    "apos" => Some('\''),
                                    "nbsp" => Some('\u{00a0}'),
                                    _ => None,
                                };
                                chars.next();
                                break;
                            }
                        } else {
                            break;
                        }
                    } else {
                        break;
                    }
                }
                match matched {
                    Some(ch) => out.push(ch),
                    None => {
                        out.push('&');
                        out.push_str(&entity);
                    }
                }
            }
            _ => out.push(c),
        }
    }
    out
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

/// Full-book text search: iterates all chapters, returns one entry per
/// chapter containing the query with a plain-text snippet around the
/// first occurrence (frontend re-highlights all occurrences in snippet).
#[tauri::command]
pub async fn search_book(
    library: tauri::State<'_, Library>,
    file_path: String,
    format: String,
    query: String,
    chapters: Vec<SearchChapter>,
) -> Result<SearchReport, String> {
    let path = access::registered(&library, &file_path, &format).await?;
    search(path.to_string_lossy().into_owned(), format, query, chapters).await
}

async fn search(
    file_path: String,
    format: String,
    query: String,
    chapters: Vec<SearchChapter>,
) -> Result<SearchReport, String> {
    let q = query.trim().to_string();
    if q.is_empty() {
        return Ok(SearchReport::default());
    }
    if q.len() > 4096 || chapters.len() > limits::CHAPTERS {
        return Err("搜索范围过大".into());
    }
    access::blocking(move || {
        let path = Path::new(&file_path);
        let pattern = regex::RegexBuilder::new(&regex::escape(&q))
            .case_insensitive(true)
            .build()
            .map_err(|e| e.to_string())?;
        let text = if format == "txt" {
            Some(TxtParser::read_full_text(path)?)
        } else {
            None
        };
        let mut report = SearchReport::default();
        for (index, ch) in chapters.iter().enumerate() {
            // TXT 只解码一次，并保留原文中的尖括号和实体字符。
            let plain: Result<Cow<'_, str>, String> = if let Some(text) = text.as_deref() {
                TxtParser::chapter_text(text, &ch.href).map(Cow::Borrowed)
            } else {
                read_chapter_content(path, &format, &ch.href)
                    .map(|html| Cow::Owned(html_to_plain(&html)))
            };
            let Ok(plain) = plain else {
                report.skipped += 1;
                continue;
            };
            let mut matches = pattern.find_iter(&plain);
            let Some(first) = matches.next() else {
                continue;
            };
            let snippet = build_snippet(&plain, first, 40);
            report.matches.push(ChapterMatch {
                chapter_id: ch.id.clone(),
                chapter_title: ch.title.clone(),
                snippet,
                count: 1 + matches.count(),
            });
            if report.matches.len() >= 200 {
                report.truncated = index + 1 < chapters.len();
                break;
            }
        }
        Ok(report)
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
    let dir = href.rfind('/').map(|i| &href[..=i]).unwrap_or("");
    let names: std::collections::HashSet<String> =
        archive.file_names().map(str::to_owned).collect();
    images.rewrite(html, |src| {
        if src.contains(':') || src.starts_with("//") {
            return Ok(None);
        }
        let src = src.split(['?', '#']).next().unwrap_or("");
        let ext = src.rsplit('.').next().unwrap_or("").to_ascii_lowercase();
        if !matches!(ext.as_str(), "jpg" | "jpeg" | "png" | "gif" | "webp") {
            return Ok(None);
        }
        let key = if src.starts_with('/') {
            normalize_path(src)
        } else {
            normalize_path(&format!("{dir}{src}"))
        };
        let name = if names.contains(&key) {
            &key
        } else {
            let base = src.rsplit('/').next().unwrap_or(src);
            let mut hits = names.iter().filter(|n| n.rsplit('/').next() == Some(base));
            let Some(first) = hits.next() else {
                return Ok(None);
            };
            if hits.next().is_some() {
                return Ok(None);
            }
            first
        };
        limits::entry(&mut archive, name, limits::IMAGE).map(Some)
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
    if !archive.file_names().any(|n| n == name) || name.to_ascii_lowercase().ends_with(".svg") {
        return Ok(None);
    }
    let bytes = limits::entry(&mut archive, &name, limits::IMAGE)?;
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
        let report = tauri::async_runtime::block_on(search(
            path.to_string_lossy().into_owned(),
            "txt".into(),
            "<a>".into(),
            chapters,
        ));
        fs::remove_file(path).unwrap();
        let report = report.unwrap();
        assert_eq!(report.skipped, 1);
        assert!(!report.truncated);
        assert_eq!(report.matches.len(), 1);
        assert_eq!(report.matches[0].count, 2);
        assert_eq!(report.matches[0].snippet, text);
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
