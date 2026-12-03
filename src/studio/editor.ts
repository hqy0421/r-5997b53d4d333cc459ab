import { newOutcome, newQuestion, question, routes, type Exercise, type NodeId, type Outcome, type Question } from '../graph/model.ts'
import { checkExercise } from '../graph/validate.ts'
import { prerequisiteGroupsOf } from '../graph/prerequisites.ts'
import { button, el, errorText, field, input, select, status } from '../ui.ts'
import { renderMap } from './map.ts'

interface StudioOptions {
  draft: Exercise
  selected: string
  pick: (id: string) => void
  refresh: () => void
  save: () => Promise<void>
  preview: () => void
}

export function renderStudio({ draft, selected, pick, refresh, save, preview }: StudioOptions) {
  const page = el('div', 'studio')
  const info = el('section', 'surface toolbar')
  const commands = el('div', 'actions')
  const message = status()
  const map = el('div')
  const redrawMap = () => map.replaceChildren(renderMap(draft, selected, pick))
  const check = () => {
    const issues = checkExercise(draft)
    message.textContent = issues.length ? issues.join(' ') : '结构有效，可以发布。'
  }
  const saveButton = button('保存草稿', () => {
    saveButton.disabled = true
    void save().then(() => {
      message.textContent = '草稿已保存。'
    }, (error) => {
      message.textContent = errorText(error)
    }).finally(() => {
      saveButton.disabled = false
    })
  }, 'primary')
  commands.append(saveButton, button('检查分支', check), button('试答草稿', preview), button('添加问题', () => {
    const node = newQuestion()
    draft.nodes.push(node)
    pick(node.id)
  }))
  info.append(field('练习名称', input(draft.title, (value) => { draft.title = value })), commands, message)
  page.append(info)
  const layout = el('div', 'studio-layout')
  redrawMap()
  layout.append(map, renderNode(draft, question(draft, selected), refresh, pick, redrawMap, message))
  page.append(layout)
  return page
}

function renderNode(
  draft: Exercise, node: Question, refresh: () => void, pick: (id: string) => void,
  redrawMap: () => void, message: HTMLElement,
) {
  const section = el('section', 'surface editor')
  section.append(el('h2', '', '问题编辑'))
  section.append(
    field('题名', input(node.title, (value) => { node.title = value; redrawMap() })),
    field('题干', input(node.prompt, (value) => { node.prompt = value }, true)),
  )
  const entry = button('设为起始题', () => { draft.entry = node.id; refresh() })
  entry.disabled = draft.entry === node.id
  const remove = button('删除问题', () => {
    const hasReferences = draft.nodes.some((other) => other.id !== node.id &&
      (other.prerequisites.includes(node.id)
        || prerequisiteGroupsOf(other).some((group) => group.includes(node.id))
        || routes(other).some((rule) => rule.next === node.id)))
    if (hasReferences) {
      message.textContent = '请先解除指向该题的分支及先修引用。'
      return
    }
    draft.nodes = draft.nodes.filter((other) => other.id !== node.id)
    pick(draft.entry)
  })
  remove.disabled = draft.entry === node.id
  const actions = el('div', 'actions')
  actions.append(entry, remove)
  section.append(actions)
  section.append(renderPrerequisiteGroups(draft, node, redrawMap, refresh))
  for (const rule of routes(node)) {
    section.append(renderOutcome(draft, node, rule, refresh, redrawMap))
  }
  section.append(button('添加答案类别', () => { node.outcomes.push(newOutcome()); refresh() }))
  return section
}

/**
 * 替代先修组编辑器：每个组是一组必须全部完成的先修题，
 * 配置多个组后，学习者完成任意一组即可进入本题（汇合题）。
 */
function renderPrerequisiteGroups(
  draft: Exercise, node: Question, redrawMap: () => void, refresh: () => void,
): HTMLElement {
  const fieldset = el('fieldset', 'prereq-editor')
  fieldset.append(el('legend', '', '替代先修（汇合路线）'))
  fieldset.append(el('p', 'secondary', '同一组内的先修题必须全部完成；配置多组时，完成任意一组即可进入本题。'))
  const groupsBox = el('div', 'prereq-groups')

  // 把当前生效的先修（可能来自旧版扁平 prerequisites）落为显式组结构。
  const materialize = (): NodeId[][] => {
    const groups = prerequisiteGroupsOf(node).map((group) => group.slice())
    node.prerequisiteGroups = groups
    node.prerequisites = []
    return groups
  }

  const renderGroup = (group: NodeId[], index: number) => {
    const groupBox = el('div', 'prereq-group')
    const head = el('div', 'prereq-group-head')
    head.append(el('strong', '', '第 ' + (index + 1) + ' 组 · 组内全部完成'))
    head.append(button('删除本组', () => {
      const groups = materialize()
      groups.splice(index, 1)
      if (groups.length > 0) node.prerequisiteGroups = groups
      else delete node.prerequisiteGroups
      refresh()
    }))
    groupBox.append(head)
    const checks = el('div', 'prereq-checks')
    for (const other of draft.nodes) {
      if (other.id === node.id) continue
      const check = el('input')
      check.type = 'checkbox'
      check.checked = group.includes(other.id)
      check.addEventListener('change', () => {
        const groups = materialize()
        while (groups.length <= index) groups.push([])
        const selected = new Set(groups[index])
        if (check.checked) selected.add(other.id)
        else selected.delete(other.id)
        // 按地图中的问题顺序排列，保证检查提示与消息稳定。
        groups[index] = draft.nodes.map((candidate) => candidate.id).filter((id) => selected.has(id))
        node.prerequisiteGroups = groups
        redrawMap()
      })
      const label = el('label', 'checkbox')
      label.append(check, document.createTextNode(other.title || '未命名问题'))
      checks.append(label)
    }
    groupBox.append(checks)
    groupsBox.append(groupBox)
  }

  const initialGroups = prerequisiteGroupsOf(node)
  if (initialGroups.length === 0) {
    groupsBox.append(el('p', 'secondary', '尚未配置先修组：所有到达本题的路线都可以直接进入。'))
  } else {
    initialGroups.forEach(renderGroup)
  }
  fieldset.append(groupsBox)
  fieldset.append(button('添加替代先修组', () => {
    const groups = materialize()
    groups.push([])
    node.prerequisiteGroups = groups
    refresh()
  }, 'prereq-add'))
  return fieldset
}

function renderOutcome(draft: Exercise, node: Question, rule: Outcome, refresh: () => void, redrawMap: () => void) {
  const group = el('fieldset', 'rule')
  const fallback = rule === node.fallback
  group.append(el('legend', '', fallback ? '兜底规则' : '答案类别'))
  group.append(field('类别名称', input(rule.label, (value) => { rule.label = value; redrawMap() })))
  if (!fallback) {
    group.append(field('等价答案（每行一个）', input(rule.aliases.join('\n'), (value) => {
      rule.aliases = value.split(/\r?\n/).map((alias) => alias.trim()).filter(Boolean)
    }, true)))
  }
  const score = input(String(rule.points), (value) => {
    rule.points = value === '' ? NaN : Number(value)
    redrawMap()
  })
  score.type = 'number'
  score.min = '0'
  score.max = '100'
  const next: [string, string][] = [['', '结束练习'], ...draft.nodes.map((other): [string, string] => [other.id, other.title])]
  group.append(
    field('分数', score),
    field('反馈', input(rule.feedback, (value) => { rule.feedback = value }, true)),
    field('下一题', select(rule.next ?? '', next, (value) => { rule.next = value || null; redrawMap() })),
  )
  if (!fallback) group.append(button('移除此类别', () => {
    node.outcomes = node.outcomes.filter((item) => item.id !== rule.id)
    refresh()
  }))
  return group
}
