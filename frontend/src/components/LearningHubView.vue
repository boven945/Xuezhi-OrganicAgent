<script setup lang="ts">
/**
 * 知识学习中心：在「反应路径」与「掌握图谱」之间切换。
 * 移植自 hyf 的 e15d900；两个子视图沿用 main 已有的组件。
 */
import KnowledgeGraphView from './KnowledgeGraphView.vue'
import ReactionPathView from './ReactionPathView.vue'

const panel = defineModel<'reaction' | 'knowledge'>('panel', { default: 'reaction' })
</script>

<template>
  <section class="learning-hub">
    <header class="learning-hub__head">
      <div>
        <p>知识学习中心</p>
        <h2>从知识关系走向反应应用</h2>
        <span>查看知识依赖，或通过反应路径练习检验真实掌握情况。</span>
      </div>
      <div class="learning-switch" role="tablist" aria-label="知识学习模式">
        <button
          role="tab"
          :aria-selected="panel === 'reaction'"
          :class="{ active: panel === 'reaction' }"
          @click="panel = 'reaction'"
        >反应路径</button>
        <button
          role="tab"
          :aria-selected="panel === 'knowledge'"
          :class="{ active: panel === 'knowledge' }"
          @click="panel = 'knowledge'"
        >掌握图谱</button>
      </div>
    </header>
    <div class="learning-hub__body">
      <ReactionPathView v-if="panel === 'reaction'" embedded />
      <KnowledgeGraphView v-else embedded />
    </div>
  </section>
</template>

<style scoped>
.learning-hub{display:grid;gap:1rem}.learning-hub__head{display:flex;justify-content:space-between;align-items:flex-start;gap:1rem;padding:1rem;border-radius:.8rem;background:linear-gradient(110deg,#e8f8f5,#f8fcfb 70%);border:1px solid #dcefeb}.learning-hub__head p{margin:0 0 .2rem;color:var(--accent);font-size:.7rem;font-weight:700}.learning-hub__head h2{margin:0;font-size:1.15rem}.learning-hub__head span{display:block;margin-top:.25rem;color:var(--text-muted);font-size:.75rem}.learning-switch{display:flex;gap:.25rem;padding:.22rem;border-radius:.55rem;background:#fff;border:1px solid var(--border)}.learning-switch button{border:0;border-radius:.4rem;padding:.48rem .7rem;background:transparent;color:var(--text-muted);font-size:.75rem;cursor:pointer;white-space:nowrap}.learning-switch button.active{background:var(--accent);color:white}.learning-hub__body{padding:.25rem}@media(max-width:650px){.learning-hub__head{display:grid}.learning-switch{width:max-content}}
</style>
