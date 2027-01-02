<template>
  <n-config-provider
    :locale="locale === 'en' ? enUS : zhCN"
    :date-locale="locale === 'en' ? dateEnUS : dateZhCN"
    :theme="themeStore.resolvedTheme === 'dark' ? darkTheme : null"
    :theme-overrides="themeOverrides"
  >
    <n-message-provider>
      <n-dialog-provider>
        <n-notification-provider>
          <StorageNotice />
          <router-view />
        </n-notification-provider>
      </n-dialog-provider>
    </n-message-provider>
  </n-config-provider>
</template>

<script setup lang="ts">
import { watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import StorageNotice from '@/components/common/StorageNotice.vue'
import { darkTheme, zhCN, dateZhCN, enUS, dateEnUS } from 'naive-ui'
import { useI18n } from 'vue-i18n'
import { useThemeStore } from '@/stores/themeStore'

const { locale, t } = useI18n()
const route = useRoute()
watchEffect(() => {
  document.documentElement.lang = locale.value
  const key = route.name === 'reader' ? 'settings.reading' : 'nav.' + String(route.name || 'bookshelf')
  document.title = t(key) + ' - Sunny Read'
})
const themeStore = useThemeStore()
themeStore.initTheme()
if (localStorage.getItem('app-language') === 'en') locale.value = 'en'

const themeOverrides = {
  common: {
    primaryColor: '#4a90d9',
    primaryColorHover: '#5aa0e9',
  },
}
</script>
