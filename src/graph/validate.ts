import { normalizeAnswer } from '../grading/grade.ts'
import { formatUnmetRouteIssue, prerequisiteGroupsOf } from './prerequisites.ts'
import { routes, type Exercise, type NodeId, type Question } from './model.ts'

const MAX_BAD_ROUTES_PER_QUESTION = 5
const MAX_WALKS_PER_TARGET = 2000
const MAX_WALK_VISITS = 20000

export function checkExercise(exercise: Exercise): string[] {
  const issues = new Set<string>()
  const nodes = new Map(exercise.nodes.map((node) => [node.id, node]))
  if (!exercise.title.trim()) issues.add('请输入练习名称。')
  if (nodes.size !== exercise.nodes.length) issues.add('问题 ID 重复。')
  if (!nodes.has(exercise.entry)) issues.add('请选择有效的起始题。')

  for (const node of exercise.nodes) {
    const name = node.title || node.id
    if (!node.title.trim() || !node.prompt.trim()) issues.add(name + '需要题名和题干。')
    validatePrerequisiteGroups(node, nodes, issues)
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
    // 旧版扁平先修：一条先修只有在所有前驱历史中都出现时才算被保证，
    // 保留原有提示文案，兼容既有检查。
    const guaranteedBefore = new Map<NodeId, Set<NodeId>>([[exercise.entry, new Set()]])
    for (const node of order.reverse()) {
      const seen = guaranteedBefore.get(node.id)!
      for (const id of node.prerequisites) {
        if (typeof id !== 'string') continue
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

    // 替代先修组（OR-of-AND）：逐条枚举可走路线，指出到达汇合题时
    // 一整组都没凑齐的那条具体走法。
    for (const target of exercise.nodes) {
      const groups = prerequisiteGroupsOf(target)
      if (groups.length === 0) continue
      const badWalks = findUnmetGroupWalks(exercise, target)
      for (const walk of badWalks.slice(0, MAX_BAD_ROUTES_PER_QUESTION)) {
        issues.add(formatUnmetRouteIssue(exercise, target, walk))
      }
      if (badWalks.length > MAX_BAD_ROUTES_PER_QUESTION) {
        issues.add('“' + target.title + '”还有 ' + (badWalks.length - MAX_BAD_ROUTES_PER_QUESTION)
          + ' 条未完成任何先修组的路线未逐一列出，请检查分支地图。')
      }
    }
  }
  return [...issues]
}

function validatePrerequisiteGroups(node: Question, nodes: Map<NodeId, Question>, issues: Set<string>) {
  const name = node.title || node.id
  const groups = prerequisiteGroupsOf(node)
  const multipleGroups = groups.length > 1
  groups.forEach((group, groupIndex) => {
    const prefix = multipleGroups ? name + '的第 ' + (groupIndex + 1) + ' 组' : name
    if (group.length === 0) {
      issues.add(prefix + '没有选择先修题；空组意味着任意路线都能进入本题。')
      return
    }
    const seen = new Set<NodeId>()
    for (const id of group) {
      if (seen.has(id)) issues.add(prefix + '有重复先修。')
      seen.add(id)
      if (id === node.id || !nodes.has(id)) issues.add(prefix + '有无效先修。')
    }
  })
}

/** 枚举从起始题到目标题的全部简单路线，返回其中没有凑齐任何先修组的路线。 */
export function findUnmetGroupWalks(exercise: Exercise, target: Question): NodeId[][] {
  const groups = prerequisiteGroupsOf(target)
  if (groups.length === 0 || !exercise.nodes.some((node) => node.id === exercise.entry)) return []
  const nodes = new Map(exercise.nodes.map((node) => [node.id, node]))
  const walks = enumerateWalks(exercise, target.id, nodes)
  const bad: NodeId[][] = []
  const seenKeys = new Set<string>()
  for (const walk of walks) {
    const done = new Set(walk.slice(0, -1))
    // 同一节点序列即使由不同答案类别触发，也是同一条“走法”，按序列去重。
    if (groups.some((group) => group.every((id) => done.has(id)))) continue
    const key = walk.join('→')
    if (seenKeys.has(key)) continue
    seenKeys.add(key)
    bad.push(walk)
  }
  return bad
}

function enumerateWalks(exercise: Exercise, targetId: NodeId, nodes: Map<NodeId, Question>): NodeId[][] {
  const walks: NodeId[][] = []
  const path: NodeId[] = [exercise.entry]
  let visits = 0
  let budgetExhausted = false

  const dfs = (id: NodeId) => {
    if (budgetExhausted) return
    visits += 1
    if (visits > MAX_WALK_VISITS || walks.length >= MAX_WALKS_PER_TARGET) {
      budgetExhausted = true
      return
    }
    if (id === targetId) {
      walks.push(path.slice())
      return
    }
    const node = nodes.get(id)
    if (!node) return
    for (const rule of routes(node)) {
      const next = rule.next
      if (next === null || !nodes.has(next) || path.includes(next)) continue
      path.push(next)
      dfs(next)
      path.pop()
      if (budgetExhausted) return
    }
  }

  dfs(exercise.entry)
  return walks
}
