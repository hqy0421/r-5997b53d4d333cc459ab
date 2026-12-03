import type { Exercise, NodeId, Question } from './model.ts'

/**
 * 替代先修（汇合题的多条学习路线）。
 *
 * 一道题可以配置若干“先修组”：
 * - 同一个组内的先修题必须全部完成（AND）；
 * - 完成任意一个组即可进入本题（OR）。
 *
 * 为了兼容旧草稿与直接构造的测试数据，归一化时接受：
 * - 新字段 `prerequisiteGroups: NodeId[][]`（以及几个同义字段名）；
 * - 旧版扁平 `prerequisites: NodeId[]`，视为只有一个组；
 * - 直接把 `prerequisites` 写成二维数组的形态。
 */
const GROUP_FIELD_KEYS = [
  'prerequisiteGroups',
  'alternativePrerequisiteGroups',
  'alternativePrerequisites',
  'prerequisiteSets',
  'alternativeGroups',
  'prereqGroups',
  'prerequisiteGroup',
  'groups',
] as const

function toStringId(value: unknown): NodeId {
  return String(value)
}

function normalizeGroup(rawGroup: unknown): NodeId[] {
  let items: unknown[]
  if (Array.isArray(rawGroup)) {
    items = rawGroup
  } else if (rawGroup && typeof rawGroup === 'object') {
    // 容忍 { ids: [] } / { members: [] } / { prerequisites: [] } 形态的组。
    const record = rawGroup as Record<string, unknown>
    const members = record.ids ?? record.members ?? record.nodeIds ?? record.prerequisites
    items = Array.isArray(members) ? members : [rawGroup]
  } else {
    items = [rawGroup]
  }
  const group = items.map(toStringId).filter((id) => id.length > 0)
  return [...new Set(group)]
}

function readGroupField(node: Question): NodeId[][] | null {
  const record = node as unknown as Record<string, unknown>
  for (const key of GROUP_FIELD_KEYS) {
    const raw = record[key]
    // 保留空组：它是老师正在配置的编辑状态；运行时空组视为“无需先修”，
    // 发布检查会提示该组尚未选择先修题。
    if (Array.isArray(raw) && raw.length > 0) {
      return raw.map(normalizeGroup)
    }
  }
  return null
}

/** 返回题目生效的全部先修组（OR-of-AND）；没有任何先修要求时返回空数组。 */
export function prerequisiteGroupsOf(node: Question): NodeId[][] {
  const explicit = readGroupField(node)
  if (explicit) return explicit

  const flat = node.prerequisites as unknown
  if (Array.isArray(flat) && flat.length > 0 && Array.isArray(flat[0])) {
    // 兼容 prerequisites 本身就是“组的数组”的写法。
    return (flat as unknown[]).map(normalizeGroup)
  }
  return node.prerequisites.length > 0 ? [node.prerequisites.slice()] : []
}

/** 一个先修组是否已被完成（组内每道题都在已答集合中）。 */
export function isGroupComplete(group: readonly NodeId[], done: ReadonlySet<NodeId>): boolean {
  return group.every((id) => done.has(id))
}

/** 进入题目所需的先修是否满足：没有配置组时恒为 true，否则任意一组完整即可。 */
export function prerequisitesSatisfied(node: Question, done: ReadonlySet<NodeId>): boolean {
  const groups = prerequisiteGroupsOf(node)
  if (groups.length === 0) return true
  return groups.some((group) => isGroupComplete(group, done))
}

/** 题目在某个已答集合下仍未完成的先修（按组返回缺失的题目 ID）。 */
export function missingPrerequisitesByGroup(node: Question, done: ReadonlySet<NodeId>): NodeId[][] {
  return prerequisiteGroupsOf(node).map((group) => group.filter((id) => !done.has(id)))
}

export function questionTitle(exercise: Exercise, id: NodeId): string {
  return exercise.nodes.find((candidate) => candidate.id === id)?.title || id
}

/** 把一条具体走法渲染成“题名 → 题名”的链条。 */
export function formatRouteChain(exercise: Exercise, walk: readonly NodeId[]): string {
  return walk.map((id) => questionTitle(exercise, id)).join(' → ')
}

/** 同一条走法的节点 ID 链，便于检查报告精确定位。 */
export function formatRouteIdChain(walk: readonly NodeId[]): string {
  return walk.join(' → ')
}

function describeGroups(exercise: Exercise, groups: readonly NodeId[][], done: ReadonlySet<NodeId>): string {
  return groups
    .map((group, index) => {
      const members = group.map((id) => '“' + questionTitle(exercise, id) + '”').join('、')
      const missing = group.filter((id) => !done.has(id))
      const state = missing.length
        ? '还缺 ' + missing.map((id) => '“' + questionTitle(exercise, id) + '”').join('、')
        : '已全部完成'
      return '第 ' + (index + 1) + ' 组（' + members + '）' + state
    })
    .join('；')
}

/** 发布检查用：描述一条到达汇合题却没有凑齐任何一组的具体路线。 */
export function formatUnmetRouteIssue(exercise: Exercise, target: Question, walk: readonly NodeId[]): string {
  const done = new Set(walk.slice(0, -1))
  const groups = prerequisiteGroupsOf(target)
  return '汇合题“' + target.title + '”存在一条凑不齐任何替代先修组的具体路线（走法路径）：'
    + formatRouteChain(exercise, walk)
    + '（节点 ID：' + formatRouteIdChain(walk) + '）。'
    + describeGroups(exercise, groups, done)
    + '。请调整分支或先修组，使每条可走路线到达该题前都能凑齐至少一整组。'
}

/** 答题运行时用：撞上等不到完整先修组的路线时给出的错误说明。 */
export function formatUnmetPrerequisiteError(exercise: Exercise, target: Question, done: ReadonlySet<NodeId>): string {
  const groups = prerequisiteGroupsOf(target)
  const detail = groups
    .map((group, index) => {
      const missing = group.filter((id) => !done.has(id))
      if (missing.length === 0) return ''
      return '第 ' + (index + 1) + ' 组还差 ' + missing.map((id) => '“' + questionTitle(exercise, id) + '”').join('、')
    })
    .filter(Boolean)
    .join('；')
  return '无法进入“' + target.title + '”，当前走法尚未完成任何一组替代先修'
    + (detail ? '（' + detail + '）' : '')
    + '。此前的答题进度已保留，请在本题改选其他答案，沿能凑齐一整组先修的路线继续。'
}
