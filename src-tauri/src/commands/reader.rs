use std::fs;
use std::io::Read;
use std::path::Path;
use base64::{Engine, engine::general_purpose::STANDARD as B64};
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
    let content = match format.as_str() {
        "epub" => {
            let html = EpubParser::read_chapter(path, &href)?;
            embed_epub_images(path, &href, &html)
        }
        "azw3" => Azw3Parser::read_chapter(path, &href)?,
        "txt" => {
            let parts: Vec<&str> = href.split(':').collect();
            if parts.len() == 3 && parts[0] == "offset" {
                let start: usize = parts[1].parse().unwrap_or(0);
                let end: usize = parts[2].parse().unwrap_or(0);
                TxtParser::read_chapter(path, start, end)?
            } else {
                TxtParser::read_full_text(path)?
            }
        }
        _ => return Err(format!("Unsupported format: {}", format)),
    };
    let word_count = content.chars().count() as u32;
    Ok(ChapterContent { chapter_id: String::new(), title: String::new(), content, word_count })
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
