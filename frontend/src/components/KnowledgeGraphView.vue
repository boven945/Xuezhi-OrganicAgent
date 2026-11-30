<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { knowledgeEdges, knowledgeNodes, type KnowledgeNode } from '../data/learningLab'
import { evidenceCountFor, masteryFromEvidence, readEvidence } from '../data/learningEvidence'

defineProps<{ embedded?: boolean }>()

const records = ref(readEvidence())
const mastery = computed(()=>masteryFromEvidence(records.value))
const selected = ref<KnowledgeNode>(knowledgeNodes[0])
const filter = ref<'all' | KnowledgeNode['kind']>('all')
const visible = computed(()=>knowledgeNodes.filter(n=>filter.value==='all'||n.kind===filter.value))
const visibleIds = computed(()=>new Set(visible.value.map(n=>n.id)))
const measured = computed(()=>Object.values(mastery.value).filter((score):score is number=>score!==null))
const average = computed(()=>measured.value.length?Math.round(measured.value.reduce((a,b)=>a+b,0)/measured.value.length):null)
const weak = computed(()=>knowledgeNodes.filter(n=>mastery.value[n.id]!==null&&(mastery.value[n.id]??0)<60).sort((a,b)=>(mastery.value[a.id]??0)-(mastery.value[b.id]??0)))
const color=(n:KnowledgeNode)=>{const m=mastery.value[n.id];if(m===null)return 'var(--border-strong)';return m>=80?'var(--success)':m>=60?'var(--accent)':m>=40?'var(--warning)':'var(--danger)'}
const kindLabel:Record<KnowledgeNode['kind'],string>={group:'官能团',property:'物质性质',reaction:'反应类型',condition:'反应条件'}
function setFilter(value:string){filter.value=value as typeof filter.value}
function refresh(){records.value=readEvidence()}
function goPractice(){window.dispatchEvent(new CustomEvent('xuezhi-learning-panel',{detail:'reaction'}))}
onMounted(()=>window.addEventListener('xuezhi-evidence-updated',refresh));onBeforeUnmount(()=>window.removeEventListener('xuezhi-evidence-updated',refresh))
</script>

<template><section class="module graph-view">
  <header class="module__head" :class="{ 'module__head--embedded': embedded }"><div><p class="eyebrow">知识依赖 · 仅使用真实作答证据</p><component :is="embedded ? 'h3' : 'h2'">学习知识图谱与掌握度</component></div><div class="score"><strong>{{ average === null ? '—' : `${average}%` }}</strong><span>{{ average === null ? '暂无证据' : '已测知识平均' }}</span></div></header>
  <div class="filters"><button v-for="item in [{id:'all',label:'全部'},{id:'group',label:'官能团'},{id:'reaction',label:'反应类型'},{id:'condition',label:'反应条件'},{id:'property',label:'物质性质'}]" :key="item.id" :class="{active:filter===item.id}" @click="setFilter(item.id)">{{ item.label }}</button></div>
  <div class="graph-layout"><div class="canvas-wrap"><svg viewBox="0 0 760 570" role="img" aria-label="有机化学知识关系网络">
    <defs><marker id="arrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0,0 L7,3.5 L0,7 Z" fill="var(--border-strong)"/></marker></defs>
    <line v-for="edge in knowledgeEdges.filter(e=>visibleIds.has(e[0])&&visibleIds.has(e[1]))" :key="edge.join('-')" :x1="knowledgeNodes.find(n=>n.id===edge[0])!.x" :y1="knowledgeNodes.find(n=>n.id===edge[0])!.y" :x2="knowledgeNodes.find(n=>n.id===edge[1])!.x" :y2="knowledgeNodes.find(n=>n.id===edge[1])!.y" class="edge" marker-end="url(#arrow)"/>
    <g v-for="node in visible" :key="node.id" class="node" :class="{selected:selected.id===node.id}" :transform="`translate(${node.x},${node.y})`" role="button" tabindex="0" @click="selected=node" @keydown.enter="selected=node">
      <circle r="38" :fill="color(node)"/><circle r="30" fill="var(--surface)"/><text y="-3">{{ node.label }}</text><text y="16" class="pct">{{ mastery[node.id] === null ? '未测' : `${mastery[node.id]}%` }}</text>
    </g>
  </svg><div class="legend"><span><i class="high"/>≥80 熟练</span><span><i class="mid"/>60–79 掌握</span><span><i class="low"/>&lt;60 待巩固</span><span><i class="none"/>尚未测量</span></div></div>
    <aside class="inspector"><span class="kind">{{ kindLabel[selected.kind] }}</span><h3>{{ selected.label }}</h3><div class="meter"><i :style="{width:`${mastery[selected.id] ?? 0}%`,background:color(selected)}"/></div><strong>{{ mastery[selected.id] === null ? '暂无掌握度证据' : `${mastery[selected.id]}% 掌握` }}</strong><p>{{ selected.note }}</p><p class="evidence-count">有效作答记录：{{ evidenceCountFor(selected.label, records) }} 条</p><button class="primary" @click="goPractice">前往路径练习</button><small>条件判断占 70 分，完成不少于 12 字的步骤解释占 30 分；同一规则只保留最佳记录。</small></aside>
  </div>
  <section class="weak"><div><h3>优先巩固</h3><p>{{ weak.length ? '按已有作答证据排序' : '完成路径练习后生成建议' }}</p></div><article v-for="node in weak.slice(0,3)" :key="node.id" @click="selected=node"><span>{{ kindLabel[node.kind] }}</span><strong>{{ node.label }}</strong><em>{{ mastery[node.id] }}%</em></article><div v-if="!weak.length" class="no-evidence">尚无低分证据，不做推测性推荐。</div></section>
</section></template>

<style scoped>
.score{display:flex;align-items:baseline;gap:.35rem}.score strong{font-size:1.25rem;color:var(--text)}.score span{font-size:.6875rem;color:var(--text-muted)}.filters{display:flex;gap:.3rem;flex-wrap:wrap}.filters button{border:1px solid var(--border);border-radius:.375rem;background:var(--surface-2);color:var(--text-secondary);padding:.25rem .625rem;cursor:pointer;font-size:.75rem}.filters button:hover{background:var(--surface)}.filters button.active{background:var(--surface);color:var(--accent);border-color:var(--accent)}.graph-layout{display:grid;grid-template-columns:minmax(0,1fr) 15rem;gap:.75rem}.canvas-wrap{border:1px solid var(--border);border-radius:.5rem;background:var(--surface-2);overflow:hidden}.canvas-wrap svg{width:100%;height:auto;display:block}.edge{stroke:var(--border-strong);stroke-width:1.5}.node{cursor:pointer;outline:none}.node circle:first-child{opacity:.58;transition:.2s}.node:hover circle:first-child,.node.selected circle:first-child{opacity:.9;stroke:var(--accent);stroke-width:2}.node text{text-anchor:middle;fill:var(--text);font-size:12px;font-weight:600;pointer-events:none}.node .pct{fill:var(--text-muted);font-size:11px;font-weight:400}.legend{display:flex;gap:.75rem;padding:.375rem .625rem;font-size:.6875rem;color:var(--text-muted);flex-wrap:wrap;border-top:1px solid var(--border)}.legend span{display:flex;align-items:center;gap:.25rem}.legend i{width:.45rem;height:.45rem;border-radius:50%}.high{background:var(--success)}.mid{background:var(--accent)}.low{background:var(--warning)}.none{background:var(--border-strong)}.inspector{border:1px solid var(--border);border-radius:.5rem;padding:.75rem;align-self:start;background:var(--surface)}.kind{font-size:.6875rem;color:var(--text-muted);font-weight:600}.inspector h3{margin:.2rem 0 .625rem;font-size:1rem}.meter{height:.3rem;background:var(--surface-3);border-radius:.375rem;overflow:hidden;margin-bottom:.3rem}.meter i{height:100%;display:block}.inspector>strong{font-size:.75rem}.inspector p{font-size:.75rem;color:var(--text-secondary);line-height:1.6}.inspector .evidence-count{font-weight:600}.inspector small{display:block;color:var(--text-muted);margin-top:.5rem;line-height:1.5}.weak{display:grid;grid-template-columns:1.2fr repeat(3,1fr);gap:.5rem;align-items:stretch}.weak h3{margin:0;font-size:.9375rem}.weak p{margin:.15rem 0;color:var(--text-muted);font-size:.6875rem}.weak article{display:grid;border:1px solid var(--border);border-radius:.375rem;padding:.5rem;cursor:pointer;background:var(--surface)}.weak article:hover{border-color:var(--accent)}.weak article span{font-size:.6875rem;color:var(--text-muted)}.weak article strong{font-size:.8125rem}.weak article em{font-style:normal;color:var(--text-muted);font-size:.75rem}.no-evidence{grid-column:2/-1;border:1px dashed var(--border);border-radius:.375rem;padding:.625rem;color:var(--text-muted);font-size:.75rem}@media(max-width:800px){.graph-layout{grid-template-columns:1fr}.weak{grid-template-columns:1fr 1fr}.weak>div{grid-column:1/-1}}@media(max-width:520px){.weak{grid-template-columns:1fr}}
</style>
