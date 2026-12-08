<script setup lang="ts">
/**
 * 应用外壳：工作台布局（侧边栏 + 顶栏 + 主内容 + 右侧辅助栏）。
 *
 * 移植自 hyf 的 e15d900，但保留了 main 独有的全部功能入口：
 * 机理动画（Agent 命中后自动跳转）、后端判分习题、免责声明。
 * 刻意不引入 vue-router：当前视图互斥显示，路由会带来无意义的刷新状态。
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
import { useAskStore } from './stores'
import type { WebSourceItem } from './types/api'

/**
 * 信息架构：一级入口收敛为 4 个，二级功能用分段控件收纳。
 * 「反应机理」并入分子实验室，「习题」并入题库训练——功能一个不少，
 * 只是不再平铺成一级入口（视觉风格保持不变）。
 */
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
const webSources = ref<WebSourceItem[]>([])
const sourceState = ref<'idle' | 'loading' | 'ready' | 'offline'>('idle')
const sourceMessage = ref('输入问题后自动联网检索')
let sourceTimer: ReturnType<typeof setTimeout> | undefined
let sourceController: AbortController | undefined

const navItems: { id: Workspace; label: string; aria: string; icon: string }[] = [
  { id: 'ask', label: 'AI 对话', aria: '学习问答', icon: 'chat' },
  { id: 'learn', label: '知识学习', aria: '知识学习', icon: 'book' },
  { id: 'molecule', label: '分子实验室', aria: '分子解析与反应机理', icon: 'flask' },
  { id: 'practice', label: '题库训练', aria: '自建题库与判分练习', icon: 'quiz' },
]

const title = computed(() => navItems.find((item) => item.id === workspace.value)?.label ?? '')
const recentHistory = computed(() => [...ask.history].reverse().slice(0, 5))

/** 命令面板快捷键提示按平台显示：macOS 是 ⌘K，Windows/Linux 是 Ctrl K。 */
const shortcutLabel = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform)
  ? '⌘K'
  : 'Ctrl K'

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
  { id: 'nav-molecule', label: '分子实验室', hint: '结构 / 机理', group: '前往', icon: '⬡', run: () => openMolecule('structure') },
  { id: 'nav-practice', label: '题库训练', hint: '题库 / 判分', group: '前往', icon: '✓', run: () => openPractice('bank') },
  { id: 'sub-mechanism', label: '反应机理', hint: '断键成键', group: '工具', icon: '↻', run: () => openMolecule('mechanism') },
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
 * 融合桥：知识图谱里的「前往路径练习」会派发 `xuezhi-learning-panel`。
 * main 原由 AskView 的学习深化区接收；工作台模式下该区隐藏，
 * 必须由外壳接住并切到知识学习中心，否则按钮点了没反应（实测断链）。
 */
function onLearningPanel(event: Event): void {
  const panel = (event as CustomEvent).detail
  if (panel === 'reaction' || panel === 'knowledge') openLearning(panel)
}
onMounted(() => {
  window.addEventListener('xuezhi-learning-panel', onLearningPanel)
  window.addEventListener('keydown', onGlobalKey)
})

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

/**
 * Agent 命中机理时自动切到动画视图（保留 main 的 P4 联动）。
 * 第一参数必须传 getter：store 属性被 unwrap 后不是 WatchSource。
 */
watch(
  () => ask.mechanismReactionId,
  (id) => {
    if (id) openMolecule('mechanism')
  },
)

onBeforeUnmount(() => {
  if (sourceTimer) clearTimeout(sourceTimer)
  sourceController?.abort()
  window.removeEventListener('xuezhi-learning-panel', onLearningPanel)
  window.removeEventListener('keydown', onGlobalKey)
})
</script>

<template>
  <div class="shell">
    <aside class="sidebar" :class="{ 'sidebar--open': sidebarOpen }">
      <div class="brand">
        <span class="brand__mark" aria-hidden="true"><i /><i /><i /><b>O</b></span>
        <span><strong>学智有机</strong><small>Xuezhi OrganicAgent</small></span>
      </div>
      <button type="button" class="new-chat" @click="newConversation"><span>＋</span> 新建对话</button>
      <section class="side-section">
        <div class="side-section__title"><span>历史对话</span><small>{{ recentHistory.length || '—' }}</small></div>
        <div v-if="recentHistory.length" class="side-list">
          <button v-for="item in recentHistory" :key="item.question" type="button" @click="useHistory(item)">
            <span class="line-icon">▣</span><span>{{ item.question }}</span>
          </button>
        </div>
        <div v-else class="side-empty">完成一次问答后，记录会显示在这里</div>
      </section>
      <section class="side-section">
        <div class="side-section__title"><span>常用功能</span></div>
        <div class="side-list side-list--tools">
          <button type="button" @click="openMolecule('structure')"><span class="line-icon">⌬</span><span>分子解析</span></button>
          <button type="button" @click="openMolecule('mechanism')"><span class="line-icon">⚗</span><span>反应机理</span></button>
          <button type="button" @click="openLearning('reaction')"><span class="line-icon">⌁</span><span>反应路径</span></button>
          <button type="button" @click="openLearning('knowledge')"><span class="line-icon">◇</span><span>掌握图谱</span></button>
          <button type="button" @click="openPractice('bank')"><span class="line-icon">♙</span><span>自建题库 {{ exercises.length }}</span></button>
          <button type="button" @click="openPractice('graded')"><span class="line-icon">✓</span><span>判分练习</span></button>
        </div>
      </section>
      <div class="sidebar__art" aria-hidden="true">⚗</div>
    </aside>
    <button v-if="sidebarOpen" class="sidebar-mask" aria-label="关闭菜单" @click="sidebarOpen = false" />

    <header class="topbar">
      <button type="button" class="menu-toggle" aria-label="打开菜单" @click="sidebarOpen = !sidebarOpen">☰</button>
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
        >
          <span class="topnav__icon" :data-icon="item.icon" aria-hidden="true" />{{ item.label }}
        </button>
      </nav>
      <div class="topbar__actions">
        <button type="button" class="cmd-trigger" aria-label="打开命令面板" :title="`命令面板（${shortcutLabel}）`" @click="paletteOpen = true">⌕ <kbd>{{ shortcutLabel }}</kbd></button>
        <button aria-label="通知">♢<i /></button><span class="user-avatar">学</span>
      </div>
    </header>

    <div class="workspace">
      <main class="workspace__main">
        <div class="mobile-title"><span>{{ title }}</span><small>高中有机化学智能学习空间</small></div>

        <div v-if="workspace === 'learn'" class="sub-tabs" role="tablist" aria-label="知识学习模式">
          <button role="tab" :aria-selected="learningPanel === 'reaction'" :class="{ active: learningPanel === 'reaction' }" @click="learningPanel = 'reaction'">反应路径</button>
          <button role="tab" :aria-selected="learningPanel === 'knowledge'" :class="{ active: learningPanel === 'knowledge' }" @click="learningPanel = 'knowledge'">掌握图谱</button>
        </div>
        <div v-else-if="workspace === 'molecule'" class="sub-tabs" role="tablist" aria-label="分子实验室模式">
          <button role="tab" :aria-selected="moleculeTab === 'structure'" :class="{ active: moleculeTab === 'structure' }" @click="moleculeTab = 'structure'">分子解析</button>
          <button role="tab" :aria-selected="moleculeTab === 'mechanism'" :class="{ active: moleculeTab === 'mechanism' }" @click="moleculeTab = 'mechanism'">反应机理</button>
        </div>
        <div v-else-if="workspace === 'practice'" class="sub-tabs" role="tablist" aria-label="题库训练模式">
          <button role="tab" :aria-selected="practiceTab === 'bank'" :class="{ active: practiceTab === 'bank' }" @click="practiceTab = 'bank'">自建题库 <small>{{ exercises.length }}</small></button>
          <button role="tab" :aria-selected="practiceTab === 'graded'" :class="{ active: practiceTab === 'graded' }" @click="practiceTab = 'graded'">判分练习</button>
        </div>

        <AskView v-if="workspace === 'ask'" shell-mode />
        <LearningHubView v-else-if="workspace === 'learn'" v-model:panel="learningPanel" />
        <MoleculeView v-else-if="workspace === 'molecule' && moleculeTab === 'structure'" />
        <ReactionMechanism v-else-if="workspace === 'molecule'" :reaction-id="ask.mechanismReactionId" />
        <ExerciseBankView v-else-if="workspace === 'practice' && practiceTab === 'bank'" />
        <QuizPractice v-else />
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
            <span class="rail-icon">▱</span><h2>知识来源</h2>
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
              <span>▤</span>
              <div><strong>{{ source.title }}</strong><small>{{ source.provider }} · {{ source.snippet || '点击查看原文' }}</small></div>
              <b>↗</b>
            </a>
            <template v-if="!webSources.length && sourceState === 'offline' && ask.sources.length">
              <div v-for="source in ask.sources.slice(0, 3)" :key="source.source_id + source.locator" class="source-local">
                <span>▤</span>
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
          <header><span class="rail-icon">⌘</span><h2>相关概念</h2></header>
          <div class="concepts">
            <button @click="openLearning('knowledge')">官能团与性质</button>
            <button @click="openLearning('reaction')">反应条件</button>
            <button @click="openMolecule('structure')">同分异构</button>
            <button @click="openPractice('bank')">实验鉴别</button>
            <button @click="openLearning('reaction')">有机合成</button>
          </div>
        </section>
        <section class="rail-card rail-card--extend">
          <header><span class="rail-icon">◆</span><h2>拓展学习</h2></header>
          <button type="button" @click="openLearning('reaction')">
            <span class="study-thumb study-thumb--lab">⚗</span>
            <div><strong>反应路径挑战</strong><small>条件选择 · 步骤解释</small></div><b>›</b>
          </button>
          <button type="button" @click="openMolecule('structure')">
            <span class="study-thumb">⌬</span>
            <div><strong>分子结构探索</strong><small>3D 对比 · 官能团高亮</small></div><b>›</b>
          </button>
          <button type="button" @click="openMolecule('mechanism')">
            <span class="study-thumb study-thumb--lab">↻</span>
            <div><strong>反应机理动画</strong><small>断键成键 · 分步演示</small></div><b>›</b>
          </button>
          <button type="button" @click="openPractice('bank')">
            <span class="study-thumb study-thumb--quiz">✓</span>
            <div><strong>{{ exercises.length }} 题专项训练</strong><small>选择 · 填空 · 即时解析</small></div><b>›</b>
          </button>
        </section>
      </aside>
    </div>

    <CommandPalette :open="paletteOpen" :commands="commands" @close="paletteOpen = false" />
  </div>
</template>

<style scoped>
.shell{min-height:100vh;display:grid;grid-template-columns:16rem minmax(0,1fr);grid-template-rows:4.5rem minmax(0,1fr);background:var(--app-bg)}.sidebar{grid-row:1/-1;position:relative;display:flex;flex-direction:column;gap:1.75rem;min-height:100vh;padding:1.25rem 1.1rem;color:#eaf7f6;background:linear-gradient(180deg,#092f4c 0%,#0c3a59 55%,#0a3856 100%);overflow:hidden;z-index:30}.sidebar:before{content:"";position:absolute;inset:auto -30% -9rem -30%;height:19rem;background:radial-gradient(ellipse at center,rgba(30,210,196,.22),transparent 65%);pointer-events:none}.brand{display:flex;align-items:center;gap:.7rem;padding:.1rem .2rem}.brand>span:last-child{display:grid}.brand strong{font-size:1.35rem;letter-spacing:.08em}.brand small{font-size:.61rem;color:#9cc8d1}.brand__mark{position:relative;display:grid;place-items:center;width:2.8rem;height:2.8rem;flex:none;background:linear-gradient(145deg,#35d5c5,#168f9c);clip-path:polygon(50% 0,92% 24%,92% 76%,50% 100%,8% 76%,8% 24%)}.brand__mark b{font-size:.8rem}.brand__mark i{position:absolute;width:.34rem;height:.34rem;border:1px solid white;border-radius:50%}.brand__mark i:nth-child(1){transform:translate(-.8rem,-.55rem)}.brand__mark i:nth-child(2){transform:translate(.78rem,-.4rem)}.brand__mark i:nth-child(3){transform:translate(.1rem,.86rem)}.new-chat{display:flex;align-items:center;justify-content:center;gap:.5rem;min-height:3rem;border:0;border-radius:1.5rem;background:linear-gradient(90deg,#31c8bd,#237e8d);color:white;font-size:.95rem;font-weight:600;cursor:pointer;box-shadow:0 10px 24px rgba(4,24,42,.18)}.new-chat span{font-size:1.55rem;font-weight:300}.side-section{display:grid;gap:.6rem}.side-section__title{display:flex;align-items:center;justify-content:space-between;padding:0 .25rem;color:#d9eff1;font-weight:700;font-size:.88rem}.side-section__title small{color:#70a9b4;font-weight:400}.side-list{display:grid;gap:.24rem}.side-list button{display:flex;align-items:center;gap:.65rem;width:100%;min-width:0;border:0;border-radius:.55rem;padding:.62rem .7rem;background:transparent;color:#bcd8de;text-align:left;cursor:pointer}.side-list button:hover{background:rgba(64,211,200,.12);color:white}.side-list button>span:last-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:.78rem}.side-list button:first-child{background:linear-gradient(90deg,rgba(50,210,199,.16),rgba(255,255,255,.04));color:#efffff;box-shadow:inset 2px 0 #31c9bd}.side-list--tools button:first-child{background:transparent;box-shadow:none;color:#bcd8de}.line-icon{display:grid;place-items:center;width:1.2rem;height:1.2rem;flex:none;color:#8adbd6}.side-empty{padding:.5rem .7rem;color:#6f9ca8;font-size:.7rem;line-height:1.6}.sidebar__art{margin-top:auto;display:grid;place-items:center;height:8rem;color:rgba(98,213,204,.28);font-size:5rem}.topbar{grid-column:2;display:flex;align-items:center;justify-content:space-between;padding:0 1.8rem;background:linear-gradient(100deg,#092f4c,#0c3b5e 65%,#164d70);color:#e8f6f5}.topnav{display:flex;align-items:center;gap:1.1rem;height:100%}.topnav button{display:flex;align-items:center;gap:.55rem;border:0;border-radius:1.5rem;padding:.66rem 1.1rem;background:transparent;color:#dcebed;font:inherit;font-size:.88rem;font-weight:600;cursor:pointer;white-space:nowrap}.topnav button.active{background:#f7faf9;color:#102f45;box-shadow:0 5px 18px rgba(1,20,35,.18)}.topnav__icon{width:1.1rem;height:1.1rem;border:2px solid currentColor;border-radius:.25rem;position:relative}.topnav__icon[data-icon=chat]:after{content:"";position:absolute;bottom:-.28rem;left:.15rem;border:.2rem solid transparent;border-top-color:currentColor}.topnav__icon[data-icon=book]{border-radius:.1rem .35rem .35rem .1rem;border-left-width:1px}.topnav__icon[data-icon=flask]{border-width:0 0 2px 2px;transform:rotate(-45deg)}.topnav__icon[data-icon=quiz]:after,.topnav__icon[data-icon=check]:after{content:"✓";position:absolute;inset:-.45rem 0 0 .08rem;font-size:.85rem}.topnav__icon[data-icon=atom]{border-radius:50%}.topbar__actions{display:flex;align-items:center;gap:.9rem}.topbar__actions button{position:relative;border:0;background:none;color:white;font-size:1.45rem}.topbar__actions button i{position:absolute;right:.05rem;top:.1rem;width:.38rem;height:.38rem;border-radius:50%;background:#ff615b}.user-avatar{display:grid;place-items:center;width:2.25rem;height:2.25rem;border-radius:50%;background:#f6fbfa;color:#2c6772;font-weight:800}.menu-toggle{display:none}.workspace{grid-column:2;display:grid;grid-template-columns:minmax(0,1fr) 23.5rem;gap:1rem;min-width:0;padding:1.2rem;background:var(--app-bg)}.workspace__main{min-width:0;padding:1.35rem 1.5rem;border:1px solid rgba(20,83,91,.06);border-radius:1.15rem;background:rgba(255,255,255,.94);box-shadow:0 10px 35px rgba(30,69,75,.06);overflow:auto}.mobile-title{display:none}.context-rail{display:flex;flex-direction:column;gap:.8rem;min-width:0}.rail-card{padding:1rem;border:1px solid rgba(20,83,91,.06);border-radius:1rem;background:rgba(255,255,255,.88);box-shadow:0 8px 24px rgba(30,69,75,.05)}.rail-card header{display:flex;align-items:center;gap:.55rem;margin-bottom:.75rem}.rail-card h2{margin:0;font-size:1rem}.rail-card header small{margin-left:auto;display:grid;place-items:center;min-width:3rem;height:1.3rem;padding:0 .45rem;border:1px solid var(--border-strong);border-radius:1rem;color:var(--text-muted);font-size:.65rem}.source-live[data-state=ready]{border-color:#9edbd3;color:#158277;background:#ecf9f7}.source-live[data-state=loading]{color:#8a6917;background:#fff9e8}.source-live[data-state=offline]{color:#8a5c35;background:#fff7ef}.rail-icon{color:var(--accent);font-size:1.25rem}.source-cards{display:grid;gap:.45rem}.source-cards a,.source-local,.rail-card--extend>button{display:flex;align-items:center;gap:.65rem;border:1px solid var(--border);border-radius:.65rem;padding:.65rem;background:#fff;color:var(--text);text-decoration:none}.source-cards a:hover,.rail-card--extend>button:hover{border-color:#92d9d2;box-shadow:0 5px 12px rgba(30,145,136,.08)}.source-cards a>span,.source-local>span{display:grid;place-items:center;width:2rem;height:2rem;flex:none;border-radius:.45rem;background:#e9f7f5;color:var(--accent)}.source-cards a>div,.source-local>div,.rail-card--extend button>div{display:grid;min-width:0}.source-cards strong,.rail-card--extend strong{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:.76rem}.source-cards small,.rail-card--extend small{display:-webkit-box;overflow:hidden;color:var(--text-muted);font-size:.65rem;line-height:1.35;-webkit-line-clamp:2;-webkit-box-orient:vertical}.source-cards b,.rail-card--extend b{margin-left:auto;color:var(--text-muted);font-weight:400}.source-empty{display:flex;align-items:center;justify-content:center;gap:.5rem;min-height:5rem;padding:.8rem;border:1px dashed var(--border-strong);border-radius:.65rem;color:var(--text-muted);font-size:.72rem;text-align:center}.source-spinner{width:1rem;height:1rem;flex:none;border:2px solid #cde7e3;border-top-color:var(--accent);border-radius:50%;animation:source-spin .8s linear infinite}@keyframes source-spin{to{transform:rotate(360deg)}}.concepts{display:flex;flex-wrap:wrap;gap:.45rem}.concepts button{border:0;border-radius:1rem;padding:.45rem .7rem;background:#edf7f5;color:#285e64;font-size:.7rem;cursor:pointer}.rail-card--extend{display:grid;gap:.48rem}.rail-card--extend header{margin-bottom:.25rem}.rail-card--extend>button{width:100%;text-align:left;cursor:pointer}.study-thumb{display:grid;place-items:center;width:2.7rem;height:2.7rem;flex:none;border-radius:.55rem;background:#f1f4f3;color:#173f50;font-size:1.35rem}.study-thumb--lab{background:#e2f8f5;color:#118b83}.study-thumb--quiz{background:#eaf3ff;color:#3875aa}.sidebar-mask{display:none}
.app__footer{border-top:1px solid var(--border);margin-top:1.25rem;padding-top:.6rem;font-size:.6875rem;color:var(--text-muted);line-height:1.6}.app__footer p{margin:0}.app__disclaimer{display:inline-block;margin-left:.25rem;padding:.0625rem .375rem;border:1px solid var(--border);border-radius:.75rem}
@media(max-width:1180px){.workspace{grid-template-columns:minmax(0,1fr)}.context-rail{display:none}.topnav{gap:.25rem}.topnav button{padding:.6rem .75rem}}
@media(max-width:820px){.shell{display:block}.sidebar{position:fixed;inset:0 auto 0 0;width:16rem;transform:translateX(-105%);transition:transform .2s ease}.sidebar--open{transform:translateX(0)}.sidebar-mask{display:block;position:fixed;inset:0;border:0;background:rgba(2,19,31,.52);z-index:20}.topbar{height:4rem;padding:0 .8rem;position:sticky;top:0;z-index:15}.menu-toggle{display:block;border:0;background:transparent;color:white;font-size:1.35rem}.topnav{overflow-x:auto}.topnav button{font-size:.75rem;padding:.52rem .7rem}.topnav__icon{display:none}.topbar__actions{display:none}.workspace{padding:.65rem}.workspace__main{padding:1rem;border-radius:.85rem}.mobile-title{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:.9rem;padding-bottom:.65rem;border-bottom:1px solid var(--border)}.mobile-title span{font-weight:700}.mobile-title small{color:var(--text-muted);font-size:.65rem}}
@media(max-width:520px){.topnav button{padding:.48rem .55rem}.workspace__main{padding:.75rem}.mobile-title small{display:none}}
/* 以下为二级功能分段控件与命令入口，沿用原青绿胶囊视觉。 */
.sub-tabs{display:inline-flex;gap:.35rem;margin-bottom:1rem;padding:.25rem;border:1px solid #dcefeb;border-radius:1.5rem;background:#f4fbfa}
.sub-tabs button{border:0;border-radius:1.5rem;padding:.45rem .95rem;background:transparent;color:#3c7773;font:inherit;font-size:.78rem;cursor:pointer;white-space:nowrap}
.sub-tabs button:hover{background:#e6f5f2}
.sub-tabs button.active{background:linear-gradient(90deg,#31c8bd,#237e8d);color:#fff;box-shadow:0 3px 10px rgba(4,24,42,.12)}
.sub-tabs small{font-size:.65rem;opacity:.75}
.cmd-trigger{display:flex;align-items:center;gap:.35rem;border:1px solid rgba(255,255,255,.28);border-radius:1.2rem;padding:.3rem .65rem;background:rgba(255,255,255,.1);color:#e8f6f5;font:inherit;font-size:.85rem;cursor:pointer}
.cmd-trigger:hover{background:rgba(255,255,255,.18)}
.cmd-trigger kbd{font-family:var(--font-mono);font-size:.62rem;opacity:.8}
@media(max-width:820px){.cmd-trigger{display:none}}
</style>
