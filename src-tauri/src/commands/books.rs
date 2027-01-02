use super::{access, reader};
use crate::{
    db::{self, Library},
    models::BookMetadata,
    parsers::{azw3::Azw3Parser, epub::EpubParser, txt::TxtParser},
};
use std::path::Path;
use tauri_plugin_dialog::DialogExt;

#[tauri::command]
pub async fn cover_thumbnail(
    library: tauri::State<'_, Library>,
    id: String,
) -> Result<Option<String>, String> {
    let value:Option<String>=sqlx::query_scalar("SELECT cover_path FROM books WHERE id=? AND cover_path IS NOT NULL AND length(cover_path)<=11200000")
        .bind(id).fetch_optional(library.pool()?).await.map_err(|e|e.to_string())?;
    let Some(url) = value else { return Ok(None) };
    access::blocking(move || Ok(crate::parsers::limits::thumbnail(&url))).await
}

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
pub fn cancel_import(job: u64) {
    CANCELLED.fetch_max(job, std::sync::atomic::Ordering::SeqCst);
}

static CANCELLED: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

#[derive(serde::Serialize)]
pub struct Candidate {
    path: String,
    error: Option<String>,
}

fn scan(
    roots: Vec<(String, Result<std::path::PathBuf, String>)>,
    cancel: impl Fn() -> bool,
) -> Vec<Candidate> {
    let mut seen = std::collections::HashSet::new();
    let mut result = Vec::new();
    let mut count = 0usize;
    for (source, root) in roots {
        if cancel() {
            break;
        }
        let root = match root {
            Ok(path) => path,
            Err(e) => {
                result.push(Candidate {
                    path: source,
                    error: Some(e),
                });
                continue;
            }
        };
        let mut todo = vec![root.clone()];
        if seen.contains(&root) {
            continue;
        }
        let before = result.len();
        while let Some(path) = todo.pop() {
            if cancel() {
                return result;
            }
            let Some(label) = path.to_str().map(String::from) else {
                result.push(Candidate {
                    path: path.to_string_lossy().to_string(),
                    error: Some("路径编码无效".into()),
                });
                continue;
            };
            if !seen.insert(path.clone()) {
                continue;
            }
            if path.is_file() {
                let error = access::format(&path).err();
                if path == root || error.is_none() {
                    result.push(Candidate { path: label, error });
                }
                continue;
            }
            let entries = match path.read_dir() {
                Ok(items) => items,
                Err(e) => {
                    result.push(Candidate {
                        path: label,
                        error: Some(e.to_string()),
                    });
                    continue;
                }
            };
            for entry in entries {
                count += 1;
                if cancel() {
                    return result;
                }
                if count > 100_000 {
                    result.push(Candidate {
                        path: label,
                        error: Some("目录过大，请分批导入".into()),
                    });
                    return result;
                }
                let entry = match entry {
                    Ok(entry) => entry,
                    Err(e) => {
                        result.push(Candidate {
                            path: label.clone(),
                            error: Some(e.to_string()),
                        });
                        continue;
                    }
                };
                let child = entry.path();
                let allowed = entry.file_type().and_then(|kind| {
                    if kind.is_symlink() || !(kind.is_file() || kind.is_dir()) {
                        return Ok(false);
                    }
                    if kind.is_file() && access::format(&child).is_err() {
                        return Ok(false);
                    }
                    dunce::canonicalize(&child).map(|p| p == child && p.starts_with(&root))
                });
                match allowed {
                    Ok(true) => todo.push(child),
                    Ok(false) => {}
                    Err(e) => result.push(Candidate {
                        path: child.to_string_lossy().into_owned(),
                        error: Some(e.to_string()),
                    }),
                }
            }
        }
        if result.len() == before && !result.iter().any(|r| Path::new(&r.path).starts_with(&root)) {
            result.push(Candidate {
                path: source,
                error: Some("没有可导入的电子书".into()),
            });
        }
    }
    result
}

#[tauri::command]
pub async fn plan_import(
    app: tauri::AppHandle,
    paths: Vec<String>,
    job: u64,
) -> Result<Vec<Candidate>, String> {
    access::blocking(move || {
        let cancelled = || CANCELLED.load(std::sync::atomic::Ordering::SeqCst) >= job;
        let roots = paths
            .into_iter()
            .take_while(|_| !cancelled())
            .map(|s| {
                let path = access::selected(&app, &s);
                (s, path)
            })
            .collect();
        Ok(scan(roots, cancelled))
    })
    .await
}

#[test]
fn scan_combines_duplicate_roots_and_reports_errors() {
    let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
    std::fs::create_dir(&dir).unwrap();
    let dir = dunce::canonicalize(dir).unwrap();
    let file = dir.join("示例.TXT");
    std::fs::write(&file, b"test").unwrap();
    let roots = vec![
        ("folder".into(), Ok(dir.clone())),
        ("same".into(), Ok(file.clone())),
        ("denied".into(), Err("permission".into())),
    ];
    assert!(scan(roots.clone(), || true).is_empty());
    let items = scan(roots, || false);
    assert_eq!(items.len(), 2);
    assert_eq!(items[0].path, file.to_str().unwrap());
    assert_eq!(items[1].error.as_deref(), Some("permission"));
    std::fs::remove_file(file).unwrap();
    std::fs::remove_dir(dir).unwrap();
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
        .add_filter(extension.to_ascii_uppercase(), &[&extension])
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
