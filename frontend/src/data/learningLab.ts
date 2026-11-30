export interface Substance {
  id: string
  name: string
  formula: string
  smiles: string
  groups: string[]
}

export interface ReactionRule {
  id: string
  from: string
  to: string
  type: string
  condition: string
  equation: string
  basis: string
  distractors: string[]
  knowledge: string[]
  scope: string
  source: { title: string; locator: string }
  reviewStatus: 'machine_checked' | 'teacher_approved'
  version: string
}

export const substances: Substance[] = [
  { id: 'ethene', name: '乙烯', formula: 'C₂H₄', smiles: 'C=C', groups: ['碳碳双键'] },
  { id: 'ethanol', name: '乙醇', formula: 'C₂H₆O', smiles: 'CCO', groups: ['羟基'] },
  { id: 'ethanal', name: '乙醛', formula: 'C₂H₄O', smiles: 'CC=O', groups: ['醛基'] },
  { id: 'acetic-acid', name: '乙酸', formula: 'C₂H₄O₂', smiles: 'CC(=O)O', groups: ['羧基'] },
  { id: 'ethyl-acetate', name: '乙酸乙酯', formula: 'C₄H₈O₂', smiles: 'CC(=O)OCC', groups: ['酯基'] },
  { id: 'bromoethane', name: '溴乙烷', formula: 'C₂H₅Br', smiles: 'CCBr', groups: ['卤素原子'] },
  { id: 'ethylamine', name: '乙胺', formula: 'C₂H₇N', smiles: 'CCN', groups: ['氨基'] },
]

export const reactionRules: ReactionRule[] = [
  { id: 'r1', from: 'ethene', to: 'ethanol', type: '加成反应', condition: 'H₂O，催化剂，加热、加压', equation: 'CH₂=CH₂ + H₂O → CH₃CH₂OH', basis: '烯烃的碳碳双键可与水发生加成，生成醇。', distractors: ['NaOH 醇溶液，加热', '浓硫酸，170 ℃'], knowledge: ['碳碳双键', '加成反应'], scope: '高中常见烯烃与水的加成', source: { title: '普通高中化学课程内容映射', locator: '有机化合物的结构与性质：烯烃' }, reviewStatus: 'machine_checked', version: '2026.11-r1' },
  { id: 'r2', from: 'ethanol', to: 'ethanal', type: '氧化反应', condition: 'Cu 或 Ag，加热', equation: '2CH₃CH₂OH + O₂ → 2CH₃CHO + 2H₂O', basis: '含 α-H 的伯醇催化氧化首先生成醛。', distractors: ['浓硫酸，加热', 'NaOH 水溶液，加热'], knowledge: ['羟基', '氧化反应'], scope: '乙醇的催化氧化', source: { title: '普通高中化学课程内容映射', locator: '烃的含氧衍生物：醇' }, reviewStatus: 'machine_checked', version: '2026.11-r1' },
  { id: 'r3', from: 'ethanal', to: 'acetic-acid', type: '氧化反应', condition: 'O₂ 或酸性 KMnO₄', equation: '2CH₃CHO + O₂ → 2CH₃COOH', basis: '醛基易被氧化为羧基，可用银氨溶液等检验。', distractors: ['H₂，Ni，加热', '浓硫酸，170 ℃'], knowledge: ['醛基', '羧基', '氧化反应'], scope: '乙醛氧化为乙酸', source: { title: '普通高中化学课程内容映射', locator: '烃的含氧衍生物：醛' }, reviewStatus: 'machine_checked', version: '2026.11-r1' },
  { id: 'r4', from: 'acetic-acid', to: 'ethyl-acetate', type: '酯化反应', condition: '乙醇、浓硫酸，加热', equation: 'CH₃COOH + C₂H₅OH ⇌ CH₃COOC₂H₅ + H₂O', basis: '羧酸与醇在浓硫酸催化、加热条件下发生可逆酯化。', distractors: ['NaOH 水溶液，加热', '溴水，常温'], knowledge: ['羧基', '羟基', '酯化反应'], scope: '乙酸与乙醇的酯化', source: { title: '普通高中化学课程内容映射', locator: '烃的含氧衍生物：羧酸与酯' }, reviewStatus: 'machine_checked', version: '2026.11-r1' },
  { id: 'r5', from: 'ethanol', to: 'ethyl-acetate', type: '酯化反应', condition: '乙酸、浓硫酸，加热', equation: 'CH₃COOH + C₂H₅OH ⇌ CH₃COOC₂H₅ + H₂O', basis: '乙醇提供乙氧基片段，乙酸提供酰基片段。', distractors: ['O₂，Cu，加热', 'NaOH 醇溶液，加热'], knowledge: ['羟基', '羧基', '酯化反应'], scope: '乙醇与乙酸的酯化', source: { title: '普通高中化学课程内容映射', locator: '烃的含氧衍生物：羧酸与酯' }, reviewStatus: 'machine_checked', version: '2026.11-r1' },
  { id: 'r6', from: 'bromoethane', to: 'ethanol', type: '取代反应', condition: 'NaOH 水溶液，加热', equation: 'C₂H₅Br + NaOH → C₂H₅OH + NaBr', basis: '卤代烃在碱性水溶液中水解，卤素原子被羟基取代。', distractors: ['NaOH 醇溶液，加热', '浓硫酸，加热'], knowledge: ['卤代烃', '取代反应'], scope: '一卤代烃的水解', source: { title: '普通高中化学课程内容映射', locator: '卤代烃' }, reviewStatus: 'machine_checked', version: '2026.11-r1' },
  { id: 'r7', from: 'bromoethane', to: 'ethene', type: '消去反应', condition: 'NaOH 醇溶液，加热', equation: 'C₂H₅Br + NaOH → CH₂=CH₂ + NaBr + H₂O', basis: '卤代烃在强碱醇溶液中消去 HX，形成碳碳双键。', distractors: ['NaOH 水溶液，加热', '溴水，常温'], knowledge: ['卤代烃', '消去反应'], scope: '溴乙烷的消去', source: { title: '普通高中化学课程内容映射', locator: '卤代烃' }, reviewStatus: 'machine_checked', version: '2026.11-r1' },
]

export const isomerSets: Record<string, { name: string; smiles: string; note: string }[]> = {
  'C₂H₆O': [
    { name: '乙醇', smiles: 'CCO', note: '醇；含羟基，可与钠反应' },
    { name: '二甲醚', smiles: 'COC', note: '醚；官能团与乙醇不同' },
  ],
  'C₃H₆O': [
    { name: '丙醛', smiles: 'CCC=O', note: '醛；可发生银镜反应' },
    { name: '丙酮', smiles: 'CC(=O)C', note: '酮；不能发生银镜反应' },
  ],
  'C₄H₈O₂': [
    { name: '乙酸乙酯', smiles: 'CC(=O)OCC', note: '酯；有果香，可水解' },
    { name: '甲酸丙酯', smiles: 'CCCOC=O', note: '酯；碳骨架连接方式不同' },
    { name: '丁酸', smiles: 'CCCC(=O)O', note: '羧酸；显酸性' },
    { name: '2-甲基丙酸', smiles: 'CC(C)C(=O)O', note: '羧酸；碳骨架有支链' },
  ],
}

export interface KnowledgeNode { id: string; label: string; kind: 'group' | 'property' | 'reaction' | 'condition'; x: number; y: number; note: string }
export const knowledgeNodes: KnowledgeNode[] = [
  { id: 'alkene', label: '碳碳双键', kind: 'group', x: 80, y: 90, note: '烯烃的特征官能团，是加成与氧化反应的结构基础。' },
  { id: 'hydroxyl', label: '羟基', kind: 'group', x: 270, y: 70, note: '决定醇的主要化学性质。' },
  { id: 'aldehyde', label: '醛基', kind: 'group', x: 465, y: 90, note: '易被氧化，可用银氨溶液检验。' },
  { id: 'carboxyl', label: '羧基', kind: 'group', x: 645, y: 75, note: '具有酸性，可与醇发生酯化。' },
  { id: 'addition', label: '加成反应', kind: 'reaction', x: 110, y: 245, note: '双键两端分别结合新的原子或原子团。' },
  { id: 'oxidation', label: '氧化反应', kind: 'reaction', x: 345, y: 235, note: '有机物加氧或去氢，高中阶段常用官能团变化判断。' },
  { id: 'esterification', label: '酯化反应', kind: 'reaction', x: 595, y: 240, note: '羧酸与醇生成酯和水的可逆反应。' },
  { id: 'catalyst', label: '催化剂', kind: 'condition', x: 215, y: 380, note: '改变反应速率，不改变平衡常数。' },
  { id: 'heat', label: '加热', kind: 'condition', x: 470, y: 380, note: '常用于提高反应速率或配合特定反应条件。' },
  { id: 'test', label: '特征检验', kind: 'property', x: 685, y: 375, note: '利用可观察现象区分官能团或物质。' },
  { id: 'halogenoalkane', label: '卤代烃', kind: 'group', x: 105, y: 500, note: '烃分子中的氢原子被卤素原子取代后的化合物。' },
  { id: 'substitution', label: '取代反应', kind: 'reaction', x: 370, y: 500, note: '有机物中的原子或原子团被其他原子或原子团替代。' },
  { id: 'elimination', label: '消去反应', kind: 'reaction', x: 650, y: 500, note: '从一个有机物分子中脱去小分子并形成不饱和键。' },
]

export const knowledgeEdges = [
  ['alkene', 'addition'], ['addition', 'hydroxyl'], ['hydroxyl', 'oxidation'], ['oxidation', 'aldehyde'],
  ['aldehyde', 'oxidation'], ['oxidation', 'carboxyl'], ['hydroxyl', 'esterification'], ['carboxyl', 'esterification'],
  ['catalyst', 'addition'], ['catalyst', 'esterification'], ['heat', 'oxidation'], ['heat', 'esterification'], ['aldehyde', 'test'],
  ['halogenoalkane', 'substitution'], ['halogenoalkane', 'elimination'], ['substitution', 'hydroxyl'], ['elimination', 'alkene'],
] as const
