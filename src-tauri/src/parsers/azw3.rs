use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;
use std::sync::OnceLock;

use base64::{Engine, engine::general_purpose::STANDARD as B64};
use regex::{Captures, Regex};
use uuid::Uuid;

use crate::models::{BookMetadata, ChapterInfo};
use super::epub::decode_html_entities;

/// AZW3 (KF8) / MOBI parser based on the Palm Database (PDB) container.
///
/// Layout:
/// - PDB header (78 bytes) + record list (8 bytes per record: offset, attrs, uid)
/// - Record 0: PalmDOC header (16 bytes, big-endian) + MOBI header ("MOBI") + EXTH block
/// - Records 1..N: PalmDOC-compressed text stream
/// - Trailing records: images, fonts, indices (INDX/SKEL), FDST/FLIS/FCIS
pub struct Azw3Parser;

// ---------------------------------------------------------------------------
// PDB container
// ---------------------------------------------------------------------------

struct PdbFile {
    records: Vec<(usize, usize)>, // (offset, end_offset)
}

impl PdbFile {
    fn parse(data: &[u8]) -> Result<PdbFile, String> {
        if data.len() < 78 {
            return Err("File too small to be a PDB book".to_string());
        }
        let rec_count = u16::from_be_bytes([data[76], data[77]]) as usize;
        if 78 + rec_count * 8 > data.len() {
            return Err("Truncated PDB record list".to_string());
        }
        let mut records = Vec::with_capacity(rec_count);
        let mut p = 78;
        for _ in 0..rec_count {
            let offset = u32::from_be_bytes([data[p], data[p + 1], data[p + 2], data[p + 3]]) as usize;
            let end = if p + 8 + 8 <= 78 + rec_count * 8 {
                u32::from_be_bytes([data[p + 8], data[p + 9], data[p + 10], data[p + 11]]) as usize
            } else {
                data.len()
            };
            records.push((offset, end));
            p += 8;
        }
        Ok(PdbFile { records })
    }

    fn record<'a>(&self, data: &'a [u8], idx: usize) -> Result<&'a [u8], String> {
        let (offset, end) = self
            .records
            .get(idx)
            .ok_or_else(|| format!("Record {} out of range", idx))?;
        if *offset >= data.len() {
            return Err(format!("Record {} offset out of file", idx));
        }
        Ok(&data[*offset..(*end).min(data.len())])
    }
}

// ---------------------------------------------------------------------------
// EXTH
// ---------------------------------------------------------------------------

struct ExthRecord {
    rtype: u32,
    value: Vec<u8>,
}

fn find_exth(record0: &[u8]) -> Vec<ExthRecord> {
    let mut result = Vec::new();
    let Some(start) = record0.windows(4).position(|w| w == b"EXTH") else {
        return result;
    };
    if start + 12 > record0.len() {
        return result;
    }
    let count = u32::from_be_bytes([record0[start + 8], record0[start + 9], record0[start + 10], record0[start + 11]]) as usize;
    let mut p = start + 12;
    for _ in 0..count {
        if p + 8 > record0.len() {
            break;
        }
        let rtype = u32::from_be_bytes([record0[p], record0[p + 1], record0[p + 2], record0[p + 3]]);
        let len = u32::from_be_bytes([record0[p + 4], record0[p + 5], record0[p + 6], record0[p + 7]]) as usize;
        p += 8;
        if len < 8 || p + (len - 8) > record0.len() {
            break;
        }
        result.push(ExthRecord { rtype, value: record0[p..p + len - 8].to_vec() });
        p += len - 8;
    }
    result
}

fn exth_string(exth: &[ExthRecord], rtype: u32) -> String {
    exth.iter()
        .find(|r| r.rtype == rtype)
        .map(|r| String::from_utf8_lossy(&r.value).trim().to_string())
        .unwrap_or_default()
}

// ---------------------------------------------------------------------------
// PalmDOC decompression (KindleUnpack `mobi_uncompress` algorithm):
//   0x00        -> literal NUL
//   0x01..=0x08 -> literal run of n bytes
//   0x09..=0x7F -> literal byte
//   0x80..=0xBF -> two-byte back-reference: c = (b << 8) | next
//                  m = (c >> 3) & 0x07FF (distance), n = (c & 7) + 3 (length)
//   0xC0..=0xFF -> two literal bytes: ' ' followed by (b ^ 0x80)
//
// Each record is decompressed into a fresh buffer, truncated to `rec_size`
// (the PalmDOC record size) and concatenated. Truncation is essential: tokens
// at the end of a record may form back-references that cross the intended
// 4096-byte chunk boundary, and decoding them against the buffer yields
// garbage bytes that corrupt the stream. Truncating each record to its chunk
// size discards those artifacts and reproduces the original rawml exactly
// (verified: the resulting stream is valid UTF-8 throughout and its length
// matches the PalmDOC header `text_len`, up to the trailing byte).
// ---------------------------------------------------------------------------

fn palmdoc_decompress(records: &[&[u8]], expected_len: usize, rec_size: usize) -> Vec<u8> {
    let mut out: Vec<u8> = Vec::with_capacity(expected_len);
    for rec in records {
        let mut o: Vec<u8> = Vec::with_capacity(rec.len() * 2);
        let mut p = 0usize;
        while p < rec.len() {
            let b = rec[p];
            p += 1;
            if b == 0 {
                o.push(0);
            } else if b <= 8 {
                let n = b as usize;
                for _ in 0..n {
                    if p < rec.len() {
                        o.push(rec[p]);
                        p += 1;
                    }
                }
            } else if b < 128 {
                o.push(b);
            } else if b >= 192 {
                o.push(b' ');
                o.push(b ^ 0x80);
            } else if p < rec.len() {
                let c2 = rec[p];
                p += 1;
                let token = ((b as u16) << 8) | c2 as u16;
                let n = (token & 0x0007) as usize + 3;
                let m = ((token >> 3) & 0x07FF) as usize;
                copy_backref(&mut o, m, n);
            }
        }
        o.truncate(rec_size);
        out.extend_from_slice(&o);
    }
    // drop trailing padding/artifacts beyond the declared text length
    out.truncate(expected_len);
    out
}

/// Copy n bytes from distance m behind the current end of `out`, mirroring the
/// reference implementation exactly (including its out-of-range behavior).
fn copy_backref(out: &mut Vec<u8>, m: usize, n: usize) {
    if m == 0 {
        // reference: repeats the first byte of the output n times
        if let Some(&first) = out.first() {
            out.extend(std::iter::repeat(first).take(n));
        } else {
            out.resize(out.len() + n, 0);
        }
    } else if m > n {
        if m <= out.len() {
            let start = out.len() - m;
            let chunk = out[start..start + n].to_vec();
            out.extend_from_slice(&chunk);
        }
        // m > out.len(): reference slice is empty -> emit nothing
    } else {
        for _ in 0..n {
            if m <= out.len() {
                let b = out[out.len() - m];
                out.push(b);
            }
            // otherwise the reference appends nothing on this iteration
        }
    }
}

// ---------------------------------------------------------------------------
// HTML helpers
// ---------------------------------------------------------------------------

/// Case-insensitive byte scan for a tag name starting at `from` in `text`.
/// Returns (byte_len_of_tag_name, next_byte_after_tag_name) if matched.
fn match_tag_name(text: &str, from: usize, name: &str) -> Option<(usize, usize)> {
    let bytes = text.as_bytes();
    let nb = name.as_bytes();
    if from + 1 + nb.len() > bytes.len() {
        return None;
    }
    if bytes[from] != b'<' {
        return None;
    }
    for (k, &nb) in nb.iter().enumerate() {
        if bytes[from + 1 + k].to_ascii_lowercase() != nb.to_ascii_lowercase() {
            return None;
        }
    }
    let after = from + 1 + nb.len();
    let next = bytes.get(after).copied().unwrap_or(0);
    if next != b'>' && next != b' ' && next != b'\t' && next != b'\n' && next != b'\r' && next != b'/' {
        return None;
    }
    Some((nb.len() + 1, after))
}

/// Find the next '>' at or after `from`; returns byte index.
fn find_tag_end(text: &str, from: usize) -> Option<usize> {
    text[from..].find('>').map(|rel| from + rel)
}

/// Extract an attribute value like `title="..."` (case-insensitive) from a tag string.
fn extract_attr(tag: &str, name: &str) -> String {
    let lower = tag.to_lowercase();
    for quote in ['"', '\''] {
        let needle = format!("{}=\"", name);
        let needle = needle.replacen('"', &quote.to_string(), 1);
        if let Some(pos) = lower.find(&needle) {
            let rest = &tag[pos + needle.len()..];
            if let Some(end) = rest.find(quote) {
                return rest[..end].trim().to_string();
            }
        }
    }
    String::new()
}

fn clean_heading_title(raw: &str) -> String {
    static RE: OnceLock<Regex> = OnceLock::new();
    let re = RE.get_or_init(|| Regex::new(r"(?s)<[^>]*>").unwrap());
    let stripped = re.replace_all(raw, " ");
    decode_html_entities(&stripped)
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

// ---------------------------------------------------------------------------
// Decoded book
// ---------------------------------------------------------------------------

struct Azw3Book {
    text: String,
    exth: Vec<ExthRecord>,
    /// `<img src>` values in order of first appearance
    image_names: Vec<String>,
    /// matching image bytes for each entry in `image_names`
    image_records: Vec<Vec<u8>>,
    /// first resource record number from the MOBI header
    first_resource: usize,
}

impl Azw3Book {
    fn load(file_path: &Path) -> Result<Azw3Book, String> {
        let data = fs::read(file_path).map_err(|e| format!("Cannot read file: {}", e))?;
        let pdb = PdbFile::parse(&data)?;
        let record0 = pdb.record(&data, 0)?;

        // PalmDOC header (big-endian): compression(2) unused(2) text_len(4) rec_count(2) rec_size(2) enc(2) unk(2)
        if record0.len() < 16 {
            return Err("Record 0 too small".to_string());
        }
        let compression = u16::from_be_bytes([record0[0], record0[1]]) as u32;
        let text_len = u32::from_be_bytes([record0[4], record0[5], record0[6], record0[7]]) as usize;
        let rec_count = u16::from_be_bytes([record0[8], record0[9]]) as usize;
        let rec_size = u16::from_be_bytes([record0[10], record0[11]]) as usize;

        // MOBI header
        let mobi = record0.windows(4).position(|w| w == b"MOBI").unwrap_or(0);
        let encoding = if mobi + 16 <= record0.len() {
            u32::from_be_bytes([record0[mobi + 12], record0[mobi + 13], record0[mobi + 14], record0[mobi + 15]])
        } else {
            65001
        };
        // "First Resource Record Number" at MOBI header offset 0x5C (92)
        let first_resource = if mobi + 96 <= record0.len() {
            u32::from_be_bytes([record0[mobi + 92], record0[mobi + 93], record0[mobi + 94], record0[mobi + 95]]) as usize
        } else {
            0
        };

        if compression != 1 && compression != 2 {
            return Err(format!(
                "Unsupported MOBI compression type {} (only PalmDOC/uncompressed are supported)",
                compression
            ));
        }

        let mut text_records: Vec<&[u8]> = Vec::new();
        for i in 1..=rec_count {
            if let Ok(rec) = pdb.record(&data, i) {
                text_records.push(rec);
            }
        }
        let raw = if compression == 1 {
            let mut v = Vec::with_capacity(text_len);
            for r in &text_records {
                v.extend_from_slice(r);
            }
            v.truncate(text_len);
            v
        } else {
            palmdoc_decompress(&text_records, text_len, rec_size)
        };

        let text = if encoding == 1252 {
            raw.iter().map(|&b| b as char).collect()
        } else {
            String::from_utf8_lossy(&raw).into_owned()
        };

        let exth = find_exth(record0);

        Ok(Azw3Book {
            text,
            exth,
            image_names: Vec::new(),
            image_records: Vec::new(),
            first_resource,
        })
    }

    /// Find image records after the text section and map `<img src>` names to
    /// them in order of first appearance (calibre stores resources in document
    /// order). Best-effort: an out-of-range name simply stays un-embedded.
    fn collect_images(&mut self, file_path: &Path) {
        let data = match fs::read(file_path) {
            Ok(d) => d,
            Err(_) => return,
        };
        let Ok(pdb) = PdbFile::parse(&data) else { return };

        let mut image_records: Vec<Vec<u8>> = Vec::new();
        let start = if self.first_resource > 0 { self.first_resource } else { 1 };
        let end = pdb.records.len().min(start + 8192);
        for i in start..end {
            if let Ok(rec) = pdb.record(&data, i) {
                if is_image_magic(rec) {
                    image_records.push(rec.to_vec());
                }
            }
        }

        // names: unique <img src> values in order of first appearance
        let bytes = self.text.as_bytes();
        let mut names: Vec<String> = Vec::new();
        let mut seen: HashSet<String> = HashSet::new();
        let mut i = 0usize;
        while i < bytes.len() {
            if bytes[i] != b'<' {
                i += 1;
                continue;
            }
            match match_tag_name(&self.text, i, "img") {
                Some((_, after)) => {
                    // find src= attribute (case-insensitive) within this tag
                    let mut j = after;
                    let tag_end = find_tag_end(&self.text, j).unwrap_or(bytes.len());
                    let found = loop {
                        let seg = &self.text[j.min(tag_end)..tag_end];
                        let lower = seg.to_lowercase();
                        match lower.find("src=") {
                            Some(rel) => {
                                let src_pos = j + rel + 4;
                                let quote = bytes.get(src_pos).copied().unwrap_or(0);
                                if quote == b'"' || quote == b'\'' {
                                    break Some((src_pos, quote));
                                }
                                j = src_pos + 1;
                            }
                            None => break None,
                        }
                    };
                    if let Some((src_pos, quote)) = found {
                        let rest = &self.text[src_pos + 1..tag_end];
                        if let Some(end_rel) = rest.find(quote as char) {
                            let val = rest[..end_rel].to_string();
                            if !val.starts_with("data:")
                                && !val.starts_with("http")
                                && !val.starts_with("kindle:flow:")
                                && !val.is_empty()
                                && seen.insert(val.clone())
                            {
                                names.push(val);
                            }
                        }
                    }
                    i = tag_end.min(bytes.len()).max(i + 1);
                }
                None => i += 1,
            }
        }

        self.image_names = names;
        let mut records: HashMap<String, Vec<u8>> = HashMap::new();
        for (idx, name) in self.image_names.iter().enumerate() {
            if let Some(img) = image_records.get(idx) {
                records.insert(name.clone(), img.clone());
            }
        }
        self.image_records = self.image_names.iter().map(|n| records.get(n).cloned().unwrap_or_default()).collect();
    }

    /// image_name -> bytes lookup
    fn image(&self, name: &str) -> Option<&[u8]> {
        self.image_names
            .iter()
            .position(|n| n == name)
            .and_then(|idx| self.image_records.get(idx))
            .map(|v| v.as_slice())
            .filter(|v| !v.is_empty())
    }

    /// Build the chapter list from h1/h2/h3 headings in the rawml.
    fn build_chapters(&self) -> Vec<ChapterInfo> {
        let text = &self.text;
        let bytes = text.as_bytes();
        let mut heads: Vec<(usize, u32, String)> = Vec::new();

        let mut i = 0usize;
        while i < bytes.len() {
            if bytes[i] != b'<' {
                i += 1;
                continue;
            }
            let level = if i + 3 < bytes.len()
                && bytes[i + 1].to_ascii_lowercase() == b'h'
            {
                match bytes[i + 2].to_ascii_lowercase() {
                    b'1' => Some(0u32),
                    b'2' => Some(1),
                    b'3' => Some(2),
                    _ => None,
                }
            } else {
                None
            };
            let Some(level) = level else { i += 1; continue };
            let next = bytes.get(i + 3).copied().unwrap_or(0);
            if next != b'>' && next != b' ' && next != b'\t' && next != b'\n' && next != b'\r' && next != b'/' {
                i += 1;
                continue;
            }
            let Some(tag_end) = find_tag_end(text, i) else { i += 1; continue };
            // title="..." may be present on h1/h2/h3 (Duokan/Calibre keep the full title there)
            let attr_title = clean_heading_title(&extract_attr(&text[i..tag_end + 1], "title"));
            let (inner_raw, inner_next) = extract_inner(text, tag_end + 1, level + 1);
            // guard against an unclosed heading swallowing the rest of the stream
            let (inner_title, next_i) = if inner_raw.len() > 2000 {
                (String::new(), tag_end + 1)
            } else {
                (clean_heading_title(&inner_raw), inner_next)
            };
            let mut title = if !attr_title.is_empty() && !inner_title.is_empty() {
                if inner_title.len() > attr_title.len() && inner_title.contains(&attr_title) {
                    inner_title
                } else {
                    attr_title
                }
            } else if !attr_title.is_empty() {
                attr_title
            } else {
                inner_title
            };
            // Combine immediately-following subtitle heading (<h4/h5/h6>, e.g. `<h2>第一章</h2><h4>惊蛰</h4>`)
            let mut after_head = next_i;
            if let Some((sub, sub_end)) = extract_following_subtitle(text, after_head) {
                if !sub.is_empty() && !title.contains(&sub) {
                    title = if title.is_empty() { sub } else { format!("{} {}", title, sub) };
                    after_head = sub_end;
                }
            }
            heads.push((i, level, title));
            i = after_head.max(i + 1);
        }

        if heads.is_empty() {
            return vec![ChapterInfo {
                id: Uuid::new_v4().to_string(),
                title: "正文".to_string(),
                level: 0,
                href: format!("range:0:{}", text.len()),
                play_order: 1,
                parent_id: None,
            }];
        }

        let mut chapters = Vec::new();
        let mut stack: Vec<(u32, String)> = Vec::new();
        for (idx, (pos, level, title)) in heads.iter().enumerate() {
            let end = if idx + 1 < heads.len() { heads[idx + 1].0 } else { text.len() };
            let id = Uuid::new_v4().to_string();
            while stack.last().map_or(false, |(l, _)| *l >= *level) {
                stack.pop();
            }
            let parent_id = stack.last().map(|(_, pid)| pid.clone());
            stack.push((*level, id.clone()));
            chapters.push(ChapterInfo {
                id,
                title: if title.is_empty() { format!("章节 {}", idx + 1) } else { title.clone() },
                level: *level,
                href: format!("range:{}:{}", pos, end),
                play_order: (idx + 1) as u32,
                parent_id,
            });
        }
        chapters
    }

    /// Sanitize a chapter fragment for rendering: strip document wrappers and
    /// embed images as base64 data URLs.
    fn render_chapter(&self, raw: &str) -> String {
        let html = strip_pattern(raw, r"(?is)<\?xml.*?\?>");
        let html = strip_pattern(&html, r"(?is)<head[^>]*>.*?</head>");
        let html = strip_pattern(&html, r"(?i)<html[^>]*>");
        let html = strip_pattern(&html, r"(?i)</html>");
        let html = strip_pattern(&html, r"(?i)<body[^>]*>");
        let html = strip_pattern(&html, r"(?i)</body>");
        let html = strip_pattern(&html, r"(?i)<mbp:pagebreak\s*[^>]*/?>");
        let html = strip_pattern(&html, r"(?i)<link\b[^>]*>");
        let html = strip_pattern(&html, r"(?i)<meta\b[^>]*>");
        let html = strip_pattern(&html, r#"(?i)\s+aid=".*?""#);
        let html = replace_srcs(&html, |name| {
            self.image(name).map(|bytes| {
                format!("data:{};base64,{}", mime_type(name), B64.encode(bytes))
            })
        });
        html.trim().to_string()
    }
}

fn strip_pattern(text: &str, pattern: &str) -> String {
    static CACHE: OnceLock<std::sync::Mutex<HashMap<String, Regex>>> = OnceLock::new();
    let cache = CACHE.get_or_init(|| std::sync::Mutex::new(HashMap::new()));
    let re = {
        let mut guard = cache.lock().unwrap();
        guard
            .entry(pattern.to_string())
            .or_insert_with(|| Regex::new(pattern).unwrap())
            .clone()
    };
    re.replace_all(text, "").to_string()
}

fn replace_srcs(html: &str, mut f: impl FnMut(&str) -> Option<String>) -> String {
    // NOTE: the regex crate has no backreferences, so the closing quote is not
    // consumed; the replacement emits the quote it captured and the original
    // closing quote stays in place.
    static RE: OnceLock<Regex> = OnceLock::new();
    let re = RE.get_or_init(|| Regex::new(r#"(?i)src\s*=\s*(["'])([^"']*)"#).unwrap());
    re.replace_all(html, |caps: &Captures| {
        let name = &caps[2];
        match f(name) {
            Some(data_url) => format!("src={}{}", &caps[1], data_url),
            None => caps[0].to_string(),
        }
    })
    .to_string()
}

/// Extract (inner_text, index_after_closing_tag) for `<h{level}>...</h{level}>`.
fn extract_inner(text: &str, from: usize, level: u32) -> (String, usize) {
    let bytes = text.as_bytes();
    let digit = (level as u8) + b'0'; // '1'..'6'
    let mut i = from;
    while i + 4 < bytes.len() {
        if bytes[i] == b'<'
            && bytes[i + 1] == b'/'
            && bytes[i + 2].to_ascii_lowercase() == b'h'
            && bytes[i + 3].to_ascii_lowercase() == digit
        {
            let after = i + 4;
            let next = bytes.get(after).copied().unwrap_or(0);
            if next == b'>' || next == b' ' || next == b'\t' {
                if let Some(gt) = find_tag_end(text, after) {
                    return (text[from..i].to_string(), gt + 1);
                }
            }
        }
        i += 1;
    }
    (text[from..].to_string(), text.len())
}

/// If `<h4|h5|h6>` immediately follows a chapter heading (ignoring whitespace),
/// treat its text as the chapter subtitle (e.g. `<h2>第一章</h2><h4>惊蛰</h4>`).
fn extract_following_subtitle(text: &str, from: usize) -> Option<(String, usize)> {
    let bytes = text.as_bytes();
    let mut p = from;
    while p < bytes.len() && matches!(bytes[p], b' ' | b'\t' | b'\n' | b'\r') {
        p += 1;
    }
    if p + 3 >= bytes.len() || bytes[p] != b'<' || bytes[p + 1].to_ascii_lowercase() != b'h' {
        return None;
    }
    let sub_level = match bytes[p + 2] {
        b'4' => 4u32,
        b'5' => 5,
        b'6' => 6,
        _ => return None,
    };
    let next = bytes.get(p + 3).copied().unwrap_or(0);
    if !matches!(next, b'>' | b' ' | b'\t' | b'\n' | b'\r' | b'/') {
        return None;
    }
    let tag_end = find_tag_end(text, p)?;
    if bytes[tag_end.saturating_sub(1)] == b'/' {
        return None;
    }
    let (raw, end) = extract_inner(text, tag_end + 1, sub_level);
    if raw.len() > 500 {
        return None;
    }
    let clean = clean_heading_title(&raw);
    if clean.is_empty() || clean.chars().count() > 80 {
        return None;
    }
    Some((clean, end))
}

fn is_image_magic(rec: &[u8]) -> bool {
    rec.starts_with(&[0xFF, 0xD8])
        || rec.starts_with(b"\x89PNG")
        || rec.starts_with(b"GIF8")
        || (rec.starts_with(b"RIFF") && rec.len() > 12 && &rec[8..12] == b"WEBP")
}

fn mime_type(name: &str) -> String {
    // kindle:embed:0005?mime=image/jpeg carries its own mime
    if let Some(pos) = name.find("mime=") {
        let mime = &name[pos + 5..];
        let mime: String = mime.chars().take_while(|c| c.is_ascii_alphanumeric() || *c == '/' || *c == '+').collect();
        if !mime.is_empty() {
            return mime;
        }
    }
    let lower = name.to_lowercase();
    if lower.contains(".png") {
        "image/png".to_string()
    } else if lower.contains(".gif") {
        "image/gif".to_string()
    } else if lower.contains(".webp") {
        "image/webp".to_string()
    } else if lower.contains(".svg") {
        "image/svg+xml".to_string()
    } else {
        "image/jpeg".to_string()
    }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

impl Azw3Parser {
    pub fn parse(file_path: &Path) -> Result<BookMetadata, String> {
        let mut book = Azw3Book::load(file_path)?;
        book.collect_images(file_path);

        let file_size = fs::metadata(file_path).map(|m| m.len()).unwrap_or(0);
        let chapters = book.build_chapters();

        let cover_name = exth_string(&book.exth, 128);
        let cover_path = if !cover_name.is_empty() && book.image(&cover_name).is_some() {
            Some(cover_name)
        } else {
            None
        };

        Ok(BookMetadata {
            title: exth_string(&book.exth, 503),
            author: exth_string(&book.exth, 100),
            cover_path,
            format: "azw3".to_string(),
            file_size,
            description: exth_string(&book.exth, 103),
            publisher: exth_string(&book.exth, 101),
            isbn: exth_string(&book.exth, 104),
            language: exth_string(&book.exth, 524),
            page_count: chapters.len() as u32,
            chapters,
        })
    }

    pub fn read_chapter(file_path: &Path, href: &str) -> Result<String, String> {
        let parts: Vec<&str> = href.split(':').collect();
        if parts.len() != 3 || parts[0] != "range" {
            return Err(format!("Invalid AZW3 chapter href: {}", href));
        }
        let start: usize = parts[1].parse().map_err(|_| "Bad range start".to_string())?;
        let end: usize = parts[2].parse().map_err(|_| "Bad range end".to_string())?;
        let mut book = Azw3Book::load(file_path)?;
        // clamp to char boundaries: chapter ranges were computed from the same
        // stream, but stale ranges (e.g. from books imported before a
        // decompression fix) may land mid-character and panic on slicing
        let start = book.text.floor_char_boundary(start.min(book.text.len()));
        let end = book.text.floor_char_boundary(end.min(book.text.len()).max(start));
        // only bother mapping image resources if this fragment contains images
        if book.text[start..end].to_lowercase().contains("src=") {
            book.collect_images(file_path);
        }
        let slice = &book.text[start..end];
        Ok(book.render_chapter(slice))
    }

    pub fn extract_cover(file_path: &Path) -> Result<String, String> {
        let mut book = Azw3Book::load(file_path)?;
        book.collect_images(file_path);

        let cover_name = exth_string(&book.exth, 128);
        if !cover_name.is_empty() {
            if let Some(bytes) = book.image(&cover_name) {
                return Ok(format!("data:{};base64,{}", mime_type(&cover_name), B64.encode(bytes)));
            }
        }
        // Fallback: first image record (covers are usually stored first)
        if let Some(name) = book.image_names.first() {
            if let Some(bytes) = book.image(name) {
                return Ok(format!("data:{};base64,{}", mime_type(name), B64.encode(bytes)));
            }
        }
        Ok(String::new())
    }
}

// ---------------------------------------------------------------------------
// Tests (run with `cargo test --package sunny-read --lib`)
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn test_file() -> PathBuf {
        std::env::var("AZW3_TEST_FILE")
            .map(PathBuf::from)
            .unwrap_or_else(|_| PathBuf::from(r"D:\资料&文档\资料\epub\剑来.azw3"))
    }
    #[test]
    fn decompress_matches_reference() {
        // Reference: per-record PalmDOC decompression truncated to rec_size
        // (produced with the Python `mobi` library + truncation); unlike the
        // raw pip output this reproduces the original rawml, which is valid
        // UTF-8 throughout and matches the declared text_len.
        let ref_path = std::env::var("AZW3_REF_BIN").map(PathBuf::from).unwrap_or_else(|_| {
            PathBuf::from(r"C:\Users\Zhi\AppData\Local\Temp\opencode\per_trunc.bin")
        });
        let path = test_file();
        if !path.exists() || !ref_path.exists() {
            eprintln!("skipping: test files not present");
            return;
        }
        let data = fs::read(&path).unwrap();
        let pdb = PdbFile::parse(&data).unwrap();
        let record0 = pdb.record(&data, 0).unwrap();
        let text_len = u32::from_be_bytes([record0[4], record0[5], record0[6], record0[7]]) as usize;
        let rec_count = u16::from_be_bytes([record0[8], record0[9]]) as usize;
        let rec_size = u16::from_be_bytes([record0[10], record0[11]]) as usize;
        let mut text_records: Vec<&[u8]> = Vec::new();
        for i in 1..=rec_count {
            if let Ok(rec) = pdb.record(&data, i) {
                text_records.push(rec);
            }
        }
        let mine = palmdoc_decompress(&text_records, text_len, rec_size);
        let reference = fs::read(&ref_path).unwrap();
        assert_eq!(
            mine.len(),
            text_len,
            "output length must match the PalmDOC text_len"
        );
        assert_eq!(
            mine.len(),
            reference.len(),
            "output length mismatch vs reference"
        );
        let common = mine.len().min(reference.len());
        let mut first_divergence = common;
        for k in 0..common {
            if mine[k] != reference[k] {
                first_divergence = k;
                break;
            }
        }
        assert!(
            first_divergence == common,
            "decompressed bytes diverge from reference at byte {} of {}\nmine: {:x?}\nref : {:x?}",
            first_divergence,
            common,
            &mine[first_divergence.saturating_sub(16)..first_divergence.saturating_add(16)],
            &reference[first_divergence.saturating_sub(16)..first_divergence.saturating_add(16)],
        );
        // the decoded stream must be valid UTF-8 everywhere
        assert!(
            String::from_utf8(mine.clone()).is_ok(),
            "decoded stream contains invalid UTF-8"
        );
        println!("decompressed {} bytes (reference {})", mine.len(), reference.len());
    }

    #[test]
    fn heading_titles_from_attr_and_inner() {
        let book = Azw3Book {
            text: "<h1 title=\"第一册 &amp; 序\" class=\"v\"></h1><h2 title=\"第一章 惊蛰\">第一章</h2><p>x</p><h2>第二章</h2>\n  <h4 class=\"biaoti\">开山</h4><p>y</p><h3>小&nbsp;节</h3>".to_string(),
            exth: Vec::new(),
            image_names: Vec::new(),
            image_records: Vec::new(),
            first_resource: 0,
        };
        let ch = book.build_chapters();
        assert_eq!(ch.len(), 4);
        assert_eq!(ch[0].title, "第一册 & 序");
        assert_eq!(ch[1].title, "第一章 惊蛰");
        assert_eq!(ch[2].title, "第二章 开山");
        assert_eq!(ch[3].title, "小 节");
        assert_eq!((ch[0].level, ch[1].level, ch[2].level, ch[3].level), (0, 1, 1, 2));
        assert_eq!(ch[1].parent_id.as_deref(), Some(ch[0].id.as_str()));
        assert_eq!(ch[2].parent_id.as_deref(), Some(ch[0].id.as_str()));
        assert_eq!(ch[3].parent_id.as_deref(), Some(ch[2].id.as_str()));
    }

    #[test]
    fn parse_real_azw3() {
        let path = test_file();
        if !path.exists() {
            eprintln!("skipping: test file not found: {}", path.display());
            return;
        }
        let meta = Azw3Parser::parse(&path).expect("parse should succeed");
        assert_eq!(meta.format, "azw3");
        assert!(!meta.title.is_empty(), "title from EXTH 503");
        assert!(!meta.author.is_empty(), "author from EXTH 100");
        assert!(!meta.chapters.is_empty());
        assert!(meta.chapters.len() > 500, "expected many chapters, got {}", meta.chapters.len());
        println!(
            "title={} author={} chapters={}",
            meta.title, meta.author, meta.chapters.len()
        );
        println!("chapter[0] = {:?} (level {})", meta.chapters[0].title, meta.chapters[0].level);
        println!("chapter[1] = {:?} (level {})", meta.chapters[1].title, meta.chapters[1].level);
        println!("chapter[2] = {:?} (level {})", meta.chapters[2].title, meta.chapters[2].level);
        assert_eq!(meta.chapters[0].level, 0);
        assert_eq!(meta.chapters[0].parent_id, None);
        assert_eq!(meta.chapters[1].parent_id.as_deref(), Some(meta.chapters[0].id.as_str()));
    }

    #[test]
    fn read_chapter_real_azw3() {
        let path = test_file();
        if !path.exists() {
            eprintln!("skipping: test file not found: {}", path.display());
            return;
        }
        let meta = Azw3Parser::parse(&path).unwrap();
        let ch = &meta.chapters[10];
        let content = Azw3Parser::read_chapter(&path, &ch.href).unwrap();
        assert!(!content.is_empty());
        assert!(content.len() > 200);
        assert!(!content.contains("<?xml"), "xml decl must be stripped");
        assert!(!content.contains("<html"), "html wrapper must be stripped");
        assert!(!content.contains("<head"), "head must be stripped");
        println!(
            "chapter[10] '{}' -> {} chars, sample: {:?}",
            ch.title,
            content.len(),
            &content[..content.len().min(150)]
        );
    }

    #[test]
    fn cover_real_azw3() {
        let path = test_file();
        if !path.exists() {
            eprintln!("skipping: test file not found: {}", path.display());
            return;
        }
        let cover = Azw3Parser::extract_cover(&path).unwrap();
        if !cover.is_empty() {
            assert!(cover.starts_with("data:image/"));
            println!("cover {} bytes", cover.len());
        }
    }
}
