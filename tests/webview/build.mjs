import { build } from 'vite'
import Components from 'unplugin-vue-components/vite'
import { NaiveUiResolver } from 'unplugin-vue-components/resolvers'
import vue from '@vitejs/plugin-vue'
import { resolve } from 'node:path'
await build({
  configFile: false, root: 'tests/webview', plugins: [vue(), Components({ dts: false, resolvers: [NaiveUiResolver()] })],
  resolve: { alias: { '@': resolve('src') } },
  build: { outDir: resolve('src-tauri/target/reader-check'), emptyOutDir: true },
})
