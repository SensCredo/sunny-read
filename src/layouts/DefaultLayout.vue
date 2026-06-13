<template>
  <n-layout has-sider class="app-layout" :class="appThemeClass">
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

.app-content {
  background: var(--app-bg);
  overflow: auto;
}
</style>
