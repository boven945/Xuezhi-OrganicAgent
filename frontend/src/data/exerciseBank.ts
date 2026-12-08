export type ExerciseType = 'choice' | 'blank'
export type ExerciseDifficulty = '基础' | '进阶' | '综合'

export interface ExerciseSource {
  id: string
  title: string
  url: string
  note: string
}

export interface Exercise {
  id: string
  type: ExerciseType
  topic: string
  difficulty: ExerciseDifficulty
  prompt: string
  options?: string[]
  answer: string
  aliases?: string[]
  explanation: string
  sourceId: string
  /**
   * 审核状态。**恒为 `pending_teacher_review` 而非 `approved`**：
   * 题库为自建 + 模板扩写，虽经机器校验（id/答案/选项一致性），
   * 但未经资深化学教师逐题审核，不得渲染成「已审核 / 已认证」。
   * 教育部《中小学生生成式 AI 使用指南（2025）》要求教学内容经教师把关。
   */
  reviewStatus: 'pending_teacher_review'
}

export const exerciseSources: ExerciseSource[] = [
  {
    id: 'curriculum',
    title: '普通高中化学课程标准（2017年版2020年修订）',
    url: 'https://www.pep.com.cn/xw/zt/rjwy/gzkb2020/202205/P020220517517668288401.pdf',
    note: '用于限定高中有机化学的官能团、结构、性质和合成路线范围。',
  },
  {
    id: 'iupac',
    title: 'IUPAC Gold Book',
    url: 'https://goldbook.iupac.org/',
    note: '用于核对加成、取代、氧化等反应术语。',
  },
  {
    id: 'pubchem',
    title: 'NIH PubChem Compound',
    url: 'https://pubchem.ncbi.nlm.nih.gov/',
    note: '用于核对代表性物质的分子式、名称与结构标识。',
  },
]

const formulas = ['C₂H₄', 'C₂H₆O', 'C₂H₂', 'C₆H₆', 'C₆H₆O', 'C₂H₄O', 'C₃H₆O', 'C₂H₄O₂', 'C₄H₈O₂', 'C₂H₅Br', 'C₂H₇N', 'C₂H₅NO']
const groups = ['碳碳双键', '醇羟基', '碳碳三键', '苯环', '酚羟基', '醛基', '酮羰基', '羧基', '酯基', '碳卤键', '氨基', '酰胺基']

const compounds = [
  ['乙烯', 'C₂H₄', '碳碳双键'], ['乙醇', 'C₂H₆O', '醇羟基'], ['乙炔', 'C₂H₂', '碳碳三键'],
  ['苯', 'C₆H₆', '苯环'], ['苯酚', 'C₆H₆O', '酚羟基'], ['乙醛', 'C₂H₄O', '醛基'],
  ['丙酮', 'C₃H₆O', '酮羰基'], ['乙酸', 'C₂H₄O₂', '羧基'], ['乙酸乙酯', 'C₄H₈O₂', '酯基'],
  ['溴乙烷', 'C₂H₅Br', '碳卤键'], ['乙胺', 'C₂H₇N', '氨基'], ['乙酰胺', 'C₂H₅NO', '酰胺基'],
] as const

const pickDistractors = (pool: string[], correct: string, index: number) => {
  const rest = pool.filter((item) => item !== correct)
  return [correct, rest[index % rest.length], rest[(index + 3) % rest.length], rest[(index + 7) % rest.length]]
    .sort((a, b) => a.localeCompare(b, 'zh-CN'))
}

const compoundExercises: Exercise[] = compounds.flatMap(([name, formula, group], index) => [
  {
    id: `compound-formula-${index + 1}`, type: 'choice', topic: '组成与结构', difficulty: '基础',
    prompt: `${name}的分子式是（　）。`, options: pickDistractors(formulas, formula, index), answer: formula,
    aliases: [formula.replace(/[₂₃₄₅₆₇₈₉]/g, (c) => '₂₃₄₅₆₇₈₉'.indexOf(c) + 2 + '')],
    explanation: `${name}的分子式为 ${formula}。`, sourceId: 'pubchem', reviewStatus: 'pending_teacher_review',
  },
  {
    id: `compound-group-${index + 1}`, type: 'choice', topic: '官能团', difficulty: '基础',
    prompt: `${name}的特征结构是（　）。`, options: pickDistractors(groups, group, index), answer: group,
    explanation: `${name}按高中课程常用分类识别为含有${group}。`, sourceId: 'curriculum', reviewStatus: 'pending_teacher_review',
  },
  {
    id: `compound-blank-${index + 1}`, type: 'blank', topic: '组成与结构', difficulty: '基础',
    prompt: `填写${name}的分子式：____。`, answer: formula,
    aliases: [formula.replace(/₀/g, '0').replace(/₁/g, '1').replace(/₂/g, '2').replace(/₃/g, '3').replace(/₄/g, '4').replace(/₅/g, '5').replace(/₆/g, '6').replace(/₇/g, '7').replace(/₈/g, '8').replace(/₉/g, '9')],
    explanation: `${name}的分子式是 ${formula}。`, sourceId: 'pubchem', reviewStatus: 'pending_teacher_review',
  },
])

const reactionRows = [
  ['乙烯与溴发生反应', '加成反应', '溴水或溴的四氯化碳溶液', '碳碳双键断开一个键，两个溴原子分别加到双键两端'],
  ['乙醇催化氧化为乙醛', '氧化反应', 'Cu或Ag作催化剂并加热', '伯醇在该条件下氧化为醛'],
  ['乙醛氧化为乙酸', '氧化反应', '氧气或合适的氧化剂', '醛基易进一步氧化为羧基'],
  ['乙酸与乙醇生成乙酸乙酯', '酯化反应', '浓硫酸、加热', '羧酸与醇生成酯和水，反应可逆'],
  ['溴乙烷生成乙醇', '取代反应', 'NaOH水溶液、加热', '溴原子被羟基取代'],
  ['溴乙烷生成乙烯', '消去反应', 'NaOH醇溶液、加热', '分子脱去HBr并形成碳碳双键'],
  ['乙醇生成乙烯', '消去反应', '浓硫酸、170 ℃', '醇分子内脱水形成碳碳双键'],
  ['苯与液溴生成溴苯', '取代反应', 'FeBr₃作催化剂', '苯环上的氢原子被溴原子取代'],
  ['乙酸乙酯在碱性条件下水解', '水解反应', 'NaOH水溶液、加热', '酯水解生成羧酸盐和醇'],
  ['乙烯与水生成乙醇', '加成反应', '催化剂、加热、加压', '水的组成部分加到碳碳双键两端'],
] as const

const reactionTypes = ['加成反应', '氧化反应', '酯化反应', '取代反应', '消去反应', '水解反应']
const conditions = [...new Set(reactionRows.map((row) => row[2]))]
const reactionExercises: Exercise[] = reactionRows.flatMap(([scene, type, condition, reason], index) => [
  {
    id: `reaction-type-${index + 1}`, type: 'choice', topic: '反应类型', difficulty: '进阶',
    prompt: `${scene}，主要反应类型是（　）。`, options: pickDistractors(reactionTypes, type, index), answer: type,
    explanation: `${reason}，因此属于${type}。`, sourceId: 'iupac', reviewStatus: 'pending_teacher_review',
  },
  {
    id: `reaction-condition-${index + 1}`, type: 'choice', topic: '反应条件', difficulty: '进阶',
    prompt: `${scene}的常用条件是（　）。`, options: pickDistractors(conditions, condition, index), answer: condition,
    explanation: `高中常用条件为“${condition}”；区分水溶液/醇溶液等条件是判断产物的关键。`, sourceId: 'curriculum', reviewStatus: 'pending_teacher_review',
  },
  {
    id: `reaction-blank-${index + 1}`, type: 'blank', topic: '反应类型', difficulty: '进阶',
    prompt: `${scene}属于____反应。`, answer: type, aliases: [type.replace('反应', '')],
    explanation: `${reason}，所以判断为${type}。`, sourceId: 'iupac', reviewStatus: 'pending_teacher_review',
  },
])

const conceptExercises: Exercise[] = [
  ['concept-1', 'choice', '同分异构', '基础', '下列互为同分异构体的是（　）。', ['乙醇与二甲醚', '乙醇与乙酸', '乙烯与乙炔', '苯与苯酚'], '乙醇与二甲醚', '乙醇和二甲醚分子式均为 C₂H₆O，但连接方式不同。'],
  ['concept-2', 'choice', '同分异构', '进阶', '丙醛与丙酮的关系是（　）。', ['同一种物质', '同系物', '官能团异构体', '对映异构体'], '官能团异构体', '两者分子式均为 C₃H₆O，分别含醛基和酮羰基。'],
  ['concept-3', 'choice', '实验鉴别', '基础', '可用于检验碳碳双键的试剂是（　）。', ['溴水', 'NaCl溶液', '稀盐酸', '蒸馏水'], '溴水', '烯烃能与溴发生加成，使溴水褪色。'],
  ['concept-4', 'choice', '实验鉴别', '进阶', '可区分乙醛和丙酮的试剂是（　）。', ['银氨溶液', 'NaCl溶液', '稀硫酸', '乙醇'], '银氨溶液', '乙醛含醛基，可发生银镜反应；丙酮通常不能。'],
  ['concept-5', 'choice', '实验鉴别', '进阶', '可区分乙酸和乙醇的试剂是（　）。', ['NaHCO₃溶液', 'NaCl溶液', '溴水', '苯'], 'NaHCO₃溶液', '乙酸与碳酸氢钠反应放出二氧化碳，乙醇不发生该反应。'],
  ['concept-6', 'choice', '有机合成', '综合', '由乙烯制备乙酸乙酯的合理顺序是（　）。', ['加成→氧化→氧化→酯化', '氧化→加成→消去→酯化', '取代→水解→加成→氧化', '消去→取代→水解→还原'], '加成→氧化→氧化→酯化', '乙烯先水合得乙醇，再依次氧化为乙醛、乙酸，最后与乙醇酯化。'],
  ['concept-7', 'choice', '有机合成', '综合', '溴乙烷分别与NaOH水溶液和醇溶液加热，主要产物依次是（　）。', ['乙醇、乙烯', '乙烯、乙醇', '乙醛、乙酸', '乙酸、乙醇'], '乙醇、乙烯', '水溶液促进取代，醇溶液促进消去。'],
  ['concept-8', 'choice', '性质判断', '基础', '能与NaHCO₃溶液反应放出CO₂的是（　）。', ['乙酸', '乙醇', '苯酚', '乙酸乙酯'], '乙酸', '乙酸含羧基，酸性强于碳酸，可与碳酸氢钠反应。'],
  ['concept-9', 'blank', '同分异构', '基础', '分子式相同而结构不同的化合物互称为____。', undefined, '同分异构体', '同分异构体具有相同分子式和不同结构。'],
  ['concept-10', 'blank', '官能团', '基础', '乙醛中决定其特征反应的官能团是____。', undefined, '醛基', '醛基易被氧化，可发生银镜反应。'],
  ['concept-11', 'blank', '反应条件', '进阶', '溴乙烷水解制乙醇应使用NaOH的____溶液。', undefined, '水', '水溶液条件有利于卤代烃发生水解取代。'],
  ['concept-12', 'blank', '反应条件', '进阶', '溴乙烷消去制乙烯应使用NaOH的____溶液。', undefined, '醇', '醇溶液加热有利于卤代烃发生消去。'],
  ['concept-13', 'blank', '有机合成', '综合', '乙醇连续氧化时，先生成乙醛，继续氧化生成____。', undefined, '乙酸', '伯醇可依次氧化为醛和羧酸。'],
  ['concept-14', 'blank', '实验鉴别', '进阶', '醛类与银氨溶液反应生成光亮银层的实验称为____反应。', undefined, '银镜', '银镜反应是高中阶段检验醛基的常见方法。'],
] .map(([id, type, topic, difficulty, prompt, options, answer, explanation]) => ({
  id, type, topic, difficulty, prompt, options, answer, aliases: type === 'blank' ? [`${answer}反应`] : undefined,
  explanation, sourceId: topic === '组成与结构' ? 'pubchem' : 'curriculum', reviewStatus: 'pending_teacher_review',
})) as Exercise[]

interface DrillFact {
  label: string
  stem: string
  answer: string
  distractors: string[]
  explanation: string
  topic: string
  difficulty: ExerciseDifficulty
  sourceId: string
}

const compoundFacts: DrillFact[] = compounds.flatMap(([name, formula, group], index) => [
  {
    label: `${name}—分子式`, stem: `${name}的分子式为`, answer: formula,
    distractors: formulas.filter((item) => item !== formula).slice(index % 5, index % 5 + 3),
    explanation: `${name}的分子式是 ${formula}。`, topic: '组成与结构', difficulty: '基础', sourceId: 'pubchem',
  },
  {
    label: `${name}—特征结构`, stem: `${name}的特征结构为`, answer: group,
    distractors: groups.filter((item) => item !== group).slice(index % 5, index % 5 + 3),
    explanation: `${name}在高中有机化学分类中识别为含有${group}。`, topic: '官能团', difficulty: '基础', sourceId: 'curriculum',
  },
])

const reactionFacts: DrillFact[] = reactionRows.flatMap(([scene, type, condition, reason], index) => [
  {
    label: `${scene}—反应类型`, stem: `${scene}的主要反应类型为`, answer: type,
    distractors: reactionTypes.filter((item) => item !== type).slice(index % 3, index % 3 + 3),
    explanation: `${reason}，所以属于${type}。`, topic: '反应类型', difficulty: '进阶', sourceId: 'iupac',
  },
  {
    label: `${scene}—反应条件`, stem: `${scene}的常用条件为`, answer: condition,
    distractors: conditions.filter((item) => item !== condition).slice(index % 5, index % 5 + 3),
    explanation: `该转化的高中常用条件是“${condition}”。`, topic: '反应条件', difficulty: '进阶', sourceId: 'curriculum',
  },
])

const definitionFacts: DrillFact[] = [
  ['同分异构体', '分子式相同而结构不同的化合物互称为', '同分异构体', ['同系物', '同位素', '同素异形体'], '同分异构体具有相同分子式，但原子连接或空间排布不同。', '同分异构'],
  ['同系物', '结构相似且组成相差若干个CH₂原子团的有机物互称为', '同系物', ['同分异构体', '同位素', '同素异形体'], '同系物应属于同一类别，结构相似并具有相同通式。', '组成与结构'],
  ['加成反应', '碳碳双键两端结合新原子或原子团的反应通常称为', '加成反应', ['取代反应', '消去反应', '酯化反应'], '加成反应会降低不饱和度，双键或三键是常见反应部位。', '反应类型'],
  ['取代反应', '有机物中的原子或原子团被其他原子或原子团替代的反应称为', '取代反应', ['加成反应', '消去反应', '氧化反应'], '取代反应的关键是发生替换，而不是简单结合。', '反应类型'],
  ['消去反应', '一个有机分子脱去小分子并形成不饱和键的反应称为', '消去反应', ['加成反应', '取代反应', '还原反应'], '消去反应常形成碳碳双键或三键。', '反应类型'],
  ['酯化反应', '羧酸与醇生成酯和水的反应称为', '酯化反应', ['水解反应', '加成反应', '消去反应'], '酯化反应通常可逆，常用浓硫酸催化并加热。', '反应类型'],
  ['醛基检验', '高中阶段检验醛基的典型反应之一是', '银镜反应', ['酯化反应', '显色反应', '消去反应'], '含醛基的物质可与银氨溶液反应生成银镜。', '实验鉴别'],
  ['羧基检验', '用碳酸氢钠溶液检验羧基时产生的气体是', '二氧化碳', ['氢气', '氧气', '甲烷'], '羧酸的酸性强于碳酸，可与碳酸氢钠反应放出二氧化碳。', '实验鉴别'],
  ['烯烃检验', '乙烯使溴水褪色时发生的主要反应类型是', '加成反应', ['取代反应', '酯化反应', '水解反应'], '溴分子加到碳碳双键两端，使溴水褪色。', '实验鉴别'],
  ['醇的氧化', '乙醇催化氧化生成的第一种有机产物是', '乙醛', ['乙酸', '乙烯', '乙酸乙酯'], '乙醇作为伯醇，适度催化氧化先生成乙醛。', '性质判断'],
  ['酯的水解', '乙酸乙酯水解可生成乙酸和', '乙醇', ['乙醛', '乙烯', '乙炔'], '酯水解生成相应的羧酸和醇。', '性质判断'],
  ['卤代烃消去', '溴乙烷在NaOH醇溶液中加热的主要有机产物是', '乙烯', ['乙醇', '乙醛', '乙酸'], '醇溶强碱条件促进消去反应，生成乙烯。', '有机合成'],
].map(([label, stem, answer, distractors, explanation, topic]) => ({
  label, stem, answer, distractors, explanation, topic, difficulty: '进阶' as const, sourceId: 'curriculum',
})) as DrillFact[]

const drillFacts = [...compoundFacts, ...reactionFacts, ...definitionFacts]
const drillExercises: Exercise[] = drillFacts.flatMap((fact, index) => {
  const options = [fact.answer, ...fact.distractors].slice(0, 4).sort((a, b) => a.localeCompare(b, 'zh-CN'))
  const common = { topic: fact.topic, difficulty: fact.difficulty, answer: fact.answer, explanation: fact.explanation, sourceId: fact.sourceId, reviewStatus: 'pending_teacher_review' as const }
  return [
    { ...common, id: `drill-${index + 1}-a`, type: 'choice' as const, prompt: `专项辨析：${fact.stem}（　）。`, options },
    { ...common, id: `drill-${index + 1}-b`, type: 'blank' as const, prompt: `快速回忆：${fact.stem}____。` },
    { ...common, id: `drill-${index + 1}-c`, type: 'choice' as const, prompt: `知识核验：与“${fact.label}”正确对应的是（　）。`, options },
    { ...common, id: `drill-${index + 1}-d`, type: 'blank' as const, prompt: `迁移巩固：请写出“${fact.label}”对应的规范答案：____。` },
  ]
})

export const exercises: Exercise[] = [...compoundExercises, ...reactionExercises, ...conceptExercises, ...drillExercises]

export const exerciseTopics = [...new Set(exercises.map((item) => item.topic))]

export function normalizeExerciseAnswer(value: string): string {
  return value.trim().toLowerCase().replace(/[\s　()（）·,.，。;；:：]/g, '')
    .replace(/[₀₁₂₃₄₅₆₇₈₉]/g, (c) => `${'₀₁₂₃₄₅₆₇₈₉'.indexOf(c)}`)
}

export function isExerciseAnswerCorrect(exercise: Exercise, value: string): boolean {
  const expected = [exercise.answer, ...(exercise.aliases ?? [])].map(normalizeExerciseAnswer)
  return expected.includes(normalizeExerciseAnswer(value))
}

