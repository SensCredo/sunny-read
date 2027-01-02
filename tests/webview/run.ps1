$ErrorActionPreference = 'Stop'
node tests/webview/build.mjs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$previous = $env:TAURI_CONFIG
try {
  $env:TAURI_CONFIG = '{"identifier":"com.sunnyread.readercheck","build":{"frontendDist":"target/reader-check"},"app":{"windows":[{"title":"Reader checks","visible":false,"width":1100,"height":760}]}}'
  cargo run --locked --offline --manifest-path src-tauri/Cargo.toml --features custom-protocol --example reader_check --quiet
  exit $LASTEXITCODE
} finally {
  $env:TAURI_CONFIG = $previous
}
