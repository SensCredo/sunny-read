// 独立渲染测试，仅注册返回测试结果的命令，不连接用户书库。
#[tauri::command]
fn finish(app: tauri::AppHandle, report: String, ok: bool) {
    std::fs::write(
        concat!(env!("CARGO_MANIFEST_DIR"), "/target/reader-report.log"),
        &report,
    )
    .unwrap();
    println!("{report}");
    app.exit(if ok { 0 } else { 1 });
}
fn main() {
    std::thread::spawn(|| {
        std::thread::sleep(std::time::Duration::from_secs(45));
        eprintln!("WebView test timeout");
        std::process::exit(2);
    });
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![finish])
        .run(tauri::generate_context!())
        .expect("WebView");
}
