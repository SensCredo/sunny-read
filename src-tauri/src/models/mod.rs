use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BookMetadata {
    pub title: String,
    pub author: String,
    pub cover_path: Option<String>,
    pub format: String,
    pub file_size: u64,
    pub description: String,
    pub publisher: String,
    pub isbn: String,
    pub language: String,
    pub page_count: u32,
    pub chapters: Vec<ChapterInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChapterInfo {
    pub id: String,
    pub title: String,
    pub level: u32,
    pub href: String,
    pub play_order: u32,
    pub parent_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChapterContent {
    pub chapter_id: String,
    pub title: String,
    pub content: String,
    pub images: Vec<String>,
    pub word_count: u32,
}
