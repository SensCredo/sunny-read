import { build } from 'vite'
import vue from '@vitejs/plugin-vue'
import { resolve } from 'node:path'
await build({
  configFile: false, root: 'tests/webview', plugins: [vue()],
  resolve: { alias: { '@': resolve('src') } },
  build: { outDir: resolve('src-tauri/target/reader-check'), emptyOutDir: true },
})
