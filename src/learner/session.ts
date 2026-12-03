import { answer, total, type Attempt, type Step } from '../attempts/run.ts'
import { question, type Exercise } from '../graph/model.ts'
import { button, el, errorText, field, status } from '../ui.ts'

export interface Session {
  exercise: Exercise
  attempt: Attempt
  label: string
  save: (previous: Attempt, next: Attempt) => Promise<void>
}

export function renderSession(session: Session, leave: () => void) {
  const page = el('section', 'surface session')
  const live = status('alert')
  const content = el('div')
  page.append(el('p', 'eyebrow', session.label), el('h2', '', session.exercise.title), content, live)
  page.append(button('退出答题', leave))
  function show(focus = false) {
    const attempt = session.attempt
    const last = attempt.steps.at(-1)
    content.replaceChildren()
    if (last) content.append(renderGrade(last))
    content.append(el('p', 'score', '累计 ' + total(attempt) + ' 分 · 已答 ' + attempt.steps.length + ' 题'))
    if (attempt.currentNodeId === null) {
      const done = el('h3', '', '练习完成')
      done.tabIndex = -1
      content.append(done)
      if (focus) done.focus()
      return
    }
    const node = question(session.exercise, attempt.currentNodeId)
    const heading = el('h3', '', node.title)
    heading.tabIndex = -1
    const form = el('form', 'answer-form')
    const response = el('input')
    response.name = 'answer'
    response.required = true
    response.autocomplete = 'off'
    const submit = el('button', 'primary', '提交答案')
    submit.type = 'submit'
    form.append(field('你的答案', response), submit)
    form.addEventListener('submit', async (event) => {
      event.preventDefault()
      if (submit.disabled) return
      live.textContent = ''
      submit.disabled = true
      try {
        const next = answer(attempt, session.exercise, response.value)
        await session.save(attempt, next)
        session.attempt = next
        show(true)
      } catch (error) {
        // 缺先修等校验错误不会提交新尝试：此前步骤与累计分数保留，
        // 当前题的表单仍在，聚焦输入框即可改选答案重新作答。
        live.textContent = errorText(error)
        submit.disabled = false
        response.focus()
      }
    })
    content.append(heading, el('p', 'prompt', node.prompt), form)
    if (focus) heading.focus()
  }
  show()
  return page
}

export function renderGrade(step: Step) {
  const feedback = el('div', 'feedback')
  feedback.append(el('strong', '', step.label + ' · ' + step.points + ' 分'))
  if (step.feedback) feedback.append(el('p', '', step.feedback))
  return feedback
}
