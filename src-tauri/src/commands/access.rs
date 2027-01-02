use crate::{db::Library, parsers::limits};
use std::path::{Path, PathBuf};
use tauri_plugin_fs::FsExt;

pub fn format(path: &Path) -> Result<&'static str, String> {
    match path
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase()
        .as_str()
    {
        "txt" | "md" | "markdown" => Ok("txt"),
        "epub" => Ok("epub"),
        "azw3" => Ok("azw3"),
        _ => Err("不支持的电子书格式".into()),
    }
}

pub fn selected(app: &tauri::AppHandle, path: &str) -> Result<PathBuf, String> {
    let path = Path::new(path);
    if !path.is_absolute() || !app.fs_scope().is_allowed(path) {
        return Err("请通过文件选择器或拖放授权访问此路径".into());
    }
    dunce::canonicalize(path).map_err(|e| e.to_string())
}

pub(super) fn check_book(path: &Path, expected: &str) -> Result<PathBuf, String> {
    if !path.is_absolute() || format(path)? != expected {
        return Err("书籍路径或格式无效".into());
    }
    let canonical = dunce::canonicalize(path).map_err(|e| format!("无法打开书籍：{e}"))?;
    if canonical != path || format(&canonical)? != expected {
        return Err("书籍路径已变化，请重新选择文件".into());
    }
    limits::check_file(&canonical)?;
    Ok(canonical)
}

// 重启后仅恢复该书在本地库登记的规范路径，不向 WebView 开放整个父目录。
pub async fn registered(library: &Library, path: &str, expected: &str) -> Result<PathBuf, String> {
    let found: Option<String> = sqlx::query_scalar("SELECT format FROM books WHERE file_path=? AND id NOT IN (SELECT book_id FROM pending_paths)")
        .bind(path)
        .fetch_optional(library.pool()?)
        .await
        .map_err(|e| e.to_string())?;
    if found.as_deref() != Some(expected) {
        return Err("请在书库管理中重新关联原书，或检查书籍格式".into());
    }
    check_book(Path::new(path), expected)
}

// 同时最多两个解析任务，避免多次搜索/切章无上限地占用内存和异步运行线程。
pub async fn blocking<T: Send + 'static>(
    job: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    static SLOTS: tokio::sync::Semaphore = tokio::sync::Semaphore::const_new(2);
    let permit = SLOTS.acquire().await.map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        let _permit = permit;
        job()
    })
    .await
    .map_err(|e| format!("解析任务失败：{e}"))?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_relative_paths_unknown_extensions_and_format_mismatch() {
        assert!(check_book(Path::new("book.txt"), "txt").is_err());
        assert!(format(Path::new("a.pdf")).is_err());
        assert_eq!(format(Path::new("a.Markdown")).unwrap(), "txt");
        let path = std::env::temp_dir().join(format!("{}.epub", uuid::Uuid::new_v4()));
        std::fs::write(&path, b"sample").unwrap();
        assert!(check_book(&path, "txt").is_err());
        let canonical = dunce::canonicalize(&path).unwrap();
        assert!(check_book(&canonical, "epub").is_ok());
        std::fs::remove_file(path).unwrap();
    }
}
