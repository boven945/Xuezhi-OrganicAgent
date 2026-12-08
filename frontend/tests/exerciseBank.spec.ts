import { describe, expect, it } from 'vitest'
import { exerciseSources, exercises, isExerciseAnswerCorrect } from '../src/data/exerciseBank'

describe('自建练习题库完整性（含模板扩写，待教师审核）', () => {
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

  it('全部题目如实标注待教师审核，不得冒充已审核', () => {
    // 教育部《中小学生生成式 AI 使用指南（2025）》要求教学内容经教师把关；
    // 题库虽经机器校验，但未经教师逐题审核，状态必须诚实标注。
    expect(exercises.every((item) => item.reviewStatus === 'pending_teacher_review')).toBe(true)
  })

  it('题库含手写题与模板扩写两类，不虚报为全原创', () => {
    const drill = exercises.filter((item) =>
      /^(专项辨析|快速回忆|知识核验|迁移巩固)/.test(item.prompt),
    )
    // 实测：304 题 = 80 手写 + 224 模板扩写（56 事实 × 4 问法）
    expect(drill.length).toBeGreaterThan(0)
    expect(drill.length).toBeLessThan(exercises.length)
  })
})
