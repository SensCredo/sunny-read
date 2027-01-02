fn main() {
    tauri_build::build();
    // Tauri 只给 bin 链接 Windows 通用控件清单，WebView 回归示例也需要。
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        let resource =
            std::path::PathBuf::from(std::env::var_os("OUT_DIR").unwrap()).join("resource.lib");
        if resource.exists() {
            println!("cargo:rustc-link-arg-examples={}", resource.display());
        }
    }
}
