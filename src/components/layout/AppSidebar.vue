<template>
  <div class="app-sidebar-inner">
    <div class="sidebar-header">
      <h1 class="sidebar-logo">
        <n-icon size="24" color="#4a90d9">
          <BookOutline />
        </n-icon>
        <span class="logo-text">桑梓拼图</span>
      </h1>
    </div>
    <n-menu
      :value="currentRoute"
      :options="menuOptions"
      @update:value="navigateTo"
    />
    <div class="sidebar-footer">
      <n-button
        size="small"
        quaternary
        @click="themeStore.setAppTheme(themeStore.resolvedTheme === 'dark' ? 'light' : 'dark')"
      >
        <template #icon>
          <n-icon>
            <MoonOutline v-if="themeStore.resolvedTheme === 'dark'" />
            <SunnyOutline v-else />
          </n-icon>
        </template>
      </n-button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, h } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { NIcon } from 'naive-ui'
import {
  BookOutline, MoonOutline, SunnyOutline, LibraryOutline,
  PencilOutline, BookmarkOutline, StatsChartOutline, SettingsOutline,
} from '@vicons/ionicons5'
import { useThemeStore } from '@/stores/themeStore'

const router = useRouter()
const route = useRoute()
const themeStore = useThemeStore()

const currentRoute = computed(() => route.path)

function renderIcon(icon: typeof BookOutline) {
  return () => h(NIcon, null, { default: () => h(icon) })
}

const menuOptions = [
  { label: '书架', key: '/', icon: renderIcon(BookOutline) },
  { label: '书库管理', key: '/library', icon: renderIcon(LibraryOutline) },
  { label: '笔记', key: '/notes', icon: renderIcon(PencilOutline) },
  { label: '书签', key: '/bookmarks', icon: renderIcon(BookmarkOutline) },
  { label: '阅读统计', key: '/statistics', icon: renderIcon(StatsChartOutline) },
  { label: '设置', key: '/settings', icon: renderIcon(SettingsOutline) },
]

function navigateTo(key: string): void {
  router.push(key)
}
</script>

<style scoped>
.app-sidebar-inner {
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 8px;
}

.sidebar-header {
  padding: 12px 8px 20px;
  user-select: none;
}

.sidebar-logo {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 18px;
  font-weight: 700;
  color: var(--app-text);
}

.logo-text {
  background: linear-gradient(135deg, #4a90d9, #7c5cbf);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
}

.sidebar-footer {
  margin-top: auto;
  padding: 8px;
  display: flex;
  justify-content: center;
}
</style>
