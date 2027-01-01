use super::limits;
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
        let bytes = limits::file(file_path, limits::TEXT)?;
        let content = detect_and_decode(&bytes)?;

        let title = file_path.file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("Unknown")
            .to_string();

        let file_size = bytes.len() as u64;
        let boundaries = Self::detect_chapters(&content)?;
        let chapters = Self::build_chapter_infos(&boundaries, content.len());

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

    // 正则匹配位置和 String::len 都是解码后 UTF-8 字节偏移，旧书也使用此格式。
    pub fn chapter_text<'a>(content: &'a str, href: &str) -> Result<&'a str, String> {
        let Some(range) = href.strip_prefix("offset:") else {
            return Ok(content); // 兼容旧版整本读取
        };
        let (start, end) = range.split_once(':')
            .and_then(|(a, b)| Some((a.parse::<usize>().ok()?, b.parse::<usize>().ok()?)))
            .ok_or_else(|| "无效的文本章节位置".to_string())?;
        content.get(start..end).ok_or_else(|| "章节位置失效，请检查原文件是否已修改".to_string())
    }

    pub fn read_full_text(file_path: &Path) -> Result<String, String> {
        let bytes = limits::file(file_path, limits::TEXT)?;
        detect_and_decode(&bytes)
    }

    fn detect_chapters(content: &str) -> Result<Vec<ChapterBoundary>, String> {
        // Chinese + English chapter patterns
        let patterns = [
            // 第X章, 第X节, 第X回, 第X卷
            r"(?m)^[^\S\r\n]*第[一二三四五六七八九十百千万零〇两\d]+[章节回卷部集篇][^\r\n]*",
            // Chapter X, Part X
            r"(?mi)^[^\S\r\n]*(Chapter|Part|Section|Book)[^\S\r\n]+[\dIVX]+[^\r\n]*",
            // Numbered sections: X. Title, X、Title
            r"(?m)^[^\S\r\n]*\d+[.、 \t][^\r\n]{1,80}",
            // Roman numeral chapters
            r"(?m)^[^\S\r\n]*[IVX]+\.[^\S\r\n]+[^\r\n]{1,80}",
            // Prologue, Epilogue, Preface, etc.
            r"(?m)^[^\S\r\n]*(序[章节言]|前言|楔子|尾声|后记|附录|番外)[^\r\n]*",
        ];

        let mut all_matches: Vec<(usize, &str)> = Vec::new();

        for pattern in &patterns {
            if let Ok(re) = Regex::new(pattern) {
                for mat in re.find_iter(content) {
                    if all_matches.len() >= limits::CHAPTERS { return Err("TXT 章节数超过 20000 上限".into()); }
                    all_matches.push((mat.start(), mat.as_str()));
                }
            }
        }

        // 相邻短章也要保留，只合并同一行命中的多个规则。
        all_matches.sort_by_key(|(pos, _)| *pos);
        all_matches.dedup_by_key(|(pos, _)| *pos);
        let mut boundaries = Vec::new();

        for (pos, text) in all_matches {
            let cleaned_title = text.trim().to_string();
            boundaries.push(ChapterBoundary {
                title: cleaned_title,
                offset: pos,
                level: 0,
            });
        }

        Ok(boundaries)
    }

    fn build_chapter_infos(boundaries: &[ChapterBoundary], total_len: usize) -> Vec<ChapterInfo> {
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
                // 第一章同时保留标题前的序文、书名等内容。
                href: format!("offset:{}:{}", if i == 0 { 0 } else { boundary.offset }, end),
                play_order: (i + 1) as u32,
                parent_id: None,
            });
        }

        infos
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn multibyte_chapters_round_trip_without_dropping_preface_or_short_chapters() {
        let text = "书名\r\n第一章\r\n正文🌞\r\n第二章 夜\n夜色\nChapter 3\nEnd";
        let boundaries = TxtParser::detect_chapters(text).unwrap();
        let chapters = TxtParser::build_chapter_infos(&boundaries, text.len());
        assert_eq!(chapters.len(), 3);
        assert_eq!(chapters[0].title, "第一章");
        let parts: Vec<_> = chapters.iter()
            .map(|ch| TxtParser::chapter_text(text, &ch.href).unwrap()).collect();
        assert_eq!(parts[1], "第二章 夜\n夜色\n");
        assert_eq!(parts.concat(), text);
    }

    #[test]
    fn stale_or_malformed_offsets_are_errors() {
        for href in ["offset:1:3", "offset:3:0", "offset:0:9", "offset:x:3", "offset:0"] {
            assert!(TxtParser::chapter_text("书", href).is_err());
        }
        assert_eq!(TxtParser::chapter_text("书", "offset:0:3").unwrap(), "书");
    }
}
