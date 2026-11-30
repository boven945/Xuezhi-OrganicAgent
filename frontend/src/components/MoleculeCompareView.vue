<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, ref } from 'vue'
import { parseSmiles } from '../api/client'
import { isomerSets } from '../data/learningLab'
import type { MoleculeResponse } from '../types/api'
import type { VizData } from '../viz/types'

const props = defineProps<{ embedded?: boolean; engineAvailable?: boolean }>()

const MoleculeViewer3D = defineAsyncComponent(() => import('../viz/MoleculeViewer.vue'))
const leftInput = ref('CCO')
const rightInput = ref('COC')
const left = ref<MoleculeResponse | null>(null)
const right = ref<MoleculeResponse | null>(null)
const loading = ref(false)
const error = ref('')
const formulaScope = ref('C₂H₆O')
const highlightGroup = ref('')

const structure = (r: MoleculeResponse | null) => r?.structure as { viz_data?: VizData; canonical_smiles?: string } | null
const groups = (r: MoleculeResponse | null) => r?.functional_groups ?? []
const allGroups = computed(() => [...new Set([...groups(left.value), ...groups(right.value)].map((g) => g.name))])
const indices = (r: MoleculeResponse | null) => groups(r).find((g) => g.name === highlightGroup.value)?.atom_indices ?? []
const prop = (r: MoleculeResponse | null, key: string) => String(r?.properties?.[key] ?? '—')

async function compare(): Promise<void> {
  if (props.engineAvailable === false) { error.value = 'RDKit 当前不可用，暂时无法执行双分子解析。'; return }
  loading.value = true; error.value = ''
  try { [left.value, right.value] = await Promise.all([parseSmiles(leftInput.value), parseSmiles(rightInput.value)]) }
  catch (e) { error.value = e instanceof Error ? e.message : '结构解析失败' }
  finally { loading.value = false }
}
function choose(smiles: string, side: 'left' | 'right'): void { if (side === 'left') leftInput.value = smiles; else rightInput.value = smiles; if (props.engineAvailable !== false) void compare() }
onMounted(() => { if (props.engineAvailable !== false) void compare() })
</script>

<template>
  <section class="module compare-view">
    <header class="module__head" :class="{ 'module__head--embedded': embedded }"><div><p class="eyebrow">RDKit 解析 · Three.js 同步视角</p><component :is="embedded ? 'h3' : 'h2'">分子结构对比与异构体探索</component></div><span class="verified">双分子</span></header>
    <div class="compare-form">
      <label>分子 A<input v-model="leftInput" spellcheck="false" /></label><span>对比</span><label>分子 B<input v-model="rightInput" spellcheck="false" /></label>
      <button class="primary" :disabled="loading || !leftInput || !rightInput || engineAvailable === false" @click="compare">{{ loading ? '解析中…' : '开始对比' }}</button>
    </div>
    <p v-if="engineAvailable === false" class="engine-note">RDKit 当前不可用：双分子解析已暂停，下方异构体知识仍可浏览。</p>
    <p v-if="error" class="error">{{ error }}</p>
    <div v-if="left && right" class="highlight-bar"><span>官能团高亮</span><button :class="{active:!highlightGroup}" @click="highlightGroup=''">全部</button><button v-for="g in allGroups" :key="g" :class="{active:highlightGroup===g}" @click="highlightGroup=g">{{ g }}</button></div>
    <div v-if="left && right" class="molecule-grid">
      <article v-for="item in [{key:'A',data:left},{key:'B',data:right}]" :key="item.key" class="molecule-card">
        <div class="molecule-card__head"><strong>分子 {{ item.key }}</strong><code>{{ structure(item.data)?.canonical_smiles }}</code></div>
        <MoleculeViewer3D :viz="structure(item.data)?.viz_data" :highlight-indices="indices(item.data)" compact />
        <dl><div><dt>分子式</dt><dd>{{ prop(item.data,'molecular_formula') }}</dd></div><div><dt>相对分子质量</dt><dd>{{ prop(item.data,'molecular_weight') }}</dd></div><div><dt>官能团</dt><dd>{{ groups(item.data).map(g=>g.name).join('、') || '未识别' }}</dd></div><div><dt>环数</dt><dd>{{ prop(item.data,'num_rings') }}</dd></div></dl>
      </article>
    </div>
    <div v-if="left && right" class="difference"><strong>结构差异</strong><p v-if="prop(left,'molecular_formula')===prop(right,'molecular_formula')">两者分子式相同，属于同分异构体；官能团或原子连接顺序不同，因此性质可能显著不同。</p><p v-else>两者分子式不同，不属于同分异构体。可继续比较官能团、环数与相对分子质量。</p></div>
    <section class="isomers"><div class="isomers__head"><div><h3>限定范围异构体</h3><p>当前仅覆盖高中常见、碳数不超过 4 的代表性结构，不声称穷举。</p></div><select v-model="formulaScope"><option v-for="(_,formula) in isomerSets" :key="formula">{{ formula }}</option></select></div>
      <div class="isomer-list"><article v-for="iso in isomerSets[formulaScope]" :key="iso.smiles"><div><strong>{{ iso.name }}</strong><code>{{ iso.smiles }}</code><p>{{ iso.note }}</p></div><div><button @click="choose(iso.smiles,'left')">放入 A</button><button @click="choose(iso.smiles,'right')">放入 B</button></div></article></div>
    </section>
  </section>
</template>

<style scoped>
.compare-form{display:grid;grid-template-columns:1fr auto 1fr auto;align-items:end;gap:.625rem}.compare-form label{display:grid;gap:.3rem;font-size:.75rem;color:var(--text-muted)}.compare-form>span{padding-bottom:.55rem;color:var(--text-muted);font-size:.75rem}input{min-height:2.375rem;border:1px solid var(--border);border-radius:.375rem;background:var(--surface-2);color:var(--text);padding:.45rem .625rem;font-family:var(--font-mono)}.engine-note{margin:0;padding:.5rem .625rem;border:1px solid var(--border);border-left:3px solid var(--warning);background:var(--surface-2);color:var(--text-secondary);font-size:.75rem}.highlight-bar{display:flex;align-items:center;flex-wrap:wrap;gap:.3rem;padding:.5rem;background:var(--surface-2);border:1px solid var(--border);border-radius:.375rem}.highlight-bar span{font-size:.75rem;margin-right:.25rem;color:var(--text-muted)}.highlight-bar button,.isomer-list button{border:1px solid var(--border);background:var(--surface);color:var(--text-secondary);border-radius:.375rem;padding:.1875rem .5rem;cursor:pointer;font-size:.75rem}.highlight-bar button.active{background:var(--surface);color:var(--accent);border-color:var(--accent)}.molecule-grid{display:grid;grid-template-columns:1fr 1fr;gap:.75rem}.molecule-card{border:1px solid var(--border);border-radius:.5rem;padding:.625rem;min-width:0}.molecule-card__head{display:flex;justify-content:space-between;gap:.5rem;padding-bottom:.5rem}.molecule-card__head code{color:var(--text-muted)}dl{margin:.625rem 0 0}dl div{display:flex;justify-content:space-between;border-top:1px solid var(--border);padding:.3rem 0;font-size:.75rem}dt{color:var(--text-muted)}dd{margin:0;text-align:right}.difference{border:1px solid var(--border);border-left:3px solid var(--accent);background:var(--surface-2);padding:.625rem .75rem;border-radius:.375rem}.difference p{margin:.2rem 0 0;color:var(--text-secondary);font-size:.75rem}.isomers{border-top:1px solid var(--border);padding-top:.75rem}.isomers__head{display:flex;justify-content:space-between;align-items:start}.isomers h3{margin:0;font-size:.9375rem}.isomers__head p{margin:.2rem 0;color:var(--text-muted);font-size:.75rem}.isomers select{padding:.375rem 2rem .375rem .5rem;border:1px solid var(--border);border-radius:.375rem;background:var(--surface);color:var(--text)}.isomer-list{display:grid;grid-template-columns:repeat(2,1fr);gap:.5rem;margin-top:.625rem}.isomer-list article{display:flex;justify-content:space-between;gap:.5rem;border:1px solid var(--border);border-radius:.375rem;padding:.5rem;background:var(--surface)}.isomer-list code{display:block;color:var(--text-muted);font-size:.6875rem}.isomer-list p{margin:.2rem 0 0;font-size:.6875rem;color:var(--text-muted)}.isomer-list article>div:last-child{display:flex;flex-direction:column;gap:.25rem;justify-content:center;white-space:nowrap}.error{color:var(--danger);font-size:.75rem}@media(max-width:760px){.compare-form{grid-template-columns:1fr}.compare-form>span{display:none}.molecule-grid,.isomer-list{grid-template-columns:1fr}}
</style>
