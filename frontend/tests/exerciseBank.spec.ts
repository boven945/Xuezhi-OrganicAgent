import { describe, expect, it } from 'vitest'
import { exerciseSources, exercises, isExerciseAnswerCorrect } from '../src/data/exerciseBank'

describe('原创题库完整性', () => {
  it('题量充足且同时覆盖选择题和填空题', () => {
    expect(exercises.length).toBeGreaterThanOrEqual(300)
    expect(exercises.some((item) => item.type === 'choice')).toBe(true)
    expect(exercises.some((item) => item.type === 'blank')).toBe(true)
  })

  it('主键、选项、答案和来源均可校验', () => {
    const sourceIds = new Set(exerciseSources.map((item) => item.id))
    expect(new Set(exercises.map((item) => item.id)).size).toBe(exercises.length)
    expect(new Set(exercises.map((item) => item.prompt)).size).toBe(exercises.length)
    for (const item of exercises) {
      expect(item.prompt.length).toBeGreaterThan(5)
      expect(item.explanation.length).toBeGreaterThan(5)
      expect(sourceIds.has(item.sourceId)).toBe(true)
      expect(isExerciseAnswerCorrect(item, item.answer)).toBe(true)
      if (item.type === 'choice') {
        expect(item.options).toHaveLength(4)
        expect(new Set(item.options).size, item.id).toBe(4)
        expect(item.options).toContain(item.answer)
      }
    }
  })

  it('填空答案兼容普通数字和下标数字', () => {
    const ethanol = exercises.find((item) => item.id === 'compound-blank-2')!
    expect(isExerciseAnswerCorrect(ethanol, 'C2H6O')).toBe(true)
    expect(isExerciseAnswerCorrect(ethanol, ' C₂H₆O ')).toBe(true)
  })
})
