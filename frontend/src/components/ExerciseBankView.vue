<script setup lang="ts">
import { computed, ref } from 'vue'
import { exerciseSources, exercises, exerciseTopics, isExerciseAnswerCorrect, type Exercise, type ExerciseType } from '../data/exerciseBank'

defineProps<{ embedded?: boolean }>()

const typeFilter = ref<'all' | ExerciseType>('all')
const topicFilter = ref('全部')
const difficultyFilter = ref('全部')
const batchSize = ref(10)
const active = ref<Exercise[]>([])
const answers = ref<Record<string, string>>({})
const submitted = ref(false)

const filtered = computed(() => exercises.filter((item) =>
  (typeFilter.value === 'all' || item.type === typeFilter.value)
  && (topicFilter.value === '全部' || item.topic === topicFilter.value)
  && (difficultyFilter.value === '全部' || item.difficulty === difficultyFilter.value),
))
const score = computed(() => active.value.filter((item) => isExerciseAnswerCorrect(item, answers.value[item.id] ?? '')).length)

function startBatch(): void {
  const shuffled = [...filtered.value].sort(() => Math.random() - .5)
  active.value = shuffled.slice(0, Math.min(batchSize.value, shuffled.length))
  answers.value = {}
  submitted.value = false
}

function sourceFor(item: Exercise) {
  return exerciseSources.find((source) => source.id === item.sourceId)
}

startBatch()
</script>

<template>
  <section class="module exercise-bank" aria-labelledby="exercise-title">
    <header class="module__head" :class="{ 'module__head--embedded': embedded }">
      <div><p class="eyebrow">自建练习题库 · 待教师审核</p><h3 id="exercise-title">选择与填空练习</h3><p class="subtitle">共 {{ exercises.length }} 题（含模板扩写）；按条件随机抽题，提交后显示答案、解析和核对来源。</p></div>
      <span class="verified">{{ exercises.length }} 题已完成结构校验 · 未经教师审核</span>
    </header>

    <div class="filters">
      <label>题型<select v-model="typeFilter"><option value="all">全部</option><option value="choice">选择题</option><option value="blank">填空题</option></select></label>
      <label>知识点<select v-model="topicFilter"><option>全部</option><option v-for="topic in exerciseTopics" :key="topic">{{ topic }}</option></select></label>
      <label>难度<select v-model="difficultyFilter"><option>全部</option><option>基础</option><option>进阶</option><option>综合</option></select></label>
      <label>每组<select v-model.number="batchSize"><option :value="5">5题</option><option :value="10">10题</option><option :value="20">20题</option></select></label>
      <button class="primary" type="button" :disabled="filtered.length === 0" @click="startBatch">随机组题</button>
    </div>
    <p class="result-note">当前筛选 {{ filtered.length }} 题；题目自建、部分为模板扩写，不抓取或复制网络试题。答案以教材为准，使用须经化学教师审核。</p>

    <ol v-if="active.length" class="question-list">
      <li v-for="(item, index) in active" :key="item.id" class="question-card" :class="{ right: submitted && isExerciseAnswerCorrect(item, answers[item.id] ?? ''), wrong: submitted && !isExerciseAnswerCorrect(item, answers[item.id] ?? '') }">
        <div class="question-meta"><span>{{ index + 1 }}</span><b>{{ item.type === 'choice' ? '选择题' : '填空题' }}</b><i>{{ item.topic }}</i><i>{{ item.difficulty }}</i></div>
        <p class="prompt">{{ item.prompt }}</p>
        <div v-if="item.type === 'choice'" class="options">
          <label v-for="option in item.options" :key="option"><input v-model="answers[item.id]" type="radio" :name="item.id" :value="option" :disabled="submitted"><span>{{ option }}</span></label>
        </div>
        <label v-else class="blank-input"><span>答案</span><input v-model="answers[item.id]" type="text" :disabled="submitted" autocomplete="off" placeholder="请输入答案"></label>
        <div v-if="submitted" class="review">
          <strong>{{ isExerciseAnswerCorrect(item, answers[item.id] ?? '') ? '回答正确' : `正确答案：${item.answer}` }}</strong>
          <p>{{ item.explanation }}</p>
          <a v-if="sourceFor(item)" :href="sourceFor(item)?.url" target="_blank" rel="noopener noreferrer">核对依据：{{ sourceFor(item)?.title }}</a>
        </div>
      </li>
    </ol>
    <div v-else class="empty-state">当前筛选条件下没有题目，请调整筛选项。</div>

    <footer v-if="active.length" class="submit-bar">
      <div v-if="submitted"><strong>{{ score }} / {{ active.length }}</strong><span>正确率 {{ Math.round(score / active.length * 100) }}%</span></div>
      <span v-else>已作答 {{ active.filter((item) => answers[item.id]?.trim()).length }} / {{ active.length }}</span>
      <button v-if="!submitted" class="primary" type="button" @click="submitted = true">提交并查看解析</button>
      <button v-else class="secondary" type="button" @click="startBatch">再练一组</button>
    </footer>
  </section>
</template>

<style scoped>
.subtitle,.result-note{margin:.25rem 0 0;color:var(--text-muted);font-size:.75rem}.filters{display:grid;grid-template-columns:repeat(4,minmax(0,1fr)) auto;gap:.5rem;align-items:end;padding:.75rem;border:1px solid var(--border);border-radius:.5rem;background:var(--surface-2)}.filters label{display:grid;gap:.25rem;font-size:.7rem;color:var(--text-muted)}select,.blank-input input{min-height:2.25rem;border:1px solid var(--border);border-radius:.375rem;background:var(--surface);color:var(--text);padding:.4rem .5rem;font:inherit}.question-list{display:grid;gap:.625rem;margin:0;padding:0;list-style:none;counter-reset:q}.question-card{border:1px solid var(--border);border-radius:.5rem;padding:.75rem;background:var(--surface)}.question-card.right{border-left:3px solid var(--success)}.question-card.wrong{border-left:3px solid var(--danger)}.question-meta{display:flex;align-items:center;gap:.35rem}.question-meta>span{display:grid;place-items:center;width:1.35rem;height:1.35rem;border-radius:50%;background:var(--surface-2);font-size:.7rem;font-weight:700}.question-meta b,.question-meta i{font-size:.68rem;font-style:normal}.question-meta i{color:var(--text-muted);border-left:1px solid var(--border);padding-left:.35rem}.prompt{margin:.65rem 0;font-size:.88rem;font-weight:600}.options{display:grid;grid-template-columns:1fr 1fr;gap:.4rem}.options label{display:flex;align-items:center;gap:.45rem;padding:.45rem .55rem;border:1px solid var(--border);border-radius:.375rem;background:var(--surface-2);font-size:.78rem;cursor:pointer}.options label:has(input:checked){border-color:var(--accent);background:var(--surface)}.blank-input{display:flex;align-items:center;gap:.5rem;font-size:.75rem}.blank-input input{width:min(22rem,100%)}.review{margin-top:.65rem;padding:.6rem .7rem;border-radius:.375rem;background:var(--surface-2);font-size:.75rem}.review p{margin:.25rem 0;color:var(--text-secondary)}.review a{color:var(--accent);text-decoration:none}.submit-bar{position:sticky;bottom:.5rem;display:flex;justify-content:space-between;align-items:center;gap:1rem;padding:.7rem .8rem;border:1px solid var(--border-strong);border-radius:.5rem;background:var(--surface);box-shadow:0 6px 20px rgb(0 0 0/.12)}.submit-bar div{display:flex;align-items:center;gap:.5rem}.submit-bar span{color:var(--text-muted);font-size:.75rem}.secondary{min-height:2.375rem;border:1px solid var(--border);border-radius:.375rem;padding:.5rem .75rem;background:var(--surface-2);color:var(--text);cursor:pointer}@media(max-width:760px){.filters{grid-template-columns:1fr 1fr}.filters .primary{grid-column:1/-1}.options{grid-template-columns:1fr}.verified{display:none}}
</style>
