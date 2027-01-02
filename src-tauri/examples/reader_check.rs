// 独立 WebView，只提供合成的只读书库。
#[tauri::command]
fn init_library() {}
#[tauri::command]
fn library_query(name: String) -> serde_json::Value {
    if name == "chapters" {
        serde_json::json!([{"id":"intro","bookId":"demo","title":"Intro","href":"0","level":0,"playOrder":0}])
    } else if name == "books" || name == "book" {
        serde_json::json!([{"id":"demo","title":"Demo","author":"Author","format":"txt","filePath":"demo.md",
            "rating":0,"progress":0.5,"fileSize":1024,"importDate":"2026-01-01","status":"reading"}])
    } else {
        serde_json::json!([])
    }
}
#[tauri::command]
fn read_chapter() -> serde_json::Value {
    serde_json::json!({"content":"A small test chapter.", "images":[]})
}
#[tauri::command]
fn save_progress() {}

#[tauri::command]
fn finish(app: tauri::AppHandle, report: String, ok: bool) {
    std::fs::write(
        concat!(env!("CARGO_MANIFEST_DIR"), "/target/reader-report.log"),
        &report,
    )
    .unwrap();
    println!("{report}");
    if !ok {
        std::process::exit(1);
    }
    app.exit(0);
}
fn main() {
    std::thread::spawn(|| {
        std::thread::sleep(std::time::Duration::from_secs(45));
        eprintln!("WebView test timeout");
        std::process::exit(2);
    });
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![finish, init_library, library_query, read_chapter, save_progress])
        .run(tauri::generate_context!())
        .expect("WebView");
}
