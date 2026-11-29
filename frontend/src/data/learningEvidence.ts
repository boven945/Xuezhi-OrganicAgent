import { knowledgeNodes } from './learningLab'

export interface LearningEvidence {
  ruleId: string
  topics: string[]
  conditionCorrect: boolean
  explanationComplete: boolean
  score: number
  recordedAt: string
}

const KEY = 'xuezhi-learning-evidence-v2'

export function readEvidence(): LearningEvidence[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown
    return Array.isArray(parsed) ? parsed.filter((item): item is LearningEvidence =>
      typeof item === 'object' && item !== null && typeof (item as LearningEvidence).ruleId === 'string',
    ) : []
  } catch { return [] }
}

export function recordEvidence(input: Omit<LearningEvidence, 'score' | 'recordedAt'>): LearningEvidence {
  const score = (input.conditionCorrect ? 70 : 0) + (input.explanationComplete ? 30 : 0)
  const next: LearningEvidence = { ...input, score, recordedAt: new Date().toISOString() }
  const records = readEvidence()
  const previous = records.findIndex((item) => item.ruleId === input.ruleId)
  if (previous < 0) records.push(next)
  else if (records[previous].score <= score) records[previous] = next
  localStorage.setItem(KEY, JSON.stringify(records))
  return next
}

export function masteryFromEvidence(records = readEvidence()): Record<string, number | null> {
  return Object.fromEntries(knowledgeNodes.map((node) => {
    const scores = records.filter((item) => item.topics.includes(node.label)).map((item) => item.score)
    return [node.id, scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null]
  }))
}

export function evidenceCountFor(nodeLabel: string, records = readEvidence()): number {
  return records.filter((item) => item.topics.includes(nodeLabel)).length
}
