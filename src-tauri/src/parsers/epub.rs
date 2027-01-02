use std::collections::HashMap;
use std::fs;
use super::limits;
use std::path::Path;
use zip::ZipArchive;
use quick_xml::Reader;
use quick_xml::events::Event;
use uuid::Uuid;

use crate::models::{BookMetadata, ChapterInfo};

pub struct EpubParser;

impl EpubParser {
    pub fn parse(file_path: &Path) -> Result<BookMetadata, String> {
        let mut archive = limits::archive(file_path)?;

        for i in 0..archive.len() {
            let item = archive.by_index_raw(i).map_err(|e| format!("EPUB 条目损坏：{e}"))?;
            if item.size() > limits::ENTRY as u64 { return Err("EPUB 单个条目超过 16 MiB 上限".into()); }
        }
        let opf_path = Self::find_opf_path(&mut archive)?;
        let opf_content = Self::read_zip_entry(&mut archive, &opf_path)?;

        // Parse OPF manually (quick-xml serde doesn't handle namespaces like dc:identifier)
        let (title, author, description, publisher, isbn, language, cover_href, spine_refs, manifest_items, spine_toc) =
            Self::parse_opf_manual(&opf_content)?;

        if spine_refs.len() > limits::CHAPTERS || manifest_items.len() > 30_000 {
            return Err("EPUB 目录或资源数量超限".into());
        }
        let file_size = fs::metadata(file_path).map(|m| m.len()).unwrap_or(0);

        // Build chapter list from the spine; titles: EPUB3 nav -> EPUB2 NCX -> chapter heading -> "Chapter N"
        let toc_entries = Self::load_toc_entries(&mut archive, &opf_path, &manifest_items, spine_toc.as_deref());
        let mut by_path: HashMap<String, (String, u32)> = HashMap::new();
        let mut by_base: HashMap<String, (String, u32)> = HashMap::new();
        let mut base_count: HashMap<String, usize> = HashMap::new();
        for (path, label, level) in &toc_entries {
            if by_path.contains_key(path) {
                continue;
            }
            by_path.insert(path.clone(), (label.clone(), *level));
            let base = path.rsplit('/').next().unwrap_or(path).to_string();
            *base_count.entry(base.clone()).or_insert(0) += 1;
            by_base.entry(base).or_insert((label.clone(), *level));
        }

        let mut chapters: Vec<ChapterInfo> = Vec::new();
        let mut stack: Vec<(u32, String)> = Vec::new();
        let manifest: HashMap<_, _> = manifest_items.iter().map(|m| (m.id.as_str(), m)).collect();
        let mut heading_cache = HashMap::new();
        let mut directory_bytes = 0usize;
        for (i, idref) in spine_refs.iter().enumerate() {
            let Some(item) = manifest.get(idref.as_str()) else { continue };
            let norm_href = normalize_epub_href(&opf_path, &item.href);
            if norm_href.is_empty() || norm_href.len() > 4096 || item.href.len() > 4096 {
                return Err("EPUB 章节路径为空或过长".into());
            }
            let base = norm_href.rsplit('/').next().unwrap_or(&norm_href).to_string();
            let (title, level) = by_path
                .get(&norm_href)
                .cloned()
                .or_else(|| {
                    if base_count.get(&base) == Some(&1) {
                        by_base.get(&base).cloned()
                    } else {
                        None
                    }
                })
                .or_else(|| {
                    heading_cache.entry(norm_href.clone()).or_insert_with(|| {
                        Self::read_entry_lenient(&mut archive, &norm_href)
                            .ok()
                            .and_then(|html| extract_xhtml_heading(&html))
                            .map(|t| (t, 0u32))
                    }).clone()
                })
                .unwrap_or_else(|| (format!("Chapter {}", i + 1), 0u32));

            directory_bytes += title.len() + norm_href.len();
            if directory_bytes > limits::ENTRY || level > 128 {
                return Err("EPUB 目录过大或层级过深".into());
            }
            let id = Uuid::new_v4().to_string();
            while stack.last().map_or(false, |(l, _)| *l >= level) {
                stack.pop();
            }
            let parent_id = stack.last().map(|(_, pid)| pid.clone());
            stack.push((level, id.clone()));
            chapters.push(ChapterInfo {
                id,
                title,
                level,
                href: norm_href,
                play_order: (chapters.len() + 1) as u32,
                parent_id,
            });
        }

        Ok(BookMetadata {
            title,
            author,
            cover_path: cover_href.map(|h| format_relative_path(&opf_path, &h)),
            format: "epub".to_string(),
            file_size,
            description,
            publisher,
            isbn,
            language,
            page_count: chapters.len() as u32,
            chapters,
        })
    }

    fn parse_opf_manual(xml: &str) -> Result<
        (String, String, String, String, String, String, Option<String>, Vec<String>, Vec<ManifestItemRaw>, Option<String>),
        String
    > {
        let mut reader = Reader::from_str(xml);
        reader.config_mut().trim_text(true);

        let mut title = String::new();
        let mut author = String::new();
        let mut description = String::new();
        let mut publisher = String::new();
        let mut isbn = String::new();
        let mut language = String::new();
        let mut cover_href: Option<String> = None;
        let mut spine_refs: Vec<String> = Vec::new();
        let mut manifest_items: Vec<ManifestItemRaw> = Vec::new();
        let mut spine_toc: Option<String> = None;

        let mut in_metadata = false;
        let mut in_manifest = false;
        let mut in_spine = false;
        let mut current_tag = String::new();
        let mut current_attrs: Vec<(String, String)> = Vec::new();
        let mut cover_id: Option<String> = None;

        let mut buf = Vec::new();

        loop {
            match reader.read_event_into(&mut buf) {
                Ok(Event::Start(ref e)) => {
                    let name = String::from_utf8_lossy(e.name().as_ref()).to_string();
                    current_tag = name.clone();
                    current_attrs = e.attributes()
                        .filter_map(|a| a.ok())
                        .map(|a| (
                            String::from_utf8_lossy(a.key.as_ref()).to_string(),
                            String::from_utf8_lossy(&a.value).to_string(),
                        ))
                        .collect();

                    if name.ends_with("metadata") { in_metadata = true; }
                    if name.ends_with("manifest") { in_manifest = true; in_metadata = false; }
                    if name.ends_with("spine") {
                        in_spine = true;
                        in_manifest = false;
                        spine_toc = current_attrs.iter().find(|(k,_)| k == "toc").map(|(_,v)| v.clone());
                    }

                    // Manifest items
                    if in_manifest && name.ends_with("item") {
                        let id = current_attrs.iter().find(|(k,_)| k.ends_with("id")).map(|(_,v)| v.clone()).unwrap_or_default();
                        let href = current_attrs.iter().find(|(k,_)| k.ends_with("href")).map(|(_,v)| v.clone()).unwrap_or_default();
                        let media = current_attrs.iter().find(|(k,_)| k == "media-type").map(|(_,v)| v.clone()).unwrap_or_default();
                        let properties = current_attrs.iter().find(|(k,_)| k == "properties").map(|(_,v)| v.clone()).unwrap_or_default();
                        manifest_items.push(ManifestItemRaw { id, href, media_type: media, properties });
                    }

                    // Spine itemrefs
                    if in_spine && name.ends_with("itemref") {
                        if let Some(idref) = current_attrs.iter().find(|(k,_)| k.ends_with("idref")).map(|(_,v)| v.clone()) {
                            spine_refs.push(idref);
                        }
                    }
                }
                Ok(Event::Text(ref e)) => {
                    let text = String::from_utf8_lossy(e.as_ref()).to_string();
                    if in_metadata {
                        match current_tag.as_str() {
                            t if t.ends_with("title") && title.is_empty() => title = text,
                            t if t.ends_with("creator") && author.is_empty() => {
                                author = text;
                                // Check for role attribute
                                if let Some(role) = current_attrs.iter().find(|(k,_)| k.ends_with("role")).map(|(_,v)| v.clone()) {
                                    if role != "aut" && !author.is_empty() {
                                        // Keep first creator with role=aut, or first creator
                                    }
                                }
                            },
                            t if t.ends_with("description") && description.is_empty() => description = text,
                            t if t.ends_with("publisher") && publisher.is_empty() => publisher = text,
                            t if t.ends_with("identifier") => {
                                let scheme = current_attrs.iter().find(|(k,_)| k.ends_with("scheme")).map(|(_,v)| v.clone());
                                let id_attr = current_attrs.iter().find(|(k,_)| k.ends_with("id")).map(|(_,v)| v.clone());
                                if scheme.as_deref() == Some("ISBN") || id_attr.as_deref() == Some("ISBN") {
                                    isbn = text;
                                }
                            },
                            t if t.ends_with("language") && language.is_empty() => language = text,
                            _ => {}
                        }
                    }
                }
                Ok(Event::Empty(ref e)) => {
                    let name = String::from_utf8_lossy(e.name().as_ref()).to_string();
                    let attrs: Vec<(String, String)> = e.attributes()
                        .filter_map(|a| a.ok())
                        .map(|a| (
                            String::from_utf8_lossy(a.key.as_ref()).to_string(),
                            String::from_utf8_lossy(&a.value).to_string(),
                        ))
                        .collect();

                    // Meta element for cover
                    if in_metadata && name.ends_with("meta") {
                        let meta_name = attrs.iter().find(|(k,_)| k.ends_with("name")).map(|(_,v)| v.clone()).unwrap_or_default();
                        let content = attrs.iter().find(|(k,_)| k.ends_with("content")).map(|(_,v)| v.clone()).unwrap_or_default();
                        if meta_name == "cover" {
                            cover_id = Some(content);
                        }
                    }

                    // Manifest items (empty elements)
                    if in_manifest && name.ends_with("item") {
                        let id = attrs.iter().find(|(k,_)| k.ends_with("id")).map(|(_,v)| v.clone()).unwrap_or_default();
                        let href = attrs.iter().find(|(k,_)| k.ends_with("href")).map(|(_,v)| v.clone()).unwrap_or_default();
                        let media = attrs.iter().find(|(k,_)| k == "media-type").map(|(_,v)| v.clone()).unwrap_or_default();
                        let properties = attrs.iter().find(|(k,_)| k == "properties").map(|(_,v)| v.clone()).unwrap_or_default();
                        manifest_items.push(ManifestItemRaw { id, href, media_type: media, properties });
                    }

                    // Spine itemrefs
                    if in_spine && name.ends_with("itemref") {
                        if let Some(idref) = attrs.iter().find(|(k,_)| k.ends_with("idref")).map(|(_,v)| v.clone()) {
                            spine_refs.push(idref);
                        }
                    }
                }
                Ok(Event::End(_)) => {
                    current_tag.clear();
                    current_attrs.clear();
                }
                Ok(Event::Eof) => break,
                Err(e) => return Err(format!("XML parse error: {}", e)),
                _ => {}
            }
            buf.clear();
        }

        // Resolve cover href from cover_id
        if let Some(cid) = cover_id {
            cover_href = manifest_items.iter()
                .find(|m| m.id == cid)
                .map(|m| m.href.clone());
        }
        // Fallback: find any cover image
        if cover_href.is_none() {
            cover_href = manifest_items.iter()
                .find(|m| m.id.to_lowercase().contains("cover") && m.media_type.starts_with("image/"))
                .map(|m| m.href.clone());
        }

        // Try to get author from first creator with role=aut
        // (we accept the first creator found; re-scan would be needed for proper role support)
        if author.is_empty() {
            // Quick re-scan for role=aut creators
            let mut r2 = Reader::from_str(xml);
            r2.config_mut().trim_text(true);
            let mut buf2 = Vec::new();
            let mut in_creator = false;
            let mut creator_role: Option<String> = None;
            loop {
                match r2.read_event_into(&mut buf2) {
                    Ok(Event::Start(ref e)) => {
                        let name = String::from_utf8_lossy(e.name().as_ref()).to_string();
                        if name.ends_with("creator") {
                            in_creator = true;
                            creator_role = e.attributes().filter_map(|a| a.ok())
                                .find(|a| {
                                    let key = String::from_utf8_lossy(a.key.as_ref());
                                    key.ends_with("role")
                                })
                                .map(|a| String::from_utf8_lossy(&a.value).to_string());
                        }
                    }
                    Ok(Event::Text(ref e)) => {
                        if in_creator && creator_role.as_deref() == Some("aut") {
                            author = String::from_utf8_lossy(e.as_ref()).to_string();
                            break;
                        }
                    }
                    Ok(Event::End(ref e)) => {
                        let name = String::from_utf8_lossy(e.name().as_ref()).to_string();
                        if name.ends_with("creator") { in_creator = false; creator_role = None; }
                    }
                    Ok(Event::Eof) => break,
                    Err(_) => break,
                    _ => {}
                }
                buf2.clear();
            }
        }

        Ok((title, author, description, publisher, isbn, language, cover_href, spine_refs, manifest_items, spine_toc))
    }

    pub fn read_chapter(file_path: &Path, href: &str) -> Result<String, String> {
        let mut archive = limits::archive(file_path)?;

        Self::read_entry_lenient(&mut archive, href)
    }

    /// Exact name -> without #fragment -> percent-decoded -> suffix match.
    pub(crate) fn read_entry_lenient(archive: &mut ZipArchive<fs::File>, name: &str) -> Result<String, String> {
        let clean = name.split('#').next().unwrap_or(name);
        Self::read_zip_entry(archive, name)
            .or_else(|_| Self::read_zip_entry(archive, clean))
            .or_else(|_| Self::read_zip_entry(archive, &percent_decode(clean)))
            .or_else(|_| Self::read_zip_entry_by_suffix(archive, clean))
    }

    /// TOC entries (normalized file path, label, level): EPUB3 nav first, then EPUB2 NCX.
    fn load_toc_entries(
        archive: &mut ZipArchive<fs::File>,
        opf_path: &str,
        items: &[ManifestItemRaw],
        spine_toc: Option<&str>,
    ) -> Vec<(String, String, u32)> {
        let mut entries: Vec<(String, String, u32)> = Vec::new();

        if let Some(nav) = items.iter().find(|m| m.properties.split_whitespace().any(|p| p == "nav")) {
            let nav_path = normalize_epub_href(opf_path, &nav.href);
            if let Ok(xml) = Self::read_entry_lenient(archive, &nav_path) {
                entries.extend(parse_nav_toc(&xml, &nav_path));
            }
        }

        let ncx = spine_toc
            .and_then(|id| items.iter().find(|m| m.id == id))
            .or_else(|| items.iter().find(|m| m.media_type == "application/x-dtbncx+xml"))
            .or_else(|| items.iter().find(|m| m.href.to_lowercase().ends_with(".ncx")));
        if let Some(ncx) = ncx {
            let ncx_path = normalize_epub_href(opf_path, &ncx.href);
            if let Ok(xml) = Self::read_entry_lenient(archive, &ncx_path) {
                entries.extend(parse_ncx_toc(&xml, &ncx_path));
            }
        }
        entries
    }

    pub fn find_opf_path_static(archive: &mut ZipArchive<fs::File>) -> Result<String, String> {
        let container_xml = Self::read_zip_entry(archive, "META-INF/container.xml")
            .map_err(|_| "Missing META-INF/container.xml".to_string())?;

        // Simple string search for rootfile full-path
        for line in container_xml.lines() {
            if let Some(start) = line.find("full-path=\"") {
                let after = &line[start + 11..]; // skip 'full-path="'
                if let Some(end) = after.find('"') {
                    return Ok(after[..end].to_string());
                }
            }
        }

        Err("No rootfile found in container.xml".to_string())
    }

    fn find_opf_path(archive: &mut ZipArchive<fs::File>) -> Result<String, String> {
        Self::find_opf_path_static(archive)
    }

    fn read_zip_entry(archive: &mut ZipArchive<fs::File>, name: &str) -> Result<String, String> {
        String::from_utf8(limits::entry(archive, name, limits::ENTRY)?)
            .map_err(|_| format!("EPUB 条目不是有效的 UTF-8 文本：{name}"))
    }

    fn read_zip_entry_by_suffix(archive: &mut ZipArchive<fs::File>, suffix: &str) -> Result<String, String> {
        let base = suffix.rsplit('/').next().unwrap_or("");
        let matched_name = {
            let mut candidates = archive.file_names().filter(|n| n.rsplit('/').next() == Some(base));
            let first = candidates.next().map(str::to_owned);
            if candidates.next().is_some() { return Err("同名资源无法确定路径".into()); }
            first
        };
        match matched_name {
            Some(name) => Self::read_zip_entry(archive, &name),
            None => Err(format!("No entry matching: {}", suffix)),
        }
    }
}

struct ManifestItemRaw {
    id: String,
    href: String,
    media_type: String,
    properties: String,
}

fn format_relative_path(base: &str, href: &str) -> String {
    if href.contains("://") { return href.to_string(); }
    let base_dir = std::path::Path::new(base)
        .parent()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();
    if base_dir.is_empty() { href.to_string() }
    else { format!("{}/{}", base_dir, href).replace('\\', "/") }
}

// ---------------------------------------------------------------------------
// TOC helpers (EPUB3 nav / EPUB2 NCX / heading fallback)
// ---------------------------------------------------------------------------

/// Decode `%XX` sequences (UTF-8); invalid sequences are kept verbatim.
fn percent_decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out: Vec<u8> = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let hex = std::str::from_utf8(&bytes[i + 1..i + 3])
                .ok()
                .and_then(|h| u8::from_str_radix(h, 16).ok());
            if let Some(b) = hex {
                out.push(b);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8(out).unwrap_or_else(|_| s.to_string())
}

/// Resolve `raw_href` against the directory of `base_file`, dropping the
/// `#fragment` / `?query`, percent-decoding and collapsing `.` / `..`.
pub(crate) fn normalize_epub_href(base_file: &str, raw_href: &str) -> String {
    let no_frag = raw_href.split('#').next().unwrap_or("");
    let no_query = no_frag.split('?').next().unwrap_or("");
    let decoded = percent_decode(no_query).replace('\\', "/");
    let base_dir = match base_file.rfind('/') {
        Some(i) => &base_file[..i],
        None => "",
    };
    let joined = if decoded.starts_with('/') {
        decoded.trim_start_matches('/').to_string()
    } else if base_dir.is_empty() {
        decoded
    } else {
        format!("{}/{}", base_dir, decoded)
    };
    let mut parts: Vec<&str> = Vec::new();
    for seg in joined.split('/') {
        match seg {
            "" | "." => {}
            ".." => {
                parts.pop();
            }
            s => parts.push(s),
        }
    }
    parts.join("/")
}

pub(crate) fn decode_html_entities(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut rest = s;
    while let Some(pos) = rest.find('&') {
        out.push_str(&rest[..pos]);
        let after = &rest[pos + 1..];
        if let Some(semi) = after.as_bytes().iter().take(11).position(|&b| b == b';') {
            let ent = &after[..semi];
            let decoded = match ent {
                "amp" => Some('&'),
                "lt" => Some('<'),
                "gt" => Some('>'),
                "quot" => Some('"'),
                "apos" => Some('\''),
                "nbsp" => Some(' '),
                _ if ent.starts_with("#x") || ent.starts_with("#X") => {
                    u32::from_str_radix(&ent[2..], 16).ok().and_then(char::from_u32)
                }
                _ if ent.starts_with('#') => ent[1..].parse::<u32>().ok().and_then(char::from_u32),
                _ => None,
            };
            if let Some(c) = decoded {
                out.push(c);
                rest = &after[semi + 1..];
                continue;
            }
        }
        out.push('&');
        rest = after;
    }
    out.push_str(rest);
    out
}

fn strip_tags(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut in_tag = false;
    for c in s.chars() {
        match c {
            '<' => in_tag = true,
            '>' if in_tag => in_tag = false,
            _ if !in_tag => out.push(c),
            _ => {}
        }
    }
    out
}

/// Strip tags, decode entities, collapse whitespace.
fn clean_label(s: &str) -> String {
    decode_html_entities(&strip_tags(s))
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn local_name_lower(raw: &[u8]) -> String {
    let s = String::from_utf8_lossy(raw).to_lowercase();
    s.rsplit(':').next().unwrap_or("").to_string()
}

fn attrs_of(e: &quick_xml::events::BytesStart<'_>) -> Vec<(String, String)> {
    e.attributes()
        .filter_map(|a| a.ok())
        .map(|a| {
            (
                String::from_utf8_lossy(a.key.as_ref()).to_string(),
                String::from_utf8_lossy(&a.value).to_string(),
            )
        })
        .collect()
}

/// EPUB3 `nav.xhtml` TOC -> (normalized file path, label, level)
fn parse_nav_toc(xml: &str, nav_path: &str) -> Vec<(String, String, u32)> {
    let toc = scan_nav(xml, nav_path, true);
    if !toc.is_empty() {
        toc
    } else {
        scan_nav(xml, nav_path, false)
    }
}

fn scan_nav(xml: &str, nav_path: &str, require_toc: bool) -> Vec<(String, String, u32)> {
    let mut reader = Reader::from_str(xml);
    let mut buf = Vec::new();
    let mut out: Vec<(String, String, u32)> = Vec::new();
    let mut in_nav = false;
    let mut nav_done = false;
    let mut ol_depth: u32 = 0;
    let mut in_a = false;
    let mut href = String::new();
    let mut label = String::new();
    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(ref e)) => {
                let name = local_name_lower(e.name().as_ref());
                if name == "nav" && !in_nav && !nav_done {
                    let attrs = attrs_of(e);
                    let is_toc = attrs.iter().any(|(k, v)| {
                        (k.ends_with("type") && v.split_whitespace().any(|t| t == "toc"))
                            || (k.ends_with("role") && v.split_whitespace().any(|t| t == "doc-toc"))
                    });
                    if is_toc || !require_toc {
                        in_nav = true;
                        ol_depth = 0;
                    }
                } else if in_nav {
                    match name.as_str() {
                        "ol" | "ul" => ol_depth += 1,
                        "a" => {
                            in_a = true;
                            label.clear();
                            href = attrs_of(e)
                                .into_iter()
                                .find(|(k, _)| k == "href")
                                .map(|(_, v)| v)
                                .unwrap_or_default();
                        }
                        _ => {}
                    }
                }
            }
            Ok(Event::Text(ref e)) => {
                if in_a {
                    label.push_str(&String::from_utf8_lossy(e.as_ref()));
                }
            }
            Ok(Event::End(ref e)) => {
                if in_nav {
                    let name = local_name_lower(e.name().as_ref());
                    match name.as_str() {
                        "a" => {
                            if in_a {
                                in_a = false;
                                let text = clean_label(&label);
                                if !text.is_empty() && !href.is_empty() && !href.contains("://") {
                                    out.push((
                                        normalize_epub_href(nav_path, &href),
                                        text,
                                        ol_depth.saturating_sub(1),
                                    ));
                                }
                            }
                        }
                        "ol" | "ul" => ol_depth = ol_depth.saturating_sub(1),
                        "nav" => {
                            in_nav = false;
                            nav_done = true;
                        }
                        _ => {}
                    }
                }
            }
            Ok(Event::Eof) | Err(_) => break,
            _ => {}
        }
        buf.clear();
    }
    out
}

/// EPUB2 `toc.ncx` -> (normalized file path, label, level), document order
/// (a parent `navPoint` is listed before its children).
fn parse_ncx_toc(xml: &str, ncx_path: &str) -> Vec<(String, String, u32)> {
    let mut reader = Reader::from_str(xml);
    let mut buf = Vec::new();
    // slots are reserved on <navPoint> start so parents precede their children
    let mut slots: Vec<(String, String, u32)> = Vec::new();
    let mut stack: Vec<usize> = Vec::new();
    let mut in_label = false;
    let mut in_text = false;
    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(ref e)) => {
                let name = local_name_lower(e.name().as_ref());
                match name.as_str() {
                    "navpoint" => {
                        slots.push((String::new(), String::new(), stack.len() as u32));
                        stack.push(slots.len() - 1);
                    }
                    "navlabel" => in_label = true,
                    "text" if in_label => in_text = true,
                    "content" => {
                        if let Some(&idx) = stack.last() {
                            if let Some((_, v)) = attrs_of(e).into_iter().find(|(k, _)| k == "src") {
                                slots[idx].1 = v;
                            }
                        }
                    }
                    _ => {}
                }
            }
            Ok(Event::Empty(ref e)) => {
                if local_name_lower(e.name().as_ref()) == "content" {
                    if let Some(&idx) = stack.last() {
                        if let Some((_, v)) = attrs_of(e).into_iter().find(|(k, _)| k == "src") {
                            slots[idx].1 = v;
                        }
                    }
                }
            }
            Ok(Event::Text(ref e)) => {
                if in_text {
                    if let Some(&idx) = stack.last() {
                        slots[idx].0.push_str(&String::from_utf8_lossy(e.as_ref()));
                    }
                }
            }
            Ok(Event::End(ref e)) => {
                let name = local_name_lower(e.name().as_ref());
                match name.as_str() {
                    "navpoint" => {
                        stack.pop();
                    }
                    "navlabel" => in_label = false,
                    "text" => in_text = false,
                    _ => {}
                }
            }
            Ok(Event::Eof) | Err(_) => break,
            _ => {}
        }
        buf.clear();
    }
    slots
        .into_iter()
        .filter_map(|(label, src, level)| {
            let text = clean_label(&label);
            if text.is_empty() || src.is_empty() {
                None
            } else {
                Some((normalize_epub_href(ncx_path, &src), text, level))
            }
        })
        .collect()
}

/// First non-empty inner text of `<tag ...>...</tag>` (case-insensitive) plus byte offset after closing tag.
fn tag_inner_with_end(html: &str, tag: &str) -> Option<(String, usize)> {
    let lower = html.to_ascii_lowercase();
    let open = format!("<{}", tag);
    let close = format!("</{}", tag);
    let mut from = 0;
    while let Some(rel) = lower[from..].find(&open) {
        let start = from + rel;
        let after = start + open.len();
        let next = lower.as_bytes().get(after).copied().unwrap_or(0);
        if next != b'>' && next != b' ' && next != b'\t' && next != b'\n' && next != b'\r' && next != b'/' {
            from = after;
            continue;
        }
        let gt = match lower[after..].find('>') {
            Some(p) => after + p,
            None => return None,
        };
        if html.as_bytes()[gt - 1] == b'/' {
            from = gt + 1;
            continue;
        }
        let end = lower[gt + 1..].find(&close).map(|p| gt + 1 + p).unwrap_or(html.len());
        let after_close = lower[end..].find('>').map(|p| end + p + 1).unwrap_or(end);
        let text = clean_label(&html[gt + 1..end]);
        if !text.is_empty() && text.chars().count() <= 100 {
            return Some((text, after_close));
        }
        from = gt + 1;
    }
    None
}

fn tag_inner(html: &str, tag: &str) -> Option<String> {
    tag_inner_with_end(html, tag).map(|(t, _)| t)
}

fn is_generic_title(t: &str) -> bool {
    let l = t.to_lowercase();
    matches!(l.as_str(), "" | "unknown" | "untitled" | "cover")
        || l.ends_with(".xhtml")
        || l.ends_with(".html")
        || l.ends_with(".htm")
}

/// Chapter title fallback: first h1 / h2 / h3 (merging immediately-following h4..h6 subtitle),
/// then a meaningful `<title>`.
fn extract_xhtml_heading(html: &str) -> Option<String> {
    for tag in ["h1", "h2", "h3"] {
        if let Some((title, after)) = tag_inner_with_end(html, tag) {
            let rest = html[after..].trim_start();
            for sub_tag in ["h4", "h5", "h6"] {
                let prefix = format!("<{}", sub_tag);
                if rest.get(..prefix.len()).is_some_and(|s| s.eq_ignore_ascii_case(&prefix)) {
                    if let Some(sub) = tag_inner(rest, sub_tag) {
                        if !sub.is_empty() && !title.contains(&sub) {
                            return Some(format!("{} {}", title, sub));
                        }
                    }
                    break;
                }
            }
            return Some(title);
        }
    }
    tag_inner(html, "title").filter(|t| !is_generic_title(t))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn utf8_after_heading_is_not_sliced_in_the_middle_of_a_character() {
        assert_eq!(extract_xhtml_heading("<h1>开篇</h1>📚正文").as_deref(), Some("开篇"));
        assert_eq!(extract_xhtml_heading("<h1>开篇</h1><H4>引言</H4>").as_deref(), Some("开篇 引言"));
    }

    #[test]
    fn ncx_nested_document_order() {
        let xml = r#"<?xml version="1.0"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/"><docTitle><text>Book</text></docTitle><navMap>
<navPoint id="a"><navLabel><text>第一卷 &amp; 开端</text></navLabel><content src="Text/vol1.xhtml"/>
  <navPoint id="b"><navLabel><text>第一章</text></navLabel><content src="Text/ch%201.xhtml#top"/></navPoint>
</navPoint>
<navPoint id="c"><navLabel><text>第二章</text></navLabel><content src="Text/ch2.xhtml"/></navPoint>
</navMap></ncx>"#;
        let got = parse_ncx_toc(xml, "OEBPS/toc.ncx");
        assert_eq!(
            got,
            vec![
                ("OEBPS/Text/vol1.xhtml".to_string(), "第一卷 & 开端".to_string(), 0),
                ("OEBPS/Text/ch 1.xhtml".to_string(), "第一章".to_string(), 1),
                ("OEBPS/Text/ch2.xhtml".to_string(), "第二章".to_string(), 0),
            ]
        );
    }

    #[test]
    fn nav_nested_with_inline_tags() {
        let xml = r#"<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body>
<nav epub:type="toc"><ol><li><a href="ch1.xhtml">第<span>一</span>章 <em>开始</em></a>
<ol><li><a href="ch1_1.xhtml#s">小节</a></li></ol></li></ol></nav>
<nav epub:type="landmarks"><ol><li><a href="cover.xhtml">Cover</a></li></ol></nav></body></html>"#;
        let got = parse_nav_toc(xml, "OEBPS/nav.xhtml");
        assert_eq!(
            got,
            vec![
                ("OEBPS/ch1.xhtml".to_string(), "第一章 开始".to_string(), 0),
                ("OEBPS/ch1_1.xhtml".to_string(), "小节".to_string(), 1),
            ]
        );
    }

    #[test]
    fn heading_priority_and_generic_title() {
        let both = "<html><head><title>Unknown</title></head><body><h2>第二章 <span>夜</span></h2><h1>卷一</h1></body></html>";
        assert_eq!(extract_xhtml_heading(both).as_deref(), Some("卷一"));
        let h2 = "<html><head><title>Unknown</title></head><body><h2>第二章 <span>夜</span></h2></body></html>";
        assert_eq!(extract_xhtml_heading(h2).as_deref(), Some("第二章 夜"));
        let generic = "<html><head><title>Unknown</title></head><body><p>x</p></body></html>";
        assert_eq!(extract_xhtml_heading(generic), None);
        let titled = "<html><head><title>楔子</title></head><body><p>x</p></body></html>";
        assert_eq!(extract_xhtml_heading(titled).as_deref(), Some("楔子"));
    }

    #[test]
    fn href_and_entities() {
        assert_eq!(normalize_epub_href("OEBPS/content.opf", "../Text/a%20b.xhtml#x"), "Text/a b.xhtml");
        assert_eq!(decode_html_entities("A&amp;B&#x4E00;&#20108;&nbsp;&unknown;"), "A&B一二 &unknown;");
    }
}
