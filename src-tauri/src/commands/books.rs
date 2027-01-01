use super::{access, reader};
use crate::{
    db::{self, Library},
    models::BookMetadata,
    parsers::{azw3::Azw3Parser, epub::EpubParser, txt::TxtParser},
};
use std::path::Path;
use tauri_plugin_dialog::DialogExt;

fn parse(path: &Path) -> Result<BookMetadata, String> {
    match access::format(path)? {
        "epub" => EpubParser::parse(path),
        "azw3" => Azw3Parser::parse(path),
        _ => TxtParser::parse(path),
    }
}

#[tauri::command]
pub async fn parse_book(
    library: tauri::State<'_, Library>,
    file_path: String,
) -> Result<BookMetadata, String> {
    let format = access::format(Path::new(&file_path))?;
    let path = access::registered(&library, &file_path, format).await?;
    access::blocking(move || parse(&path)).await
}

#[tauri::command]
pub async fn import_book(
    app: tauri::AppHandle,
    library: tauri::State<'_, Library>,
    file_path: String,
) -> Result<String, String> {
    let path = access::selected(&app, &file_path)?;
    access::format(&path)?;
    let file_name = path.to_str().ok_or("书籍路径编码无效")?.to_owned();
    let pool = library.pool()?;
    if sqlx::query("SELECT 1 FROM books WHERE file_path=?")
        .bind(&file_name)
        .fetch_optional(pool)
        .await
        .map_err(|e| e.to_string())?
        .is_some()
    {
        return Err("该文件已在书库中".into());
    }
    let book = access::blocking(move || {
        let mut meta = parse(&path)?;
        meta.cover_path = reader::extract_cover(&path)?.filter(|s| !s.is_empty());
        Ok(meta)
    })
    .await?;
    let id = uuid::Uuid::new_v4().to_string();
    db::insert_book(pool, &id, &file_name, &book).await?;
    Ok(id)
}

#[tauri::command]
pub async fn parse_folder(
    app: tauri::AppHandle,
    folder_path: String,
) -> Result<Vec<String>, String> {
    let root = access::selected(&app, &folder_path)?;
    access::blocking(move || {
        let mut dirs = vec![root.clone()];
        let mut results = Vec::new();
        let mut scanned = 0;
        while let Some(dir) = dirs.pop() {
            let entries = match dir.read_dir() {
                Ok(entries) => entries,
                Err(e) if dir == root => return Err(format!("无法打开目录：{e}")),
                Err(_) => continue,
            };
            for entry in entries.flatten() {
                scanned += 1;
                if scanned > 100_000 {
                    return Err("目录过大，请分批导入".into());
                }
                let Ok(kind) = entry.file_type() else {
                    continue;
                };
                let path = entry.path();
                if kind.is_symlink() {
                    continue;
                }
                if kind.is_dir() {
                    if dunce::canonicalize(&path).is_ok_and(|p| p == path && p.starts_with(&root)) {
                        dirs.push(path);
                    }
                } else if kind.is_file() && access::format(&path).is_ok() {
                    results.push(path.to_string_lossy().into_owned());
                }
            }
        }
        Ok(results)
    })
    .await
}

// 保存目标只从本次原生保存对话框取得，不允许前端传入写入路径。
#[tauri::command]
pub async fn export_text(
    app: tauri::AppHandle,
    extension: String,
    content: String,
    preferences: bool,
) -> Result<bool, String> {
    if !matches!(extension.as_str(), "md" | "txt" | "json") {
        return Err("无效的导出格式".into());
    }
    let name = if preferences {
        "sunny-read-preferences"
    } else {
        "notes-export"
    };
    let Some(target) = app
        .dialog()
        .file()
        .add_filter("文档", &[&extension])
        .set_file_name(format!("{name}.{extension}"))
        .blocking_save_file()
    else {
        return Ok(false);
    };
    let path = target.into_path().map_err(|e| e.to_string())?;
    if !path
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case(&extension))
    {
        return Err(format!("请选择 .{extension} 文件"));
    }
    std::fs::write(path, content).map_err(|e| format!("导出失败：{e}"))?;
    Ok(true)
}
