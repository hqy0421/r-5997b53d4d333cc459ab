import { question, type Exercise, type Release } from '../graph/model.ts'
import { gradeAnswer, type Grade } from '../grading/grade.ts'

export interface Step extends Grade {
  nodeId: string
  answer: string
  answeredAt: string
}

export interface Attempt {
  id: string
  releaseId: string | null
  startedAt: string
  finishedAt: string | null
  currentNodeId: string | null
  steps: Step[]
}

export function begin(exercise: Exercise, releaseId: string | null, now = new Date().toISOString(), id: string = crypto.randomUUID()): Attempt {
  const entry = question(exercise, exercise.entry)
  if (entry.prerequisites.length) throw new Error('起始题不能有未完成的先修。')
  return { id, releaseId, startedAt: now, finishedAt: null, currentNodeId: entry.id, steps: [] }
}

export function answer(attempt: Attempt, exercise: Exercise, value: string, now = new Date().toISOString()): Attempt {
  if (attempt.finishedAt !== null || attempt.currentNodeId === null) throw new Error('练习已完成。')
  if (!value.trim()) throw new Error('请输入答案。')
  const current = question(exercise, attempt.currentNodeId)
  const step = { ...gradeAnswer(current, value), nodeId: current.id, answer: value, answeredAt: now }
  const steps = [...attempt.steps, step]
  if (step.next !== null) {
    const next = question(exercise, step.next)
    const done = new Set(steps.map((entry) => entry.nodeId))
    if (done.has(next.id)) throw new Error('分支回到了已完成的题目。')
    const missing = next.prerequisites.filter((id) => !done.has(id))
    if (missing.length) {
      throw new Error('无法进入“' + next.title + '”，尚未完成' + missing.map((id) => '“' + question(exercise, id).title + '”').join('、') + '。')
    }
  }
  return { ...attempt, steps, currentNodeId: step.next, finishedAt: step.next === null ? now : null }
}

export function total(attempt: Attempt): number {
  return attempt.steps.reduce((sum, step) => sum + step.points, 0)
}

export function replay(attempt: Attempt, release: Release) {
  if (attempt.releaseId !== release.id) throw new Error('无法用其他版本回放这次尝试。')
  return attempt.steps.map((step) => ({
    ...step,
    question: question(release.exercise, step.nodeId),
    destination: step.next === null ? null : question(release.exercise, step.next).title,
  }))
}
