<script setup lang="ts">
/**
 * 应用外壳：工作台布局。
 *
 * ## 信息架构（2026-12 重构）
 *
 * 一级导航从 6 个平铺入口收敛为 4 个，二级功能用分段控件收纳：
 * - AI 对话：检索讲义作答，来源证据在右栏
 * - 知识学习：反应路径 / 掌握图谱
 * - 分子实验室：结构解析 / 反应机理（原独立「反应机理」入口并入）
 * - 题库训练：自建题库 / 判分练习（原「习题」入口并入）
 *
 * 依据调研：侧边栏优先、安静的 chrome（1px 细线、单一强调色）、
 * 渐进披露（二级功能默认折叠进分段控件）、命令面板作为第二导航入口。
 *
 * 刻意不引入 vue-router：视图互斥显示，路由会引入无意义的刷新状态。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { searchWebSources } from './api/client'
import AskView from './components/AskView.vue'
import CommandPalette, { type CommandItem } from './components/CommandPalette.vue'
import ExerciseBankView from './components/ExerciseBankView.vue'
import LearningHubView from './components/LearningHubView.vue'
import MoleculeView from './components/MoleculeView.vue'
import QuizPractice from './components/QuizPractice.vue'
import ReactionMechanism from './components/ReactionMechanism.vue'
import { exercises } from './data/exerciseBank'
import { useAskStore, useHealthStore } from './stores'
import type { WebSourceItem } from './types/api'

type Workspace = 'ask' | 'learn' | 'molecule' | 'practice'
type LearningPanel = 'reaction' | 'knowledge'
type MoleculeTab = 'structure' | 'mechanism'
type PracticeTab = 'bank' | 'graded'

const workspace = ref<Workspace>('ask')
const learningPanel = ref<LearningPanel>('reaction')
const moleculeTab = ref<MoleculeTab>('structure')
const practiceTab = ref<PracticeTab>('bank')
const sidebarOpen = ref(false)
const paletteOpen = ref(false)
const ask = useAskStore()
const health = useHealthStore()
const webSources = ref<WebSourceItem[]>([])
const sourceState = ref<'idle' | 'loading' | 'ready' | 'offline'>('idle')
const sourceMessage = ref('输入问题后自动联网检索')
let sourceTimer: ReturnType<typeof setTimeout> | undefined
let sourceController: AbortController | undefined

const navItems: { id: Workspace; label: string; aria: string; icon: string }[] = [
  { id: 'ask', label: 'AI 对话', aria: '学习问答', icon: 'chat' },
  { id: 'learn', label: '知识学习', aria: '知识学习', icon: 'book' },
  { id: 'molecule', label: '分子实验室', aria: '分子与反应机理', icon: 'flask' },
  { id: 'practice', label: '题库训练', aria: '练习与判分', icon: 'quiz' },
]

const pageMeta = computed(() => {
  switch (workspace.value) {
    case 'learn':
      return { eyebrow: '知识学习', title: '从知识关系走向反应应用', desc: '查看知识依赖，或用反应路径练习检验真实掌握情况。' }
    case 'molecule':
      return moleculeTab.value === 'mechanism'
        ? { eyebrow: '分子实验室 / 反应机理', title: '断键成键，分步演示', desc: '机理动画由本地化学引擎生成；选择反应后拖动进度观察每一步。' }
        : { eyebrow: '分子实验室 / 结构解析', title: '分子结构与官能团', desc: '输入 SMILES 用 RDKit 在本机解析，不调用大模型。' }
    case 'practice':
      return practiceTab.value === 'graded'
        ? { eyebrow: '题库训练 / 判分练习', title: '后端判分与错题讲解', desc: '提交后由后端确定性判分，错题讲解可降级到题库解析。' }
        : { eyebrow: '题库训练 / 自建题库', title: '选择与填空练习', desc: '题目自建、部分模板扩写，须经化学教师审核后用于教学。' }
    default:
      return { eyebrow: 'AI 对话', title: '有机化学问答', desc: '检索讲义作答，逐条标注来源；联网结果仅作补充参考。' }
  }
})

const title = computed(() => navItems.find((item) => item.id === workspace.value)?.label ?? '')
const recentHistory = computed(() => [...ask.history].reverse().slice(0, 5))

/** 顶栏状态点：结论面始终可见，详情折叠在问答页的健康徽章里。 */
const healthTone = computed(() => {
  if (health.reachable === false) return 'err'
  if (health.status === 'ok') return 'ok'
  if (health.status === 'degraded' && health.isLocalKnowledgeMode) return 'ok'
  return 'warn'
})
const healthText = computed(() => {
  if (health.reachable === false) return '后端未连接'
  if (health.status === 'ok') return '服务正常'
  if (health.status === 'degraded' && health.isLocalKnowledgeMode) return '本地知识模式'
  if (health.status === 'degraded') return '部分降级'
  return '服务异常'
})

function openWorkspace(next: Workspace): void {
  workspace.value = next
  sidebarOpen.value = false
}
function newConversation(): void {
  ask.stop()
  ask.reset()
  ask.question = ''
  openWorkspace('ask')
}
function useHistory(item: { question: string; explanation: string }): void {
  ask.reset()
  ask.question = item.question
  ask.explanation = item.explanation
  openWorkspace('ask')
}
function openLearning(panel: LearningPanel): void {
  learningPanel.value = panel
  openWorkspace('learn')
}
function openMolecule(tab: MoleculeTab): void {
  moleculeTab.value = tab
  openWorkspace('molecule')
}
function openPractice(tab: PracticeTab): void {
  practiceTab.value = tab
  openWorkspace('practice')
}

const commands = computed<CommandItem[]>(() => [
  { id: 'nav-ask', label: 'AI 对话', hint: '检索讲义作答', group: '前往', icon: '◫', run: () => openWorkspace('ask') },
  { id: 'nav-learn', label: '知识学习', hint: '路径与图谱', group: '前往', icon: '◈', run: () => openWorkspace('learn') },
  { id: 'nav-molecule', label: '分子实验室', hint: '结构解析', group: '前往', icon: '⬡', run: () => openMolecule('structure') },
  { id: 'nav-practice', label: '题库训练', hint: '自建题库', group: '前往', icon: '✓', run: () => openPractice('bank') },
  { id: 'sub-mechanism', label: '反应机理动画', hint: '断键成键', group: '工具', icon: '↻', run: () => openMolecule('mechanism') },
  { id: 'sub-graph', label: '知识掌握图谱', hint: '证据驱动', group: '工具', icon: '◇', run: () => openLearning('knowledge') },
  { id: 'sub-path', label: '反应路径探索', hint: '条件选择', group: '工具', icon: '⌁', run: () => openLearning('reaction') },
  { id: 'sub-graded', label: '判分练习', hint: '后端判分', group: '工具', icon: '✎', run: () => openPractice('graded') },
  { id: 'new-chat', label: '新建对话', hint: '清空当前问答', group: '操作', icon: '＋', run: newConversation },
  ...recentHistory.value.map((item, index) => ({
    id: `history-${index}`,
    label: item.question,
    hint: '历史对话',
    group: '最近对话',
    icon: '▣',
    run: () => useHistory(item),
  })),
])

function onGlobalKey(event: KeyboardEvent): void {
  const modifier = event.metaKey || event.ctrlKey
  if (modifier && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    paletteOpen.value = !paletteOpen.value
  } else if (event.key === 'Escape' && paletteOpen.value) {
    paletteOpen.value = false
  }
}

/**
 * 融合桥：知识图谱的「前往路径练习」派发 xuezhi-learning-panel。
 * 工作台模式下 AskView 的学习深化区隐藏，由外壳接住并切到知识学习中心。
 */
function onLearningPanel(event: Event): void {
  const panel = (event as CustomEvent).detail
  if (panel === 'reaction' || panel === 'knowledge') openLearning(panel)
}

async function updateWebSources(query: string): Promise<void> {
  sourceController?.abort()
  const controller = new AbortController()
  sourceController = controller
  sourceState.value = 'loading'
  sourceMessage.value = '正在根据当前问题联网检索…'
  try {
    const result = await searchWebSources(query, controller.signal)
    if (controller.signal.aborted || ask.question.trim() !== query) return
    webSources.value = result.sources
    sourceState.value = result.live ? 'ready' : 'offline'
    sourceMessage.value = result.sources.length
      ? `已找到 ${result.sources.length} 条相关来源`
      : result.message || '暂未找到相关在线来源'
  } catch {
    if (controller.signal.aborted) return
    webSources.value = []
    sourceState.value = 'offline'
    sourceMessage.value = '联网检索暂不可用，已回退到本地知识库'
  }
}

watch(
  () => ask.question,
  (value) => {
    if (sourceTimer) clearTimeout(sourceTimer)
    sourceController?.abort()
    webSources.value = []
    const query = value.trim()
    if (query.length < 2) {
      sourceState.value = 'idle'
      sourceMessage.value = '输入问题后自动联网检索'
      return
    }
    sourceState.value = 'loading'
    sourceMessage.value = '问题已变化，准备更新来源…'
    sourceTimer = setTimeout(() => void updateWebSources(query), 450)
  },
  { immediate: true },
)

/** Agent 命中机理时自动进入分子实验室的机理模式（保留 P4 联动）。 */
watch(
  () => ask.mechanismReactionId,
  (id) => {
    if (id) openMolecule('mechanism')
  },
)

onMounted(() => {
  window.addEventListener('keydown', onGlobalKey)
  window.addEventListener('xuezhi-learning-panel', onLearningPanel)
})
onBeforeUnmount(() => {
  if (sourceTimer) clearTimeout(sourceTimer)
  sourceController?.abort()
  window.removeEventListener('keydown', onGlobalKey)
  window.removeEventListener('xuezhi-learning-panel', onLearningPanel)
})
</script>

<template>
  <div class="shell">
    <aside class="sidebar" :class="{ 'sidebar--open': sidebarOpen }">
      <div class="brand">
        <span class="brand__mark" aria-hidden="true">O</span>
        <span class="brand__text"><strong>学智有机</strong><small>有机化学智能诊断</small></span>
      </div>

      <button type="button" class="new-chat" @click="newConversation">
        <span aria-hidden="true">＋</span> 新建对话
      </button>

      <section class="side-section">
        <h2 class="side-title">工作区</h2>
        <nav class="side-list" aria-label="工作区导航">
          <button
            v-for="item in navItems"
            :key="item.id"
            type="button"
            :class="{ 'side-item--active': workspace === item.id }"
            :aria-current="workspace === item.id ? 'page' : undefined"
            @click="openWorkspace(item.id)"
          >
            <span class="side-icon" aria-hidden="true">{{ item.icon === 'chat' ? '◫' : item.icon === 'book' ? '◈' : item.icon === 'flask' ? '⬡' : '✓' }}</span>
            <span>{{ item.label }}</span>
          </button>
        </nav>
      </section>

      <section class="side-section">
        <h2 class="side-title">快捷工具</h2>
        <nav class="side-list side-list--quiet" aria-label="快捷工具">
          <button type="button" @click="openMolecule('structure')"><span class="side-icon" aria-hidden="true">⌬</span><span>分子结构解析</span></button>
          <button type="button" @click="openMolecule('mechanism')"><span class="side-icon" aria-hidden="true">↻</span><span>反应机理动画</span></button>
          <button type="button" @click="openLearning('reaction')"><span class="side-icon" aria-hidden="true">⌁</span><span>反应路径探索</span></button>
          <button type="button" @click="openLearning('knowledge')"><span class="side-icon" aria-hidden="true">◇</span><span>知识掌握图谱</span></button>
          <button type="button" @click="openPractice('graded')"><span class="side-icon" aria-hidden="true">✎</span><span>判分练习</span></button>
        </nav>
      </section>

      <section v-if="recentHistory.length" class="side-section">
        <h2 class="side-title">最近对话 <small>{{ recentHistory.length }}</small></h2>
        <nav class="side-list side-list--quiet" aria-label="最近对话">
          <button v-for="(item, index) in recentHistory" :key="index" type="button" @click="useHistory(item)">
            <span class="side-icon" aria-hidden="true">▣</span><span>{{ item.question }}</span>
          </button>
        </nav>
      </section>

      <p class="sidebar__foot">按 <kbd>Ctrl</kbd> + <kbd>K</kbd> 快速跳转</p>
    </aside>
    <button v-if="sidebarOpen" class="sidebar-mask" aria-label="关闭菜单" @click="sidebarOpen = false" />

    <header class="topbar">
      <button type="button" class="menu-toggle" aria-label="打开菜单" @click="sidebarOpen = !sidebarOpen">☰</button>
      <div class="crumb"><span>学智有机</span><span aria-hidden="true">/</span><strong>{{ title }}</strong></div>
      <nav class="topnav" role="tablist" aria-label="主要功能">
        <button
          v-for="item in navItems"
          :key="item.id"
          type="button"
          role="tab"
          :aria-label="item.aria"
          :aria-selected="workspace === item.id"
          :class="{ active: workspace === item.id }"
          @click="openWorkspace(item.id)"
        >{{ item.label }}</button>
      </nav>
      <div class="topbar__actions">
        <button type="button" class="status" :data-tone="healthTone" :title="healthText" @click="openWorkspace('ask')">
          <span class="status__dot" aria-hidden="true" />{{ healthText }}
        </button>
        <button type="button" class="cmd" aria-label="打开命令面板" @click="paletteOpen = true">
          <span aria-hidden="true">⌕</span><kbd>Ctrl K</kbd>
        </button>
        <span class="user-avatar" aria-hidden="true">学</span>
      </div>
    </header>

    <div class="workspace">
      <main class="workspace__main">
        <header class="page-head">
          <div>
            <p class="page-head__eyebrow">{{ pageMeta.eyebrow }}</p>
            <h1 class="page-head__title">{{ pageMeta.title }}</h1>
            <p class="page-head__desc">{{ pageMeta.desc }}</p>
          </div>
          <div class="page-head__actions">
            <button v-if="workspace === 'ask'" type="button" class="ghost" @click="newConversation">新建对话</button>
            <button v-else type="button" class="ghost" @click="openWorkspace('ask')">返回问答</button>
          </div>
        </header>

        <div v-if="workspace === 'learn'" class="segmented" role="tablist" aria-label="知识学习模式">
          <button role="tab" :aria-selected="learningPanel === 'reaction'" :class="{ active: learningPanel === 'reaction' }" @click="learningPanel = 'reaction'">反应路径</button>
          <button role="tab" :aria-selected="learningPanel === 'knowledge'" :class="{ active: learningPanel === 'knowledge' }" @click="learningPanel = 'knowledge'">掌握图谱</button>
        </div>
        <div v-else-if="workspace === 'molecule'" class="segmented" role="tablist" aria-label="分子实验室模式">
          <button role="tab" :aria-selected="moleculeTab === 'structure'" :class="{ active: moleculeTab === 'structure' }" @click="moleculeTab = 'structure'">结构解析</button>
          <button role="tab" :aria-selected="moleculeTab === 'mechanism'" :class="{ active: moleculeTab === 'mechanism' }" @click="moleculeTab = 'mechanism'">反应机理</button>
        </div>
        <div v-else-if="workspace === 'practice'" class="segmented" role="tablist" aria-label="题库训练模式">
          <button role="tab" :aria-selected="practiceTab === 'bank'" :class="{ active: practiceTab === 'bank' }" @click="practiceTab = 'bank'">自建题库 <small>{{ exercises.length }}</small></button>
          <button role="tab" :aria-selected="practiceTab === 'graded'" :class="{ active: practiceTab === 'graded' }" @click="practiceTab = 'graded'">判分练习</button>
        </div>

        <div class="view-slot">
          <AskView v-if="workspace === 'ask'" shell-mode />
          <LearningHubView v-else-if="workspace === 'learn'" v-model:panel="learningPanel" />
          <MoleculeView v-else-if="workspace === 'molecule' && moleculeTab === 'structure'" />
          <ReactionMechanism v-else-if="workspace === 'molecule'" :reaction-id="ask.mechanismReactionId" />
          <ExerciseBankView v-else-if="workspace === 'practice' && practiceTab === 'bank'" />
          <QuizPractice v-else />
        </div>

        <footer class="app__footer">
          <p>
            答复由大模型生成，可能存在错误。关键知识点请以教材为准。
            <span class="app__disclaimer">内容待化学教师审核</span>
          </p>
        </footer>
      </main>

      <aside class="context-rail">
        <section class="rail-card">
          <header>
            <span class="rail-icon" aria-hidden="true">▱</span><h2>知识来源</h2>
            <small class="source-live" :data-state="sourceState">
              {{ sourceState === 'ready' ? '联网' : sourceState === 'loading' ? '检索中' : sourceState === 'offline' ? '本地' : '待检索' }}
            </small>
          </header>
          <div class="source-cards">
            <a
              v-for="source in webSources"
              :key="source.url"
              :href="source.url"
              target="_blank"
              rel="noopener noreferrer"
              :title="source.snippet"
            >
              <span aria-hidden="true">▤</span>
              <div><strong>{{ source.title }}</strong><small>{{ source.provider }} · {{ source.snippet || '点击查看原文' }}</small></div>
              <b aria-hidden="true">↗</b>
            </a>
            <template v-if="!webSources.length && sourceState === 'offline' && ask.sources.length">
              <div v-for="source in ask.sources.slice(0, 3)" :key="source.source_id + source.locator" class="source-local">
                <span aria-hidden="true">▤</span>
                <div><strong>{{ source.title }}</strong><small>本地知识库 · {{ source.locator || source.version || '问答检索结果' }}</small></div>
              </div>
            </template>
            <div v-if="!webSources.length && !(sourceState === 'offline' && ask.sources.length)" class="source-empty" :data-state="sourceState">
              <span v-if="sourceState === 'loading'" class="source-spinner" aria-hidden="true" />
              <span>{{ sourceMessage }}</span>
            </div>
          </div>
        </section>
        <section class="rail-card">
          <header><span class="rail-icon" aria-hidden="true">⌘</span><h2>相关概念</h2></header>
          <div class="concepts">
            <button @click="openLearning('knowledge')">官能团与性质</button>
            <button @click="openLearning('reaction')">反应条件</button>
            <button @click="openMolecule('structure')">同分异构</button>
            <button @click="openPractice('bank')">实验鉴别</button>
            <button @click="openMolecule('mechanism')">有机合成</button>
          </div>
        </section>
        <section class="rail-card rail-card--extend">
          <header><span class="rail-icon" aria-hidden="true">◆</span><h2>拓展学习</h2></header>
          <button type="button" @click="openLearning('reaction')">
            <span class="study-thumb study-thumb--lab" aria-hidden="true">⌁</span>
            <div><strong>反应路径挑战</strong><small>条件选择 · 步骤解释</small></div><b aria-hidden="true">›</b>
          </button>
          <button type="button" @click="openMolecule('mechanism')">
            <span class="study-thumb study-thumb--lab" aria-hidden="true">↻</span>
            <div><strong>反应机理动画</strong><small>断键成键 · 分步演示</small></div><b aria-hidden="true">›</b>
          </button>
          <button type="button" @click="openPractice('bank')">
            <span class="study-thumb study-thumb--quiz" aria-hidden="true">✓</span>
            <div><strong>{{ exercises.length }} 题专项训练</strong><small>选择 · 填空 · 即时解析</small></div><b aria-hidden="true">›</b>
          </button>
        </section>
      </aside>
    </div>

    <CommandPalette :open="paletteOpen" :commands="commands" @close="paletteOpen = false" />
  </div>
</template>

<style scoped>
.shell {
  min-height: 100vh;
  display: grid;
  grid-template-columns: 15rem minmax(0, 1fr);
  grid-template-rows: 3.5rem minmax(0, 1fr);
  background: var(--app-bg);
}

/* 侧边栏：品牌锚点保留，去掉装饰性光晕与大字，靠 1px 细线分区。 */
.sidebar {
  grid-row: 1 / -1;
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
  min-height: 100vh;
  padding: 1.1rem 0.9rem;
  background: #0d2b3e;
  color: #e7f4f3;
  border-right: 1px solid #1d4459;
  overflow-y: auto;
  z-index: 30;
}
.brand { display: flex; align-items: center; gap: 0.65rem; padding: 0.3rem 0.4rem; }
.brand__mark {
  display: grid; place-items: center; width: 2rem; height: 2rem; flex: none;
  border: 1px solid #3ec5b8; border-radius: 0.5rem;
  color: #7ce0d5; font-weight: 600; font-size: 0.9rem;
}
.brand__text { display: grid; line-height: 1.3; }
.brand__text strong { font-size: 0.95rem; letter-spacing: 0.04em; }
.brand__text small { font-size: 0.65rem; color: #8fb6bf; }
.new-chat {
  display: flex; align-items: center; justify-content: center; gap: 0.4rem;
  min-height: 2.4rem; border: 1px solid #35b6a9; border-radius: 0.5rem;
  background: #15988e; color: #fff; font: inherit; font-size: 0.82rem; font-weight: 500; cursor: pointer;
}
.new-chat:hover { background: #1aa99e; }
.side-section { display: grid; gap: 0.35rem; }
.side-title {
  margin: 0 0 0.25rem; padding: 0 0.45rem;
  font-size: 0.68rem; font-weight: 500; letter-spacing: 0.1em; color: #86aeb8;
}
.side-title small { font-weight: 400; }
.side-list { display: grid; gap: 0.1rem; }
.side-list button {
  display: flex; align-items: center; gap: 0.6rem; width: 100%; min-width: 0;
  min-height: 2.1rem; padding: 0.35rem 0.5rem;
  border: 1px solid transparent; border-radius: 0.4rem;
  background: transparent; color: #c6dde1; text-align: left; font: inherit; font-size: 0.78rem; cursor: pointer;
}
.side-list button:hover { background: #16405a; color: #fff; }
.side-list button.side-item--active { background: #17475e; border-color: #2b6d78; color: #fff; }
.side-list button span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.side-icon { display: grid; place-items: center; width: 1.1rem; flex: none; color: #6ed1c6; }
.side-list--quiet button { color: #a9c6cd; }
.sidebar__foot { margin-top: auto; padding: 0.6rem 0.45rem 0; font-size: 0.65rem; color: #7ea3ad; }
.sidebar__foot kbd {
  border: 1px solid #2d586b; border-radius: 0.2rem; padding: 0.05rem 0.3rem;
  font-family: var(--font-mono); font-size: 0.62rem;
}

/* 顶栏：安静的 chrome，1px 底边，状态与命令入口常驻。 */
.topbar {
  grid-column: 2;
  display: flex; align-items: center; gap: 1rem;
  padding: 0 1.25rem; border-bottom: 1px solid var(--border);
  background: var(--surface);
}
.crumb { display: flex; align-items: center; gap: 0.4rem; font-size: 0.75rem; color: var(--text-muted); white-space: nowrap; }
.crumb strong { color: var(--text); font-weight: 500; }
.topnav { display: flex; align-items: stretch; gap: 0.15rem; height: 100%; margin-left: auto; }
.topnav button {
  display: flex; align-items: center; padding: 0 0.7rem;
  border: 0; border-bottom: 2px solid transparent;
  background: transparent; color: var(--text-muted);
  font: inherit; font-size: 0.8rem; cursor: pointer; white-space: nowrap;
}
.topnav button:hover { color: var(--text); }
.topnav button.active { color: var(--accent); border-bottom-color: var(--accent); font-weight: 500; }
.topbar__actions { display: flex; align-items: center; gap: 0.6rem; }
.status {
  display: flex; align-items: center; gap: 0.35rem;
  border: 1px solid var(--border); border-radius: 1rem;
  background: var(--surface-2); color: var(--text-secondary);
  font: inherit; font-size: 0.68rem; padding: 0.2rem 0.5rem; cursor: pointer; white-space: nowrap;
}
.status__dot { width: 0.4rem; height: 0.4rem; border-radius: 50%; background: var(--text-muted); flex: none; }
.status[data-tone='ok'] .status__dot { background: var(--success); }
.status[data-tone='warn'] .status__dot { background: var(--warning); }
.status[data-tone='err'] .status__dot { background: var(--danger); }
.cmd {
  display: flex; align-items: center; gap: 0.4rem;
  border: 1px solid var(--border); border-radius: 0.35rem;
  background: var(--surface); color: var(--text-muted);
  font: inherit; font-size: 0.8rem; padding: 0.22rem 0.45rem; cursor: pointer;
}
.cmd kbd { border: 0; font-family: var(--font-mono); font-size: 0.65rem; }
.user-avatar {
  display: grid; place-items: center; width: 1.8rem; height: 1.8rem; flex: none;
  border: 1px solid var(--border); border-radius: 50%;
  background: var(--surface-2); color: var(--accent); font-size: 0.75rem; font-weight: 500;
}
.menu-toggle { display: none; }

/* 工作区：页面头部 + 分段控件 + 内容插槽，层级靠表面与 1px 线。 */
.workspace {
  grid-column: 2;
  display: grid; grid-template-columns: minmax(0, 1fr) 22rem;
  gap: 1rem; min-width: 0; padding: 1rem 1.25rem 1.5rem;
}
.workspace__main {
  min-width: 0; padding: 1.25rem 1.4rem;
  border: 1px solid var(--border); border-radius: 0.75rem;
  background: var(--surface);
}
.page-head {
  display: flex; align-items: flex-start; justify-content: space-between; gap: 1rem;
  padding-bottom: 0.9rem; margin-bottom: 0.9rem; border-bottom: 1px solid var(--border);
}
.page-head__eyebrow { margin: 0 0 0.25rem; color: var(--accent); font-size: 0.68rem; font-weight: 500; letter-spacing: 0.06em; }
.page-head__title { margin: 0; font-size: 1.15rem; font-weight: 500; letter-spacing: -0.01em; }
.page-head__desc { margin: 0.3rem 0 0; color: var(--text-muted); font-size: 0.76rem; line-height: 1.5; }
.ghost {
  flex: none; border: 1px solid var(--border); border-radius: 0.375rem;
  background: var(--surface); color: var(--text-secondary);
  font: inherit; font-size: 0.75rem; padding: 0.35rem 0.65rem; cursor: pointer;
}
.ghost:hover { border-color: var(--accent); color: var(--accent); }
.segmented {
  display: inline-flex; gap: 0.15rem; padding: 0.2rem; margin-bottom: 1rem;
  border: 1px solid var(--border); border-radius: 0.5rem; background: var(--surface-2);
}
.segmented button {
  border: 0; border-radius: 0.35rem; padding: 0.35rem 0.8rem;
  background: transparent; color: var(--text-muted); font: inherit; font-size: 0.78rem; cursor: pointer;
}
.segmented button:hover { color: var(--text); }
.segmented button.active { background: var(--surface); color: var(--accent); box-shadow: 0 0 0 1px var(--border); font-weight: 500; }
.segmented small { font-size: 0.65rem; color: var(--text-muted); }
.view-slot { min-width: 0; }
.app__footer { border-top: 1px solid var(--border); margin-top: 1.25rem; padding-top: 0.6rem; font-size: 0.68rem; color: var(--text-muted); line-height: 1.6; }
.app__footer p { margin: 0; }
.app__disclaimer { display: inline-block; margin-left: 0.25rem; padding: 0.05rem 0.35rem; border: 1px solid var(--border); border-radius: 0.75rem; }

/* 右栏：状态、概念、拓展，三张卡片共用同一表面与线宽。 */
.context-rail { display: flex; flex-direction: column; gap: 0.75rem; min-width: 0; }
.rail-card { padding: 0.85rem; border: 1px solid var(--border); border-radius: 0.65rem; background: var(--surface); }
.rail-card header { display: flex; align-items: center; gap: 0.45rem; margin-bottom: 0.65rem; }
.rail-card h2 { margin: 0; font-size: 0.9rem; font-weight: 500; }
.rail-card header small { margin-left: auto; }
.rail-icon { color: var(--accent); font-size: 1rem; }
.source-live { padding: 0.1rem 0.45rem; border: 1px solid var(--border); border-radius: 1rem; color: var(--text-muted); font-size: 0.65rem; }
.source-live[data-state='ready'] { border-color: var(--success); color: var(--success); }
.source-live[data-state='loading'] { color: var(--warning); }
.source-cards { display: grid; gap: 0.4rem; }
.source-cards a, .source-local, .rail-card--extend > button {
  display: flex; align-items: center; gap: 0.55rem; padding: 0.5rem;
  border: 1px solid var(--border); border-radius: 0.45rem;
  background: var(--surface-2); color: var(--text); text-decoration: none;
}
.source-cards a:hover, .rail-card--extend > button:hover { border-color: var(--accent); }
.source-cards a > span, .source-local > span {
  display: grid; place-items: center; width: 1.7rem; height: 1.7rem; flex: none;
  border-radius: 0.35rem; background: var(--surface); color: var(--accent);
}
.source-cards a > div, .source-local > div, .rail-card--extend button > div { display: grid; min-width: 0; }
.source-cards strong, .rail-card--extend strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.74rem; font-weight: 500; }
.source-cards small, .rail-card--extend small {
  display: -webkit-box; overflow: hidden; color: var(--text-muted);
  font-size: 0.65rem; line-height: 1.35; -webkit-line-clamp: 2; -webkit-box-orient: vertical;
}
.source-cards b, .rail-card--extend b { margin-left: auto; color: var(--text-muted); font-weight: 400; }
.source-empty { display: flex; align-items: center; justify-content: center; gap: 0.5rem; min-height: 4rem; padding: 0.6rem; border: 1px dashed var(--border-strong); border-radius: 0.45rem; color: var(--text-muted); font-size: 0.72rem; text-align: center; }
.source-spinner { width: 0.85rem; height: 0.85rem; flex: none; border: 2px solid var(--border); border-top-color: var(--accent); border-radius: 50%; animation: source-spin 0.8s linear infinite; }
@keyframes source-spin { to { transform: rotate(360deg); } }
.concepts { display: flex; flex-wrap: wrap; gap: 0.35rem; }
.concepts button { border: 1px solid var(--border); border-radius: 1rem; padding: 0.3rem 0.6rem; background: var(--surface-2); color: var(--text-secondary); font: inherit; font-size: 0.68rem; cursor: pointer; }
.concepts button:hover { border-color: var(--accent); color: var(--accent); }
.rail-card--extend { display: grid; gap: 0.4rem; }
.rail-card--extend header { margin-bottom: 0.1rem; }
.rail-card--extend > button { width: 100%; text-align: left; cursor: pointer; }
.study-thumb { display: grid; place-items: center; width: 2.3rem; height: 2.3rem; flex: none; border: 1px solid var(--border); border-radius: 0.4rem; background: var(--surface); color: var(--accent); font-size: 1.1rem; }
.sidebar-mask { display: none; }

@media (max-width: 1180px) {
  .workspace { grid-template-columns: minmax(0, 1fr); }
  .context-rail { display: none; }
  .crumb { display: none; }
}
@media (max-width: 820px) {
  .shell { display: block; }
  .sidebar { position: fixed; inset: 0 auto 0 0; width: 15rem; transform: translateX(-105%); transition: transform 0.2s ease; }
  .sidebar--open { transform: translateX(0); }
  .sidebar-mask { display: block; position: fixed; inset: 0; border: 0; background: rgb(2 19 31 / 52%); z-index: 20; }
  .topbar { height: 3.5rem; padding: 0 0.75rem; position: sticky; top: 0; z-index: 15; gap: 0.5rem; }
  .menu-toggle { display: block; border: 0; background: transparent; color: var(--text); font-size: 1.2rem; }
  .topnav { overflow-x: auto; margin-left: 0; }
  .topnav button { padding: 0 0.55rem; font-size: 0.75rem; }
  .status, .cmd kbd, .user-avatar { display: none; }
  .workspace { padding: 0.65rem; }
  .workspace__main { padding: 1rem; }
  .page-head__actions { display: none; }
}
@media (max-width: 520px) {
  .topnav button { padding: 0 0.4rem; font-size: 0.72rem; }
  .page-head__title { font-size: 1rem; }
}
</style>
