import { defineStore } from 'pinia'
import { ref } from 'vue'

export const useUiStore = defineStore('ui', () => {
  const sidebarOpen = ref(true)
  const sidebarWidth = ref(240)
  const isFullscreen = ref(false)
  const activeDialog = ref<string | null>(null)
  const globalSearchOpen = ref(false)

  function toggleSidebar(): void {
    sidebarOpen.value = !sidebarOpen.value
  }

  function setSidebarWidth(width: number): void {
    sidebarWidth.value = width
  }

  function openDialog(name: string): void {
    activeDialog.value = name
  }

  function closeDialog(): void {
    activeDialog.value = null
  }

  function toggleFullscreen(): void {
    isFullscreen.value = !isFullscreen.value
  }

  return {
    sidebarOpen, sidebarWidth, isFullscreen, activeDialog, globalSearchOpen,
    toggleSidebar, setSidebarWidth, openDialog, closeDialog, toggleFullscreen,
  }
})
