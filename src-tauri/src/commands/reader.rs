use std::fs;
use std::io::Read;
use std::path::Path;
use base64::{Engine, engine::general_purpose::STANDARD as B64};
use serde::{Deserialize, Serialize};
use crate::models::ChapterContent;
use crate::parsers::azw3::Azw3Parser;
use crate::parsers::epub::EpubParser;
use crate::parsers::txt::TxtParser;

#[tauri::command]
pub async fn read_chapter(
    file_path: String,
    format: String,
    href: String,
) -> Result<ChapterContent, String> {
    let path = Path::new(&file_path);
    // 阅读展示时把 EPUB 内的图片内嵌为 base64，搜索路径则跳过以提速
    let content = match format.as_str() {
        "epub" => {
            let html = read_chapter_content(path, &format, &href)?;
            embed_epub_images(path, &href, &html)
        }
        _ => read_chapter_content(path, &format, &href)?,
    };
    let word_count = content.chars().count() as u32;
    Ok(ChapterContent { chapter_id: String::new(), title: String::new(), content, word_count })
}

/// Dispatch chapter content reading without image embedding (search fast path)
fn read_chapter_content(path: &Path, format: &str, href: &str) -> Result<String, String> {
    match format {
        "epub" => EpubParser::read_chapter(path, href),
        "azw3" => Azw3Parser::read_chapter(path, href),
        "txt" => {
            let parts: Vec<&str> = href.split(':').collect();
            if parts.len() == 3 && parts[0] == "offset" {
                let start: usize = parts[1].parse().unwrap_or(0);
                let end: usize = parts[2].parse().unwrap_or(0);
                TxtParser::read_chapter(path, start, end)
            } else {
                TxtParser::read_full_text(path)
            }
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

/// Find all case-insensitive match positions as CHAR indices in `text`
fn find_all_case_insensitive(text: &str, query: &str) -> Vec<usize> {
    let lower: Vec<char> = text.to_lowercase().chars().collect();
    let pat: Vec<char> = query.to_lowercase().chars().collect();
    let mut positions = Vec::new();
    if pat.is_empty() || lower.len() < pat.len() {
        return positions;
    }
    let mut i = 0;
    while i + pat.len() <= lower.len() {
        if lower[i..i + pat.len()] == pat[..] {
            positions.push(i);
            i += pat.len();
        } else {
            i += 1;
        }
    }
    positions
}

/// Build a plain-text snippet around the first match, on char boundaries
fn build_snippet(text: &str, match_char_idx: usize, query_chars: usize, ctx: usize) -> String {
    let chars: Vec<char> = text.chars().collect();
    let start = match_char_idx.saturating_sub(ctx);
    let end = (match_char_idx + query_chars + ctx).min(chars.len());
    let mut s: String = chars[start..end].iter().collect();
    s = s.replace(['\n', '\r', '\t', '\u{00a0}'], " ");
    if start > 0 {
        s.insert_str(0, "…");
    }
    if end < chars.len() {
        s.push('…');
    }
    s
}

/// Full-book text search: iterates all chapters, returns one entry per
/// chapter containing the query with a plain-text snippet around the
/// first occurrence (frontend re-highlights all occurrences in snippet).
#[tauri::command]
pub async fn search_book(
    file_path: String,
    format: String,
    query: String,
    chapters: Vec<SearchChapter>,
) -> Result<Vec<ChapterMatch>, String> {
    let q = query.trim().to_string();
    if q.is_empty() {
        return Ok(Vec::new());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let path = Path::new(&file_path);
        let q_chars = q.chars().count();
        let mut results = Vec::new();
        for ch in &chapters {
            let plain = match read_chapter_content(path, &format, &ch.href) {
                Ok(html) => html_to_plain(&html),
                Err(_) => continue,
            };
            let positions = find_all_case_insensitive(&plain, &q);
            if positions.is_empty() {
                continue;
            }
            let snippet = build_snippet(&plain, positions[0], q_chars, 40);
            results.push(ChapterMatch {
                chapter_id: ch.id.clone(),
                chapter_title: ch.title.clone(),
                snippet,
                count: positions.len(),
            });
            if results.len() >= 200 {
                break;
            }
        }
        Ok(results)
    })
    .await
    .map_err(|e| format!("Search task failed: {}", e))?
}

/// Replace relative img src attributes in EPUB HTML with base64 data URLs
fn embed_epub_images(epub_path: &Path, chapter_href: &str, html: &str) -> String {
    let file = match fs::File::open(epub_path) {
        Ok(f) => f,
        Err(_) => return html.to_string(),
    };
    let mut archive = match zip::ZipArchive::new(file) {
        Ok(a) => a,
        Err(_) => return html.to_string(),
    };

    let chapter_dir = chapter_href.rfind('/').map(|i| &chapter_href[..=i]).unwrap_or("");

    let all_names: Vec<String> = (0..archive.len())
        .filter_map(|i| archive.by_index(i).ok().map(|e| e.name().to_string()))
        .collect();

    // Work on &str positions to preserve UTF-8
    let mut result = String::with_capacity(html.len() * 2);
    let mut pos = 0;

    while pos < html.len() {
        // Find next src=" or src='
        let (found_pos, quote_char) = {
            let dq = html[pos..].find("src=\"").map(|p| (pos + p, '"'));
            let sq = html[pos..].find("src='").map(|p| (pos + p, '\''));
            match (dq, sq) {
                (Some(a), Some(b)) => if a.0 <= b.0 { a } else { b },
                (Some(a), None) => a,
                (None, Some(b)) => b,
                (None, None) => break,
            }
        };

        // Copy everything up to the src attribute
        let marker_len = 5; // len of src="  or src='
        result.push_str(&html[pos..found_pos + marker_len]);

        let val_start = found_pos + marker_len;
        if let Some(val_end_rel) = html[val_start..].find(quote_char) {
            let val_end = val_start + val_end_rel;
            let src = &html[val_start..val_end];

            let is_image = src.ends_with(".jpg") || src.ends_with(".jpeg")
                || src.ends_with(".png") || src.ends_with(".gif")
                || src.ends_with(".webp") || src.ends_with(".svg");

            if is_image && !src.starts_with("data:") && !src.starts_with("http") {
                let resolved = if src.starts_with('/') {
                    src.trim_start_matches('/').to_string()
                } else {
                    format!("{}{}", chapter_dir, src)
                };
                let normalized = normalize_path(&resolved);
                let base = src.rsplit('/').next().unwrap_or(src);
                let zip_name = all_names.iter()
                    .find(|n| *n == &normalized || n.ends_with(&normalized) || n.ends_with(base))
                    .cloned();

                if let Some(name) = zip_name {
                    if let Ok(mut entry) = archive.by_name(&name) {
                        let mut img_bytes = Vec::new();
                        if entry.read_to_end(&mut img_bytes).is_ok() {
                            let mime = mime_type(&name);
                            let b64 = B64.encode(&img_bytes);
                            result.push_str(&format!("data:{};base64,{}", mime, b64));
                            result.push(quote_char);
                            pos = val_end + 1;
                            continue;
                        }
                    }
                }
            }
            // No replacement — write original value
            result.push_str(src);
            result.push(quote_char);
            pos = val_end + 1;
        } else {
            pos = val_start;
        }
    }

    // Append remaining
    result.push_str(&html[pos..]);
    result
}

fn normalize_path(path: &str) -> String {
    let mut parts: Vec<&str> = Vec::new();
    for seg in path.split('/') {
        match seg {
            ".." => { parts.pop(); }
            "." | "" => {}
            s => parts.push(s),
        }
    }
    parts.join("/")
}

#[tauri::command]
pub async fn extract_cover(file_path: String) -> Result<String, String> {
    let path = Path::new(&file_path);
    let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
    if ext == "azw3" {
        return Azw3Parser::extract_cover(path);
    }
    if ext != "epub" {
        return Ok(String::new());
    }

    let file = fs::File::open(path).map_err(|e| format!("Cannot open: {}", e))?;
    let mut archive = zip::ZipArchive::new(file).map_err(|e| format!("Invalid EPUB: {}", e))?;

    let opf_path = EpubParser::find_opf_path_static(&mut archive)?;
    let opf_content = read_zip_entry(&mut archive, &opf_path)?;
    let cover_href = find_cover_manual(&opf_content, &opf_path)
        .ok_or_else(|| "No cover found".to_string())?;

    // Collect all entry names first to avoid borrow conflicts
    let names: Vec<String> = (0..archive.len())
        .filter_map(|i| archive.by_index(i).ok().map(|e| e.name().to_string()))
        .collect();

    let entry_name = if names.contains(&cover_href) {
        cover_href.clone()
    } else {
        let base = cover_href.rsplit('/').next().unwrap_or(&cover_href);
        names.into_iter().find(|n| n.ends_with(base))
            .ok_or_else(|| format!("Cover image not found: {}", cover_href))?
    };

    let mut bytes = Vec::new();
    archive.by_name(&entry_name)
        .map_err(|_| format!("Cannot open entry: {}", entry_name))?
        .read_to_end(&mut bytes)
        .map_err(|e| format!("Read cover: {}", e))?;

    let mime = mime_type(&entry_name);
    let b64 = B64.encode(&bytes);
    Ok(format!("data:{};base64,{}", mime, b64))
}

fn find_cover_manual(opf: &str, opf_path: &str) -> Option<String> {
    use quick_xml::Reader;
    use quick_xml::events::Event;

    let mut reader = Reader::from_str(opf);
    reader.config_mut().trim_text(true);
    let mut cover_id: Option<String> = None;
    let mut items: Vec<(String, String, String)> = Vec::new();
    let mut in_manifest = false;
    let mut buf = Vec::new();

    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(ref e)) | Ok(Event::Empty(ref e)) => {
                let tag = std::str::from_utf8(e.name().as_ref()).unwrap_or("").to_lowercase();
                if tag.ends_with("manifest") { in_manifest = true; }
                let attrs: Vec<(String, String)> = e.attributes()
                    .filter_map(|a| a.ok())
                    .map(|a| (
                        String::from_utf8_lossy(a.key.as_ref()).to_lowercase(),
                        String::from_utf8_lossy(&a.value).to_string(),
                    ))
                    .collect();
                if tag.ends_with("meta") {
                    let n = attrs.iter().find(|(k,_)| k.ends_with("name")).map(|(_,v)| v.as_str()).unwrap_or("");
                    let c = attrs.iter().find(|(k,_)| k.ends_with("content")).map(|(_,v)| v.clone()).unwrap_or_default();
                    if n == "cover" { cover_id = Some(c); }
                }
                if in_manifest && tag.ends_with("item") {
                    let id = attrs.iter().find(|(k,_)| k.ends_with("id")).map(|(_,v)| v.clone()).unwrap_or_default();
                    let href = attrs.iter().find(|(k,_)| k.ends_with("href")).map(|(_,v)| v.clone()).unwrap_or_default();
                    let mt = attrs.iter().find(|(k,_)| k == "media-type").map(|(_,v)| v.clone()).unwrap_or_default();
                    items.push((id, href, mt));
                }
            }
            Ok(Event::End(ref e)) => {
                if std::str::from_utf8(e.name().as_ref()).unwrap_or("").to_lowercase().ends_with("manifest") {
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
        .and_then(|cid| items.iter().find(|(id,_,_)| id == cid))
        .map(|(_,h,_)| h.clone())
        .or_else(|| {
            items.iter()
                .find(|(id,_,mt)| id.to_lowercase().contains("cover") && mt.starts_with("image/"))
                .map(|(_,h,_)| h.clone())
        })?;

    Some(resolve_path(opf_path, &href))
}

fn read_zip_entry(archive: &mut zip::ZipArchive<fs::File>, name: &str) -> Result<String, String> {
    let mut f = archive.by_name(name).map_err(|_| format!("Entry not found: {}", name))?;
    let mut s = String::new();
    f.read_to_string(&mut s).map_err(|e| format!("Read {}: {}", name, e))?;
    Ok(s)
}

fn resolve_path(base: &str, href: &str) -> String {
    if href.contains("://") { return href.to_string(); }
    let dir = Path::new(base).parent().map(|p| p.to_string_lossy().to_string()).unwrap_or_default();
    if dir.is_empty() { href.to_string() } else { format!("{}/{}", dir, href).replace('\\', "/") }
}

fn mime_type(path: &str) -> &'static str {
    match path.rsplit('.').next().unwrap_or("").to_lowercase().as_str() {
        "jpg" | "jpeg" => "image/jpeg",
        "png" => "image/png",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        _ => "image/jpeg",
    }
}
