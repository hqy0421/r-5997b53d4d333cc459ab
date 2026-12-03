import type { Outcome, Question } from '../graph/model.ts'

export interface Grade {
  outcomeId: string
  label: string
  points: number
  feedback: string
  next: string | null
}

export function normalizeAnswer(value: string): string {
  return value.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase()
}

export function selectOutcome(node: Question, answer: string): Outcome {
  const normalized = normalizeAnswer(answer)
  return node.outcomes.find((rule) =>
    rule.aliases.some((alias) => normalizeAnswer(alias) === normalized),
  ) ?? node.fallback
}

export function gradeAnswer(node: Question, answer: string): Grade {
  const match = selectOutcome(node, answer)
  return { outcomeId: match.id, label: match.label, points: match.points, feedback: match.feedback, next: match.next }
}
