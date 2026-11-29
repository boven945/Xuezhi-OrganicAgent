import { describe, expect, it } from 'vitest'

import { knowledgeNodes, reactionRules, substances } from '../src/data/learningLab'
import { masteryFromEvidence, recordEvidence } from '../src/data/learningEvidence'

describe('学习实验室规则可信性', () => {
  it('每条反应规则都有合法端点、版本、范围和来源', () => {
    const substancesIds = new Set(substances.map((item) => item.id))
    for (const rule of reactionRules) {
      expect(substancesIds.has(rule.from)).toBe(true)
      expect(substancesIds.has(rule.to)).toBe(true)
      expect(rule.from).not.toBe(rule.to)
      expect(rule.version).toMatch(/^\d{4}\.\d{2}-r\d+$/)
      expect(rule.scope.length).toBeGreaterThan(4)
      expect(rule.source.title.length).toBeGreaterThan(0)
      expect(rule.source.locator.length).toBeGreaterThan(0)
      expect(rule.reviewStatus).toBe('machine_checked')
      expect(new Set([rule.condition, ...rule.distractors]).size).toBe(3)
    }
  })

  it('规则引用的知识点都存在于知识图谱', () => {
    const labels = new Set(knowledgeNodes.map((node) => node.label))
    for (const rule of reactionRules) {
      for (const topic of rule.knowledge) expect(labels.has(topic)).toBe(true)
    }
  })

  it('数据主键唯一且知识图谱边界可解析', () => {
    expect(new Set(substances.map((item) => item.id)).size).toBe(substances.length)
    expect(new Set(reactionRules.map((item) => item.id)).size).toBe(reactionRules.length)
    expect(new Set(knowledgeNodes.map((item) => item.id)).size).toBe(knowledgeNodes.length)
  })
})

describe('掌握度证据计算', () => {
  it('没有作答证据时不伪造掌握度', () => {
    localStorage.clear()
    expect(Object.values(masteryFromEvidence()).every((value) => value === null)).toBe(true)
  })

  it('条件正确占70分，完整解释补足30分，并保留同规则最佳记录', () => {
    localStorage.clear()
    recordEvidence({ ruleId: 'r2', topics: ['羟基', '氧化反应'], conditionCorrect: true, explanationComplete: false })
    expect(masteryFromEvidence().hydroxyl).toBe(70)
    recordEvidence({ ruleId: 'r2', topics: ['羟基', '氧化反应'], conditionCorrect: true, explanationComplete: true })
    expect(masteryFromEvidence().hydroxyl).toBe(100)
    recordEvidence({ ruleId: 'r2', topics: ['羟基', '氧化反应'], conditionCorrect: false, explanationComplete: false })
    expect(masteryFromEvidence().hydroxyl).toBe(100)
  })
})
