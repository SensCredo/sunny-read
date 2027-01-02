<template>
  <div class="app-sidebar-inner">
    <div class="sidebar-header">
      <h1 class="sidebar-logo">
        <n-icon
          size="24"
          color="#4a90d9"
        >
          <BookOutline />
        </n-icon>
        <span class="logo-text">{{ tr('app.subtitle') }}</span>
      </h1>
    </div>
    <nav :aria-label="tr('ui.navigation')">
      <button
        v-for="item in menuOptions"
        :key="item.key"
        class="nav-item"
        :aria-current="currentRoute === item.key ? 'page' : undefined"
        @click="navigateTo(item.key)"
      >
        <component :is="item.icon" /> {{ item.label }}
      </button>
    </nav>
    <div class="sidebar-footer">
      <n-button
        size="small"
        quaternary
        :aria-label="tr('ui.toggleTheme')"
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
import { tr } from '@/i18n'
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

const menuOptions = computed(() => [
  { label: tr('nav.bookshelf'), key: '/', icon: renderIcon(BookOutline) },
  { label: tr('nav.library'), key: '/library', icon: renderIcon(LibraryOutline) },
  { label: tr('nav.notes'), key: '/notes', icon: renderIcon(PencilOutline) },
  { label: tr('nav.bookmarks'), key: '/bookmarks', icon: renderIcon(BookmarkOutline) },
  { label: tr('nav.statistics'), key: '/statistics', icon: renderIcon(StatsChartOutline) },
  { label: tr('nav.settings'), key: '/settings', icon: renderIcon(SettingsOutline) },
])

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
