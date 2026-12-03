import 'fake-indexeddb/auto'
import { deepEqual, equal, match, ok, rejects, throws } from 'node:assert/strict'
import { test } from 'node:test'
import { answer, begin, total } from '../src/attempts/run.ts'
import { checkExercise, findUnmetGroupWalks } from '../src/graph/validate.ts'
import { prerequisiteGroupsOf } from '../src/graph/prerequisites.ts'
import { openWorkspace } from '../src/storage/workspace.ts'

function outcome(id, label, aliases, points, next) {
  return { id, label, aliases, points, feedback: '反馈' + label, next }
}
function fallback(next) {
  return { id: 'fallback', label: '其他答案', aliases: [], points: 0, feedback: '请换一条路线。', next }
}

/** 两条干净的先修组路线在汇合题汇合：每条走法都恰好凑齐一组。 */
function safeGroupGraph() {
  return {
    title: '安全的双路线汇合',
    entry: 'start',
    nodes: [
      { id: 'start', title: '起点题', prompt: '从哪里开始？', prerequisites: [],
        outcomes: [outcome('to-g1', '走甲组', ['甲'], 0, 'g1a'), outcome('to-g2', '走乙组', ['乙'], 0, 'g2a')],
        fallback: fallback('g1a') },
      { id: 'g1a', title: '甲路线第一题', prompt: '甲一', prerequisites: [],
        outcomes: [outcome('g1a-ok', '甲一答对', ['1'], 1, 'g1b')], fallback: fallback('g1b') },
      { id: 'g1b', title: '甲路线第二题', prompt: '甲二', prerequisites: [],
        outcomes: [outcome('g1b-ok', '甲二答对', ['2'], 2, 'merge')], fallback: fallback('merge') },
      { id: 'g2a', title: '乙路线第一题', prompt: '乙一', prerequisites: [],
        outcomes: [outcome('g2a-ok', '乙一答对', ['3'], 1, 'g2b')], fallback: fallback('g2b') },
      { id: 'g2b', title: '乙路线第二题', prompt: '乙二', prerequisites: [],
        outcomes: [outcome('g2b-ok', '乙二答对', ['4'], 2, 'merge')], fallback: fallback('merge') },
      { id: 'merge', title: '汇合题', prompt: '两条路线的终点题', prerequisites: [],
        prerequisiteGroups: [['g1a', 'g1b'], ['g2a', 'g2b']],
        outcomes: [outcome('merge-done', '汇合完成', ['end'], 5, null)], fallback: fallback(null) },
    ],
  }
}

/**
 * 关键场景：到达同一汇合题的两条等长走法（都答了 3 题），
 * 一条凑齐第 1 组（start→甲先修→甲组第二题→汇合题），
 * 另一条跨组各取一题（start→乙先修→甲先修→汇合题），任何一组都不完整。
 * 图中还包含一条更短的坏走法 start→甲先修→汇合题。
 */
function mixedGroupGraph() {
  return {
    title: '等长路线只有一条凑齐先修组',
    entry: 'start',
    nodes: [
      { id: 'start', title: '起点题', prompt: '起点', prerequisites: [],
        outcomes: [outcome('to-a', '走甲线', ['甲'], 0, 'a'), outcome('to-b', '走乙线', ['乙'], 0, 'b')],
        fallback: fallback('a') },
      { id: 'a', title: '甲先修', prompt: '甲', prerequisites: [],
        outcomes: [outcome('a-to-c', '继续甲组', ['c'], 1, 'c'), outcome('a-to-m', '直入汇合', ['m'], 1, 'merge')],
        fallback: fallback('c') },
      { id: 'c', title: '甲组第二题', prompt: '甲二', prerequisites: [],
        outcomes: [outcome('c-to-m', '到汇合', ['x'], 2, 'merge')], fallback: fallback('merge') },
      { id: 'b', title: '乙先修', prompt: '乙', prerequisites: [],
        outcomes: [outcome('b-to-d', '继续乙组', ['d'], 1, 'd'), outcome('b-to-a', '串到甲题', ['a'], 1, 'a')],
        fallback: fallback('d') },
      { id: 'd', title: '乙组第二题', prompt: '乙二', prerequisites: [],
        outcomes: [outcome('d-to-m', '到汇合', ['y'], 2, 'merge')], fallback: fallback('merge') },
      { id: 'merge', title: '汇合题', prompt: '汇合', prerequisites: [],
        prerequisiteGroups: [['a', 'c'], ['b', 'd']],
        outcomes: [outcome('done', '完成汇合', ['ok'], 10, null)], fallback: fallback(null) },
    ],
  }
}

test('prerequisiteGroupsOf understands groups, legacy flat prerequisites and alias field names', () => {
  deepEqual(prerequisiteGroupsOf({ prerequisites: ['tank', 'portion'] }), [['tank', 'portion']])
  deepEqual(prerequisiteGroupsOf({ prerequisites: [], prerequisiteGroups: [['a', 'b'], ['c']] }), [['a', 'b'], ['c']])
  deepEqual(prerequisiteGroupsOf({ prerequisites: [], alternativePrerequisites: [['a'], ['b', 'c']] }), [['a'], ['b', 'c']])
  deepEqual(prerequisiteGroupsOf({ prerequisites: [['a', 'b'], ['c', 'd']] }), [['a', 'b'], ['c', 'd']])
  deepEqual(prerequisiteGroupsOf({ prerequisites: [], prerequisiteGroups: [] }), [])
  // 编辑中的空组必须保留，否则“添加替代先修组”后界面无法渲染该组的勾选框。
  deepEqual(prerequisiteGroupsOf({ prerequisites: [], prerequisiteGroups: [['a'], []] }), [['a'], []])
})

test('an empty configured group is reported by the publish check', () => {
  const graph = safeGroupGraph()
  graph.nodes.find((node) => node.id === 'merge').prerequisiteGroups = [['g1a', 'g1b'], []]
  match(checkExercise(graph).join(' '), /汇合题的第 2 组没有选择先修题/)
})

test('a graph where every walk completes one group passes the publish check and both routes play', () => {
  const graph = safeGroupGraph()
  deepEqual(checkExercise(graph), [])

  const routeOne = begin(graph, 'release-safe')
  let attempt = answer(routeOne, graph, '甲')
  equal(attempt.currentNodeId, 'g1a')
  attempt = answer(attempt, graph, '1')
  equal(attempt.currentNodeId, 'g1b')
  attempt = answer(attempt, graph, '2')
  equal(attempt.currentNodeId, 'merge')
  equal(total(attempt), 3)
  attempt = answer(attempt, graph, 'end')
  equal(attempt.currentNodeId, null)
  equal(attempt.finishedAt !== null, true)
  equal(total(attempt), 8)

  let other = begin(graph, 'release-safe')
  for (const value of ['乙', '3', '4', 'end']) other = answer(other, graph, value)
  equal(other.currentNodeId, null)
  equal(total(other), 8)
})

test('publish check points at the concrete equal-length walk that completes no group', () => {
  const graph = mixedGroupGraph()
  const issues = checkExercise(graph)
  const joined = issues.join(' ')

  match(joined, /替代先修/)
  // 关键：另一条“同样答了三题”的具体走法必须被点名（题名链与节点 ID 链都给出）。
  match(joined, /起点题 → 乙先修 → 甲先修 → 汇合题/)
  match(joined, /节点 ID：start → b → a → merge/)
  // 消息要说明每组缺哪道题，而不是只给笼统结论。
  match(joined, /第 1 组（“甲先修”、“甲组第二题”）还缺 “甲组第二题”/)
  match(joined, /第 2 组（“乙先修”、“乙组第二题”）还缺 “乙组第二题”/)
  // 凑齐整组的好走法不应作为坏路线被列出。
  equal(joined.includes('起点题 → 甲先修 → 甲组第二题 → 汇合题'), false)
  // 两条不同的坏走法各产生一条路线问题（重复边由 Set 去重）。
  equal(issues.filter((issue) => issue.includes('凑不齐任何替代先修组')).length, 2)

  const merge = graph.nodes.find((node) => node.id === 'merge')
  const badWalks = findUnmetGroupWalks(graph, merge)
  ok(badWalks.some((walk) => walk.join('→') === 'start→b→a→merge'))
  ok(badWalks.some((walk) => walk.join('→') === 'start→a→merge'))
  // 凑齐第 1 组的走法不在坏路线集合中。
  equal(badWalks.some((walk) => walk.join('→') === 'start→a→c→merge'), false)
})

test('draft preview hitting an unmet-group route keeps prior progress and lets the same question be re-answered', () => {
  const graph = mixedGroupGraph()

  // 先沿乙线答两题，再在“甲先修”题上选了直达汇合的缺先修路线。
  let attempt = begin(graph, null)
  attempt = answer(attempt, graph, '乙')
  attempt = answer(attempt, graph, 'a')
  equal(attempt.currentNodeId, 'a')
  equal(attempt.steps.length, 2)
  equal(total(attempt), 1)

  throws(() => answer(attempt, graph, 'm'), /尚未完成任何一组替代先修/)
  // 失败的提交不落步骤：此前进度、分数、当前题全部保留。
  equal(attempt.steps.length, 2)
  equal(total(attempt), 1)
  equal(attempt.currentNodeId, 'a')

  // 在本题改选“继续甲组”的答案，凑齐第 1 组后进入并完成汇合题。
  attempt = answer(attempt, graph, 'c')
  equal(attempt.currentNodeId, 'c')
  attempt = answer(attempt, graph, 'x')
  equal(attempt.currentNodeId, 'merge')
  attempt = answer(attempt, graph, 'ok')
  equal(attempt.currentNodeId, null)
  equal(attempt.steps.length, 5)
  equal(total(attempt), 14)
  deepEqual(attempt.steps.map((step) => [step.nodeId, step.points]), [
    ['start', 0], ['b', 1], ['a', 1], ['c', 2], ['merge', 10],
  ])

  // 从甲线直入汇合的短坏路线同样被拦，且第一次提交失败后可以立即换答。
  let direct = begin(graph, null)
  direct = answer(direct, graph, '甲')
  throws(() => answer(direct, graph, 'm'), /尚未完成任何一组替代先修/)
  equal(direct.steps.length, 1)
  direct = answer(direct, graph, 'c')
  direct = answer(direct, graph, 'x')
  equal(direct.currentNodeId, 'merge')
  direct = answer(direct, graph, 'ok')
  equal(total(direct), 13)
})

test('formal practice enforces the same group rules and failed publication names the bad route', async (t) => {
  const name = crypto.randomUUID()
  const workspace = await openWorkspace(name)
  t.after(() => workspace.close())

  await rejects(
    workspace.publish(mixedGroupGraph(), '2026-12-01T00:00:00Z', 'bad-edition'),
    /起点题 → 乙先修 → 甲先修 → 汇合题/,
  )
  equal((await workspace.listReleases()).length, 0)

  const release = await workspace.publish(safeGroupGraph(), '2026-12-01T01:00:00Z', 'safe-edition')
  equal(release.number, 1)
  equal((await workspace.listReleases()).length, 1)

  const attempt = begin(release.exercise, release.id, '2026-12-01T02:00:00Z', 'formal-group-attempt')
  await workspace.createAttempt(attempt)
  let current = attempt
  for (const value of ['甲', '1', '2']) {
    const next = answer(current, release.exercise, value, '2026-12-01T02:0' + (current.steps.length + 1) + ':00Z')
    await workspace.saveAnswer(current, next)
    current = next
  }
  equal(current.currentNodeId, 'merge')
  equal(total(current), 3)
  const saved = (await workspace.listAttempts())[0]
  equal(saved.currentNodeId, 'merge')
  equal(saved.steps.length, 3)
})

test('an entry question carrying prerequisite groups cannot start', () => {
  const graph = safeGroupGraph()
  graph.entry = 'merge'
  throws(() => begin(graph, null), /起始题不能有未完成的先修/)
})
