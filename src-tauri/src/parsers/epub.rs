use std::fs;
use std::io::Read;
use std::path::Path;
use zip::ZipArchive;
use quick_xml::Reader;
use quick_xml::events::Event;
use uuid::Uuid;

use crate::models::{BookMetadata, ChapterInfo};
use super::encoding::strip_html;

pub struct EpubParser;

impl EpubParser {
    pub fn parse(file_path: &Path) -> Result<BookMetadata, String> {
        let file = fs::File::open(file_path).map_err(|e| format!("Cannot open file: {}", e))?;
        let mut archive = ZipArchive::new(file).map_err(|e| format!("Invalid EPUB/ZIP: {}", e))?;

        let opf_path = Self::find_opf_path(&mut archive)?;
        let opf_content = Self::read_zip_entry(&mut archive, &opf_path)?;

        // Parse OPF manually (quick-xml serde doesn't handle namespaces like dc:identifier)
        let (title, author, description, publisher, isbn, language, cover_href, spine_refs, manifest_items) =
            Self::parse_opf_manual(&opf_content)?;

        let file_size = fs::metadata(file_path).map(|m| m.len()).unwrap_or(0);

        // Build TOC from spine
        let mut chapters = Vec::new();
        for (i, idref) in spine_refs.iter().enumerate() {
            if let Some(item) = manifest_items.iter().find(|m| m.id == *idref) {
                chapters.push(ChapterInfo {
                    id: Uuid::new_v4().to_string(),
                    title: format!("Chapter {}", i + 1),
                    level: 0,
                    href: format_relative_path(&opf_path, &item.href),
                    play_order: (i + 1) as u32,
                    parent_id: None,
                });
            }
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
        (String, String, String, String, String, String, Option<String>, Vec<String>, Vec<ManifestItemRaw>),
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
                    if name.ends_with("spine") { in_spine = true; in_manifest = false; }

                    // Manifest items
                    if in_manifest && name.ends_with("item") {
                        let id = current_attrs.iter().find(|(k,_)| k.ends_with("id")).map(|(_,v)| v.clone()).unwrap_or_default();
                        let href = current_attrs.iter().find(|(k,_)| k.ends_with("href")).map(|(_,v)| v.clone()).unwrap_or_default();
                        let media = current_attrs.iter().find(|(k,_)| k == "media-type").map(|(_,v)| v.clone()).unwrap_or_default();
                        manifest_items.push(ManifestItemRaw { id, href, media_type: media });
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
                        manifest_items.push(ManifestItemRaw { id, href, media_type: media });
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

        Ok((title, author, description, publisher, isbn, language, cover_href, spine_refs, manifest_items))
    }

    pub fn read_chapter(file_path: &Path, href: &str) -> Result<String, String> {
        let file = fs::File::open(file_path).map_err(|e| format!("Cannot open file: {}", e))?;
        let mut archive = ZipArchive::new(file).map_err(|e| format!("Invalid EPUB: {}", e))?;

        let content = Self::read_zip_entry(&mut archive, href)
            .or_else(|_| Self::read_zip_entry_by_suffix(&mut archive, href))?;

        Ok(content)
    }

    pub fn read_chapter_text(file_path: &Path, href: &str) -> Result<String, String> {
        let html = Self::read_chapter(file_path, href)?;
        Ok(strip_html(&html))
    }

    pub fn find_opf_path_static(archive: &mut ZipArchive<fs::File>) -> Result<String, String> {
        let container_xml = Self::read_zip_entry(archive, "META-INF/container.xml")
            .map_err(|_| "Missing META-INF/container.xml".to_string())?;

        // Simple string search for rootfile full-path
        for line in container_xml.lines() {
            if let Some(start) = line.find("full-path=") {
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
        let mut file = archive.by_name(name)
            .map_err(|_| format!("Entry not found: {}", name))?;
        let mut content = String::new();
        file.read_to_string(&mut content)
            .map_err(|e| format!("Failed to read entry {}: {}", name, e))?;
        Ok(content)
    }

    fn read_zip_entry_by_suffix(archive: &mut ZipArchive<fs::File>, suffix: &str) -> Result<String, String> {
        let mut matched_name: Option<String> = None;
        for i in 0..archive.len() {
            let name = archive.by_index(i).map(|e| e.name().to_string()).unwrap_or_default();
            if name.ends_with(suffix) || name.contains(suffix) {
                matched_name = Some(name);
                break;
            }
        }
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
