import { normalizeAnswer } from '../grading/grade.ts'
import { routes, type Exercise, type NodeId, type Question } from './model.ts'

export function checkExercise(exercise: Exercise): string[] {
  const issues = new Set<string>()
  const nodes = new Map(exercise.nodes.map((node) => [node.id, node]))
  if (!exercise.title.trim()) issues.add('请输入练习名称。')
  if (nodes.size !== exercise.nodes.length) issues.add('问题 ID 重复。')
  if (!nodes.has(exercise.entry)) issues.add('请选择有效的起始题。')

  for (const node of exercise.nodes) {
    const name = node.title || node.id
    if (!node.title.trim() || !node.prompt.trim()) issues.add(name + '需要题名和题干。')
    const prerequisiteIds = new Set(node.prerequisites)
    if (prerequisiteIds.size !== node.prerequisites.length) issues.add(name + '有重复先修。')
    for (const id of prerequisiteIds) {
      if (id === node.id || !nodes.has(id)) issues.add(name + '有无效先修。')
    }
    const aliases = new Map<string, string>()
    const outcomeIds = new Set<string>()
    for (const rule of routes(node)) {
      if (outcomeIds.has(rule.id)) issues.add(name + '有重复的答案类别 ID。')
      outcomeIds.add(rule.id)
      if (!rule.label.trim()) issues.add(name + '有未命名的答案类别。')
      if (!Number.isInteger(rule.points) || rule.points < 0 || rule.points > 100) {
        issues.add(name + '的分数须为 0 至 100 的整数。')
      }
      if (rule.next !== null && !nodes.has(rule.next)) issues.add(name + '的分支目标不存在。')
      if (rule !== node.fallback && !rule.aliases.length) issues.add(name + '的答案类别需要至少一个等价答案。')
      for (const alias of rule.aliases.map(normalizeAnswer)) {
        if (!alias) issues.add(name + '有空的等价答案。')
        if (aliases.has(alias) && aliases.get(alias) !== rule.id) issues.add(name + '的答案“' + alias + '”命中多个类别。')
        aliases.set(alias, rule.id)
      }
    }
  }

  const visited = new Set<NodeId>()
  const active = new Set<NodeId>()
  const order: Question[] = []
  let cyclic = false
  function visit(id: NodeId) {
    const node = nodes.get(id)
    if (!node) return
    if (active.has(id)) {
      cyclic = true
      return
    }
    if (visited.has(id)) return
    visited.add(id)
    active.add(id)
    for (const rule of routes(node)) {
      if (rule.next !== null) visit(rule.next)
    }
    active.delete(id)
    order.push(node)
  }

  visit(exercise.entry)
  for (const node of exercise.nodes) {
    if (!visited.has(node.id)) issues.add('从起始题无法到达“' + node.title + '”。')
  }
  if (cyclic) issues.add('分支存在循环。')

  if (!cyclic) {
    // A prerequisite is guaranteed only when it is in every predecessor's history.
    const guaranteedBefore = new Map<NodeId, Set<NodeId>>([[exercise.entry, new Set()]])
    for (const node of order.reverse()) {
      const seen = guaranteedBefore.get(node.id)!
      for (const id of node.prerequisites) {
        if (!seen.has(id) && nodes.has(id)) {
          issues.add('到达“' + node.title + '”的路径并非都完成先修“' + nodes.get(id)!.title + '”。')
        }
      }
      const after = new Set([...seen, node.id])
      for (const rule of routes(node)) {
        if (rule.next === null || !nodes.has(rule.next)) continue
        const previous = guaranteedBefore.get(rule.next)
        guaranteedBefore.set(rule.next, previous
          ? new Set([...previous].filter((id) => after.has(id))) : new Set(after))
      }
    }
  }
  return [...issues]
}
