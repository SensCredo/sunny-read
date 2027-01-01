use std::path::Path;
use crate::models::BookMetadata;
use crate::parsers::azw3::Azw3Parser;
use crate::parsers::epub::EpubParser;
use crate::parsers::txt::TxtParser;
use serde::Serialize;

#[derive(Debug, Serialize)]
pub struct FolderEntry {
    pub file_path: String,
    pub format: String,
}

#[derive(Debug, Serialize)]
pub struct DiagnoseResult {
    pub ok: bool,
    pub file_exists: bool,
    pub ext: String,
    pub details: String,
}

#[tauri::command]
pub async fn diagnose_file(file_path: String) -> Result<DiagnoseResult, String> {
    let path = Path::new(&file_path);
    let ext = path.extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();
    let exists = path.exists();

    let (ok, details) = match ext.as_str() {
        "epub" => match EpubParser::parse(path) {
            Ok(meta) => (true, format!("Title: '{}', Author: '{}', Chapters: {}", meta.title, meta.author, meta.chapters.len())),
            Err(e) => (false, format!("Parse error: {}", e)),
        },
        "azw3" => match Azw3Parser::parse(path) {
            Ok(meta) => (true, format!("Title: '{}', Author: '{}', Chapters: {}", meta.title, meta.author, meta.chapters.len())),
            Err(e) => (false, format!("Parse error: {}", e)),
        },
        "txt" | "md" | "markdown" => match TxtParser::parse(path) {
            Ok(meta) => (true, format!("Title: '{}', Chapters: {}", meta.title, meta.chapters.len())),
            Err(e) => (false, format!("Parse error: {}", e)),
        },
        _ => (false, format!("Unsupported format: {}", ext)),
    };

    Ok(DiagnoseResult { ok, file_exists: exists, ext, details })
}

#[tauri::command]
pub async fn parse_book(file_path: String) -> Result<BookMetadata, String> {
    let path = Path::new(&file_path);
    let ext = path.extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();

    match ext.as_str() {
        "epub" => EpubParser::parse(path),
        "azw3" => Azw3Parser::parse(path),
        "txt" | "md" | "markdown" => TxtParser::parse(path),
        _ => Err(format!("Unsupported format: {}", ext)),
    }
}

#[tauri::command]
pub async fn parse_folder(folder_path: String) -> Result<Vec<FolderEntry>, String> {
    let mut results = Vec::new();
    let supported = ["epub", "txt", "md", "markdown", "azw3"];

    fn walk_dir(dir: &Path, results: &mut Vec<FolderEntry>, supported: &[&str]) {
        if let Ok(entries) = std::fs::read_dir(dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                let Ok(kind) = entry.file_type() else { continue };
                if kind.is_symlink() { continue; }
                if kind.is_dir() {
                    walk_dir(&path, results, supported);
                } else if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
                    if supported.contains(&ext.to_lowercase().as_str()) {
                        results.push(FolderEntry {
                            file_path: path.to_string_lossy().to_string(),
                            format: ext.to_lowercase(),
                        });
                    }
                }
            }
        }
    }

    let root = Path::new(&folder_path);
    std::fs::read_dir(root).map_err(|e| format!("无法打开目录: {}", e))?;
    walk_dir(root, &mut results, &supported);
    Ok(results)
}
