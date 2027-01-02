<template>
  <section class="groups">
    <n-button
      text
      @click="edit()"
    >
      ＋ 新建分类
    </n-button>
    <div
      v-for="item in categories"
      :key="item.id"
      class="group"
    >
      <n-button
        text
        :type="books.group === item.id ? 'primary' : 'default'"
        @click="books.group = books.group === item.id ? '' : item.id"
      >
        {{ item.name }}
      </n-button>
      <n-button
        text
        @click="edit(item)"
      >
        管理
      </n-button>
    </div>
    <n-button
      v-if="books.group"
      text
      @click="books.group = ''"
    >
      清除分类筛选
    </n-button>
    <n-modal
      v-model:show="visible"
      preset="card"
      title="管理分类"
      style="width: 460px"
    >
      <n-space vertical>
        <n-input
          v-model:value="name"
          placeholder="分类名称"
          :maxlength="50"
        />
        <n-select
          v-model:value="selected"
          multiple
          filterable
          placeholder="选择要归入的书籍"
          :options="options"
        />
        <n-space>
          <n-button
            type="primary"
            :loading="busy"
            :disabled="!name.trim()"
            @click="save(false)"
          >
            保存
          </n-button>
          <n-popconfirm
            v-if="id"
            @positive-click="save(true)"
          >
            <template #trigger>
              <n-button
                type="error"
                :disabled="busy"
              >
                删除分类
              </n-button>
            </template>
            仅删除分类，保留书籍
          </n-popconfirm>
        </n-space>
      </n-space>
    </n-modal>
  </section>
</template>
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useMessage } from 'naive-ui'
import { invoke } from '@tauri-apps/api/core'
import { getDb } from '@/db'
import { useBookStore } from '@/stores/bookStore'
type Category = { id: string; name: string }
const books = useBookStore()
const message = useMessage()
const categories = ref<Category[]>([])
const visible = ref(false)
const busy = ref(false)
const name = ref('')
const id = ref('')
const selected = ref<string[]>([])
const options = computed(() => books.books.map(b => ({ label: b.title, value: b.id })))
async function load() {
  const db = await getDb()
  categories.value = await db.query('categories')
  books.assignments = await db.query('assignments')
  if (!categories.value.some(c => c.id === books.group)) books.group = ''
}
onMounted(() => load().catch(e => message.error(String(e))))
function edit(item?: Category) {
  id.value = item?.id ?? ''
  name.value = item?.name ?? ''
  selected.value = books.assignments.filter(a => a.categoryId === id.value).map(a => a.bookId)
  visible.value = true
}
async function save(remove: boolean) {
  if (busy.value) return
  busy.value = true
  try {
    const db = await getDb()
    if (remove) await db.query('deleteCategory', [id.value])
    else await invoke('assign', { category: id.value || crypto.randomUUID(), name: name.value.trim(), books: selected.value })
    await load()
    visible.value = false
  } catch (e) { message.error('请检查分类名是否重复。' + String(e)) }
  finally { busy.value = false }
}
</script>
<style scoped>
.groups { margin: 12px; display: grid; gap: 12px; }
.group { display: flex; justify-content: space-between; gap: 8px; }
.group :first-child { white-space: normal; overflow-wrap: anywhere; }
</style>
