use std::fs;
use std::path::Path;
use regex::Regex;
use uuid::Uuid;

use crate::models::{BookMetadata, ChapterInfo};
use super::encoding::detect_and_decode;

pub struct TxtParser;

/// Represents a chapter boundary in a TXT file
struct ChapterBoundary {
    title: String,
    offset: usize,
    level: u32,
}

impl TxtParser {
    pub fn parse(file_path: &Path) -> Result<BookMetadata, String> {
        let bytes = fs::read(file_path).map_err(|e| format!("Cannot read file: {}", e))?;
        let content = detect_and_decode(&bytes)?;

        let title = file_path.file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("Unknown")
            .to_string();

        let file_size = bytes.len() as u64;
        let boundaries = Self::detect_chapters(&content);
        let chapters = Self::build_chapter_infos(&boundaries, content.len(), file_path);

        Ok(BookMetadata {
            title,
            author: String::new(),
            cover_path: None,
            format: "txt".to_string(),
            file_size,
            description: String::new(),
            publisher: String::new(),
            isbn: String::new(),
            language: String::new(),
            page_count: chapters.len() as u32,
            chapters,
        })
    }

    pub fn read_chapter(file_path: &Path, start_offset: usize, end_offset: usize) -> Result<String, String> {
        let bytes = fs::read(file_path).map_err(|e| format!("Cannot read file: {}", e))?;
        let content = detect_and_decode(&bytes)?;

        let chars: Vec<char> = content.chars().collect();
        let start = start_offset.min(chars.len());
        let end = end_offset.min(chars.len());

        Ok(chars[start..end].iter().collect())
    }

    pub fn read_full_text(file_path: &Path) -> Result<String, String> {
        let bytes = fs::read(file_path).map_err(|e| format!("Cannot read file: {}", e))?;
        detect_and_decode(&bytes)
    }

    fn detect_chapters(content: &str) -> Vec<ChapterBoundary> {
        // Chinese + English chapter patterns
        let patterns = [
            // 第X章, 第X节, 第X回, 第X卷
            r"(?m)^\s*第[一二三四五六七八九十百千万零\d]+[章节回卷部集篇]\s*[^\n]*",
            // Chapter X, Part X
            r"(?m)^\s*(Chapter|Part|Section|Book)\s+[\dIVX]+[^\n]*",
            // Numbered sections: X. Title, X、Title
            r"(?m)^\s*\d+[\.\、\s]\s*[^\n]{1,80}",
            // Roman numeral chapters
            r"(?m)^\s*[IVX]+\.\s+[^\n]{1,80}",
            // Prologue, Epilogue, Preface, etc.
            r"(?m)^\s*(序[章节言]|前言|楔子|尾声|后记|附录|番外)[^\n]*",
        ];

        let mut all_matches: Vec<(usize, &str)> = Vec::new();

        for pattern in &patterns {
            if let Ok(re) = Regex::new(pattern) {
                for mat in re.find_iter(content) {
                    all_matches.push((mat.start(), mat.as_str()));
                }
            }
        }

        // Sort by position and deduplicate near matches
        all_matches.sort_by_key(|(pos, _)| *pos);
        let mut boundaries = Vec::new();

        for (pos, text) in all_matches {
            // Skip if within 100 chars of previous boundary
            if boundaries.last().map_or(false, |b: &ChapterBoundary| pos < b.offset + 100) {
                continue;
            }
            let cleaned_title = text.trim().to_string();
            boundaries.push(ChapterBoundary {
                title: cleaned_title,
                offset: pos,
                level: 0,
            });
        }

        boundaries
    }

    fn build_chapter_infos(boundaries: &[ChapterBoundary], total_len: usize, _file_path: &Path) -> Vec<ChapterInfo> {
        let mut infos = Vec::new();

        if boundaries.is_empty() {
            // Single chapter: the whole file
            infos.push(ChapterInfo {
                id: Uuid::new_v4().to_string(),
                title: "正文".to_string(),
                level: 0,
                href: format!("offset:0:{}", total_len),
                play_order: 1,
                parent_id: None,
            });
            return infos;
        }

        for (i, boundary) in boundaries.iter().enumerate() {
            let end = if i + 1 < boundaries.len() {
                boundaries[i + 1].offset
            } else {
                total_len
            };

            infos.push(ChapterInfo {
                id: Uuid::new_v4().to_string(),
                title: boundary.title.clone(),
                level: boundary.level,
                href: format!("offset:{}:{}", boundary.offset, end),
                play_order: (i + 1) as u32,
                parent_id: None,
            });
        }

        infos
    }
}
