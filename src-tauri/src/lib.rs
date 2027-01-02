mod commands;
mod db;
mod parsers;
mod models;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(db::Library::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .invoke_handler(tauri::generate_handler![
            db::init_library,
            db::backup::library_backup,
            db::manage::assign,
            db::manage::relink,
            db::manage::reparse,
            db::queries::library_query,
            db::save_progress,
            commands::books::parse_book,
            commands::books::cover_thumbnail,
            commands::books::plan_import,
            commands::books::cancel_import,
            commands::books::import_book,
            commands::books::export_text,
            commands::reader::read_chapter,
            commands::reader::search_book,
            commands::reader::begin_search,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
