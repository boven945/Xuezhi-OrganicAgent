<script setup lang="ts">
import { computed, ref } from 'vue'
import { reactionRules, substances, type ReactionRule } from '../data/learningLab'
import { recordEvidence } from '../data/learningEvidence'

defineProps<{ embedded?: boolean }>()

const start = ref('ethanol')
const target = ref('ethyl-acetate')
const path = ref<ReactionRule[]>([])
const searched = ref(false)
const activeStep = ref(0)
const answers = ref<Record<string, string>>({})
const explanations = ref<Record<string, string>>({})
const checked = ref<Record<string, boolean>>({})
const evidenceScores = ref<Record<string, number>>({})

const byId = (id: string) => substances.find((s) => s.id === id)!
const active = computed(() => path.value[activeStep.value])

function search(): void {
  searched.value = true
  path.value = []
  activeStep.value = 0
  const queue: { id: string; steps: ReactionRule[] }[] = [{ id: start.value, steps: [] }]
  const seen = new Set([start.value])
  while (queue.length) {
    const current = queue.shift()!
    if (current.id === target.value) { path.value = current.steps; return }
    for (const rule of reactionRules.filter((r) => r.from === current.id)) {
      if (!seen.has(rule.to) && current.steps.length < 4) {
        seen.add(rule.to)
        queue.push({ id: rule.to, steps: [...current.steps, rule] })
      }
    }
  }
}

function options(rule: ReactionRule): string[] {
  const values = [rule.condition, ...rule.distractors]
  const offset = Number(rule.id.slice(1)) % values.length
  return [...values.slice(offset), ...values.slice(0, offset)]
}
function verify(rule: ReactionRule): void {
  checked.value[rule.id] = true
  const evidence = recordEvidence({
    ruleId: rule.id,
    topics: rule.knowledge,
    conditionCorrect: answers.value[rule.id] === rule.condition,
    explanationComplete: (explanations.value[rule.id]?.trim().length ?? 0) >= 12,
  })
  evidenceScores.value[rule.id] = evidence.score
  window.dispatchEvent(new CustomEvent('xuezhi-evidence-updated'))
}
search()
</script>

<template>
  <section class="module reaction-view">
    <header class="module__head" :class="{ 'module__head--embedded': embedded }">
      <div><p class="eyebrow">高中课程范围规则库 · {{ reactionRules.length }} 条</p><component :is="embedded ? 'h3' : 'h2'">有机反应路径探索与验证</component></div>
      <span class="verified verified--pending">机器已校验 · 待教师签署</span>
    </header>

    <div class="route-form">
      <label>起始物<select v-model="start"><option v-for="s in substances" :key="s.id" :value="s.id">{{ s.name }} · {{ s.formula }}</option></select></label>
      <span class="route-form__to">转化为</span>
      <label>目标产物<select v-model="target"><option v-for="s in substances" :key="s.id" :value="s.id">{{ s.name }} · {{ s.formula }}</option></select></label>
      <button class="primary" :disabled="start === target" @click="search">探索路径</button>
    </div>

    <div class="trust-note"><strong>结果边界</strong> 当前只搜索下方有来源记录的内置规则，最多 4 步；“未找到”不代表化学上不存在路径。</div>
    <div v-if="path.length" class="path-map" aria-label="反应关系图">
      <template v-for="(step, index) in path" :key="step.id">
        <button class="path-node" :class="{ active: activeStep === index }" @click="activeStep = index">
          <span>{{ byId(step.from).formula }}</span><strong>{{ byId(step.from).name }}</strong>
        </button>
        <button class="path-edge" :class="{ active: activeStep === index }" @click="activeStep = index">
          <span>{{ step.type }}</span><small>{{ step.condition }}</small>
        </button>
      </template>
      <button class="path-node path-node--target" :class="{ active: activeStep === path.length - 1 }">
        <span>{{ byId(path[path.length - 1].to).formula }}</span><strong>{{ byId(path[path.length - 1].to).name }}</strong>
      </button>
    </div>
    <div v-else-if="searched" class="empty-state">当前规则范围内未找到 4 步以内的路径。请更换物质组合。</div>

    <article v-if="active" class="step-card">
      <div class="step-card__title"><span>步骤 {{ activeStep + 1 }} / {{ path.length }}</span><h3>{{ active.type }}</h3></div>
      <code class="equation">{{ active.equation }}</code>
      <div class="challenge">
        <fieldset>
          <legend>选择正确反应条件</legend>
          <label v-for="option in options(active)" :key="option" class="choice" :class="{ correct: checked[active.id] && option === active.condition, wrong: checked[active.id] && answers[active.id] === option && option !== active.condition }">
            <input v-model="answers[active.id]" type="radio" :name="active.id" :value="option" />{{ option }}
          </label>
        </fieldset>
        <label class="explain">用自己的话解释这一步<textarea v-model="explanations[active.id]" rows="3" placeholder="提示：从官能团如何变化开始……" /></label>
      </div>
      <div class="step-card__actions">
        <button class="primary" :disabled="!answers[active.id]" @click="verify(active)">验证选择</button>
        <p v-if="checked[active.id]" :class="answers[active.id] === active.condition ? 'feedback good' : 'feedback bad'">
          {{ answers[active.id] === active.condition ? '判断正确。' : '条件不匹配，请结合官能团变化再判断。' }}{{ active.basis }}
        </p>
        <span v-if="evidenceScores[active.id] !== undefined" class="evidence-score">本次证据 {{ evidenceScores[active.id] }}/100</span>
      </div>
      <details><summary>查看知识依据与审核信息</summary><p>{{ active.basis }}</p><dl class="audit"><div><dt>适用范围</dt><dd>{{ active.scope }}</dd></div><div><dt>来源映射</dt><dd>{{ active.source.title }} · {{ active.source.locator }}</dd></div><div><dt>规则版本</dt><dd>{{ active.version }}</dd></div><div><dt>审核状态</dt><dd>机器一致性校验通过；教师审核待签署</dd></div></dl><div class="tags"><span v-for="k in active.knowledge" :key="k">{{ k }}</span></div></details>
    </article>
  </section>
</template>

<style scoped>
.route-form{display:grid;grid-template-columns:1fr auto 1fr auto;align-items:end;gap:.625rem;padding:.75rem;background:var(--surface-2);border:1px solid var(--border);border-radius:.5rem}.route-form label{display:grid;gap:.3rem;font-size:.75rem;color:var(--text-muted)}select{min-height:2.375rem;padding:.45rem 2rem .45rem .625rem;border:1px solid var(--border);border-radius:.375rem;background:var(--surface);font:inherit;color:var(--text)}.route-form__to{padding-bottom:.55rem;color:var(--text-muted);font-size:.75rem}.trust-note{font-size:.75rem;color:var(--text-secondary);padding:.55rem .7rem;border:1px solid var(--border);border-left:3px solid var(--warning);background:var(--surface-2)}.path-map{display:flex;align-items:stretch;overflow-x:auto;padding:.375rem 0 .75rem}.path-node,.path-edge{border:1px solid var(--border);background:var(--surface);color:var(--text);min-width:7.5rem;padding:.625rem;cursor:pointer}.path-node{border-radius:.375rem;display:grid;gap:.125rem}.path-node span,.path-edge small{color:var(--text-muted);font-size:.6875rem}.path-node strong{font-size:.875rem}.path-edge{border-width:1px 0;min-width:9rem;position:relative}.path-edge::after{content:'›';position:absolute;right:-.15rem;font-size:1.25rem;color:var(--text-muted)}.path-edge span,.path-edge small{display:block}.path-node.active,.path-edge.active{border-color:var(--accent);background:var(--surface)}.path-node--target{border-color:var(--border-strong)}.step-card{border:1px solid var(--border);border-radius:.5rem;padding:.75rem;display:grid;gap:.75rem}.step-card__title{display:flex;align-items:center;gap:.625rem}.step-card__title span{font-size:.6875rem;color:var(--accent);font-weight:600}.step-card h3{margin:0;font-size:1rem}.equation{font-size:.9375rem;padding:.625rem;background:var(--surface-2);border-radius:.375rem;overflow:auto}.challenge{display:grid;grid-template-columns:1fr 1fr;gap:1rem}fieldset{border:0;padding:0;margin:0}legend,.explain{font-size:.75rem;font-weight:600}.choice{display:flex;gap:.5rem;align-items:center;padding:.375rem .5rem;margin-top:.3rem;border:1px solid var(--border);border-radius:.375rem;font-size:.75rem;font-weight:400;background:var(--surface)}.choice.correct{border-color:var(--success);color:var(--success)}.choice.wrong{border-color:var(--danger);color:var(--danger)}textarea{width:100%;margin-top:.3rem;resize:vertical;border:1px solid var(--border);background:var(--surface-2);color:var(--text);border-radius:.375rem;padding:.5rem;font:inherit}.step-card__actions{display:flex;align-items:center;gap:.625rem;flex-wrap:wrap}.feedback{margin:0;font-size:.75rem}.good{color:var(--success)}.bad{color:var(--danger)}.evidence-score{font-size:.6875rem;color:var(--text-muted);margin-left:auto}details{font-size:.75rem;border-top:1px solid var(--border);padding-top:.625rem}summary{cursor:pointer;color:var(--text-secondary)}.audit{display:grid;gap:.25rem;margin:.5rem 0}.audit div{display:grid;grid-template-columns:5rem 1fr;gap:.5rem}.audit dt{color:var(--text-muted)}.audit dd{margin:0}.tags{display:flex;gap:.3rem}.tags span{padding:.125rem .375rem;border:1px solid var(--border);border-radius:.375rem;background:var(--surface-2);color:var(--text-muted);font-size:.6875rem}@media(max-width:720px){.route-form{grid-template-columns:1fr}.route-form__to{display:none}.challenge{grid-template-columns:1fr}}
</style>
