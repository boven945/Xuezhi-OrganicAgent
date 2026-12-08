<script setup lang="ts">
/**
 * 命令面板（Cmd/Ctrl + K）。
 *
 * 调研结论：2026 年主流工作台（Linear / Vercel / Raycast）把命令面板当作
 * 主导航之外的「第二入口」——键盘可达、带分组、可搜索，减少在多层菜单里找功能。
 * 这里只做「跳到哪」与「做什么」，不承载内容展示。
 */
import { computed, nextTick, ref, watch } from 'vue'

export interface CommandItem {
  id: string
  label: string
  hint?: string
  group: string
  icon?: string
  run: () => void
}

const props = defineProps<{ open: boolean; commands: CommandItem[] }>()
const emit = defineEmits<{ (e: 'close'): void }>()

const query = ref('')
const active = ref(0)
const input = ref<HTMLInputElement | null>(null)

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return props.commands
  return props.commands.filter((c) =>
    `${c.label} ${c.hint ?? ''} ${c.group}`.toLowerCase().includes(q),
  )
})

const groups = computed(() => {
  const map = new Map<string, CommandItem[]>()
  for (const c of filtered.value) {
    const list = map.get(c.group) ?? []
    list.push(c)
    map.set(c.group, list)
  }
  return Array.from(map.entries())
})

function move(delta: number): void {
  const n = filtered.value.length
  if (!n) return
  active.value = (active.value + delta + n) % n
}

function run(item: CommandItem): void {
  item.run()
  emit('close')
  query.value = ''
  active.value = 0
}

function onKey(event: KeyboardEvent): void {
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    move(1)
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    move(-1)
  } else if (event.key === 'Enter') {
    event.preventDefault()
    const item = filtered.value[active.value]
    if (item) run(item)
  } else if (event.key === 'Escape') {
    event.preventDefault()
    emit('close')
  }
}

watch(
  () => props.open,
  async (open) => {
    if (!open) return
    query.value = ''
    active.value = 0
    await nextTick()
    input.value?.focus()
  },
)
watch(query, () => {
  active.value = 0
})
</script>

<template>
  <div v-if="open" class="palette">
    <div class="palette__backdrop" @click="emit('close')" />
    <div class="palette__panel" role="dialog" aria-modal="true" aria-label="命令面板" @keydown="onKey">
      <div class="palette__search">
        <span class="palette__lens" aria-hidden="true">⌕</span>
        <input
          ref="input"
          v-model="query"
          type="text"
          placeholder="搜索功能或输入命令…"
          aria-label="搜索命令"
          autocomplete="off"
        />
        <kbd>ESC</kbd>
      </div>
      <div class="palette__list">
        <template v-for="[name, items] in groups" :key="name">
          <div class="palette__group">{{ name }}</div>
          <button
            v-for="item in items"
            :key="item.id"
            type="button"
            class="palette__item"
            :class="{ 'palette__item--active': filtered[active]?.id === item.id }"
            @click="run(item)"
          >
            <span class="palette__icon" aria-hidden="true">{{ item.icon ?? '›' }}</span>
            <span class="palette__label">{{ item.label }}</span>
            <span v-if="item.hint" class="palette__hint">{{ item.hint }}</span>
          </button>
        </template>
        <p v-if="!filtered.length" class="palette__empty">没有匹配的命令</p>
      </div>
      <div class="palette__footer">
        <kbd>↑</kbd><kbd>↓</kbd> 选择 <kbd>↵</kbd> 执行
      </div>
    </div>
  </div>
</template>

<style scoped>
.palette {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: flex;
  justify-content: center;
  align-items: flex-start;
  padding: 12vh 1rem 1rem;
}
.palette__backdrop {
  position: absolute;
  inset: 0;
  background: rgb(2 19 31 / 46%);
}
.palette__panel {
  position: relative;
  width: min(36rem, 100%);
  max-height: 70vh;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border-strong);
  border-radius: 0.875rem;
  background: var(--surface);
  overflow: hidden;
  color: var(--text);
}
.palette__search {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.85rem 1rem;
  border-bottom: 1px solid var(--border);
}
.palette__lens {
  font-size: 1.1rem;
  color: var(--accent);
}
.palette__search input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 0.95rem;
}
.palette__search input::placeholder {
  color: var(--text-muted);
}
kbd {
  border: 1px solid var(--border);
  border-radius: 0.25rem;
  padding: 0.0625rem 0.3rem;
  font-family: var(--font-mono);
  font-size: 0.65rem;
  color: var(--text-muted);
}
.palette__list {
  overflow-y: auto;
  padding: 0.5rem;
}
.palette__group {
  padding: 0.55rem 0.6rem 0.3rem;
  font-size: 0.6875rem;
  letter-spacing: 0.06em;
  color: var(--text-muted);
}
.palette__item {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  width: 100%;
  padding: 0.5rem 0.6rem;
  border: 0;
  border-radius: 0.4rem;
  background: transparent;
  color: var(--text);
  text-align: left;
  font: inherit;
  font-size: 0.8125rem;
  cursor: pointer;
}
.palette__item--active {
  background: var(--surface-2);
  box-shadow: inset 2px 0 0 var(--accent);
}
.palette__icon {
  display: grid;
  place-items: center;
  width: 1.4rem;
  flex: none;
  color: var(--accent);
}
.palette__label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.palette__hint {
  margin-left: auto;
  color: var(--text-muted);
  font-size: 0.7rem;
  white-space: nowrap;
}
.palette__empty {
  padding: 1.5rem;
  text-align: center;
  color: var(--text-muted);
  font-size: 0.8125rem;
}
.palette__footer {
  padding: 0.5rem 1rem;
  border-top: 1px solid var(--border);
  color: var(--text-muted);
  font-size: 0.6875rem;
}
@media (max-width: 520px) {
  .palette {
    padding-top: 5vh;
  }
}
</style>
