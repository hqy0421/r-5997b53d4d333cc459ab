import { deepEqual, equal, match, throws } from 'node:assert/strict'
import { test } from 'node:test'
import { answer, begin, replay, total } from '../src/attempts/run.ts'
import { sample } from '../src/graph/sample.ts'
import { checkExercise } from '../src/graph/validate.ts'

test('the synthetic exercise has a reachable, valid branching graph', () => {
  deepEqual(checkExercise(sample), [])
})

test('normalized aliases and remediation use their own path and score', () => {
  const direct = answer(begin(sample, 'release-a'), sample, ' ２４　升 ')
  equal(direct.currentNodeId, 'schedule')
  equal(total(direct), 4)
  let remedial = answer(begin(sample, 'release-a'), sample, '18')
  equal(remedial.currentNodeId, 'portion')
  remedial = answer(remedial, sample, '6 升')
  remedial = answer(remedial, sample, '6 轮')
  deepEqual(remedial.steps.map(({ nodeId, points }) => [nodeId, points]), [
    ['tank', 1], ['portion', 2], ['schedule', 4],
  ])
  equal(total(remedial), 7)
  equal(remedial.currentNodeId, null)
  throws(() => answer(remedial, sample, '6 轮'), /已完成/)
})

test('a draft with a bypassed prerequisite is rejected and preview will block the bypass', () => {
  const draft = structuredClone(sample)
  draft.nodes[2].prerequisites.push('portion')
  match(checkExercise(draft).join(' '), /路径并非都完成先修/)
  const attempt = begin(draft, null)
  throws(() => answer(attempt, draft, '24'), /尚未完成/)
  deepEqual(attempt.steps, [])
  equal(answer(attempt, draft, '18').currentNodeId, 'portion')
})

test('a cross-category alias collision and an actual cycle each prevent publication', () => {
  const draft = structuredClone(sample)
  draft.nodes[0].outcomes[1].aliases.push('２４　升')
  draft.nodes[1].fallback.next = 'tank'
  const issues = checkExercise(draft).join(' ')
  match(issues, /命中多个类别/)
  match(issues, /分支存在循环/)
})

test('historical replay rejects a foreign release before using its metadata', () => {
  const attempt = answer(begin(sample, 'old'), sample, '18')
  deepEqual(replay(attempt, { id: 'old', number: 1, exercise: sample })[0].destination, '一份水量')
  throws(() => replay(attempt, { id: 'new', number: 2, exercise: sample }), /其他版本/)
})
