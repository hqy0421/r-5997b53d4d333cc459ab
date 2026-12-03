export type NodeId = string
export type Destination = NodeId | null

export interface Outcome {
  id: string
  label: string
  aliases: string[]
  points: number
  feedback: string
  next: Destination
}

export interface Question {
  id: NodeId
  title: string
  prompt: string
  prerequisites: NodeId[]
  outcomes: Outcome[]
  fallback: Outcome
}

export interface Exercise {
  title: string
  entry: NodeId
  nodes: Question[]
}

export interface Release {
  id: string
  number: number
  publishedAt: string
  exercise: Exercise
}

export function question(exercise: Exercise, id: NodeId): Question {
  const node = exercise.nodes.find((candidate) => candidate.id === id)
  if (!node) throw new Error('找不到问题 ' + id)
  return node
}

export function routes(node: Question): Outcome[] {
  return [...node.outcomes, node.fallback]
}

export function newOutcome(): Outcome {
  return { id: crypto.randomUUID(), label: '新答案类别', aliases: [], points: 0, feedback: '', next: null }
}

export function newQuestion(): Question {
  return {
    id: crypto.randomUUID(), title: '新问题', prompt: '', prerequisites: [],
    outcomes: [newOutcome()],
    fallback: { id: 'fallback', label: '其他答案', aliases: [], points: 0, feedback: '请检查思路。', next: null },
  }
}
