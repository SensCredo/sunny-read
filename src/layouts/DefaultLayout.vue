<template>
  <n-layout
    has-sider
    class="app-layout"
    :class="appThemeClass"
  >
    <n-layout-sider
      v-if="uiStore.sidebarOpen"
      :width="uiStore.sidebarWidth"
      :native-scrollbar="false"
      bordered
      class="app-sidebar"
    >
      <AppSidebar />
    </n-layout-sider>
    <n-layout-content class="app-content">
      <slot />
    </n-layout-content>
    <GlobalSearch />
  </n-layout>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useUiStore } from '@/stores/uiStore'
import { useThemeStore } from '@/stores/themeStore'
import AppSidebar from '@/components/layout/AppSidebar.vue'
import GlobalSearch from '@/components/search/GlobalSearch.vue'

const uiStore = useUiStore()
const themeStore = useThemeStore()

const appThemeClass = computed(() =>
  themeStore.resolvedTheme === 'dark' ? 'theme-dark' : 'theme-light'
)
</script>

<style scoped>
.app-layout {
  height: 100vh;
  background: var(--app-bg);
  color: var(--app-text);
}

.app-sidebar {
  background: var(--app-sidebar-bg);
  border-right: 1px solid var(--app-border);
}

/* 让侧栏内容撑满高度，footer 的主题切换按钮才能贴到侧栏底部 */
.app-sidebar :deep(.n-layout-sider-scroll-container) {
  display: flex;
  flex-direction: column;
}

.app-sidebar :deep(.app-sidebar-inner) {
  flex: 1;
}

.app-content {
  background: var(--app-bg);
  overflow: auto;
}
@media (max-width: 960px) {
  .app-sidebar { width: 152px !important; min-width: 152px !important; max-width: 152px !important; }
}
</style>
