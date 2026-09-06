mod commands;
mod parsers;
mod models;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_sql::Builder::default().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            commands::books::parse_book,
            commands::books::parse_folder,
            commands::books::diagnose_file,
            commands::reader::read_chapter,
            commands::reader::search_book,
            commands::reader::extract_cover,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
