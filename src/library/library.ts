import { replay, total, type Attempt } from '../attempts/run.ts'
import type { Release } from '../graph/model.ts'
import { renderGrade } from '../learner/session.ts'
import { button, el, errorText, formatTime, status } from '../ui.ts'

interface LibraryOptions {
  releases: Release[]
  attempts: Attempt[]
  publish: () => Promise<void>
  start: (release: Release) => Promise<void>
  resume: (attempt: Attempt, release: Release) => void
}

export function renderLibrary({ releases, attempts, publish, start, resume }: LibraryOptions) {
  const page = el('div', 'library')
  const editions = el('section', 'surface')
  const error = status('alert')
  const action = (wording: string, fn: () => Promise<void>, css = '') => {
    const control = button(wording, () => {
      for (const other of pendingControls) other.disabled = true
      error.textContent = ''
      void fn().catch((issue) => { error.textContent = errorText(issue) }).finally(() => {
        for (const other of pendingControls) other.disabled = false
      })
    }, css)
    pendingControls.push(control)
    return control
  }
  const pendingControls: HTMLButtonElement[] = []
  editions.append(el('h2', '', '发布版本'), action('发布当前草稿', publish, 'primary'), error)
  if (!releases.length) editions.append(el('p', 'secondary', '发布草稿后即可开始正式练习。'))
  const list = el('ul', 'records')
  for (const [index, release] of releases.entries()) {
    const item = el('li', 'record')
    const details = el('div')
    details.append(el('strong', '', release.exercise.title + ' · 第 ' + release.number + ' 版'),
      el('p', 'secondary', formatTime(release.publishedAt)))
    item.append(details, action(index === 0 ? '从最新版开练' : '使用第 ' + release.number + ' 版开练', () => start(release)))
    list.append(item)
  }
  editions.append(list)
  page.append(editions)
  const history = el('section', 'surface')
  history.append(el('h2', '', '历史尝试'))
  if (!attempts.length) history.append(el('p', 'secondary', '开始正式答题后，可在这里续答或回放。'))
  const records = el('ul', 'records')
  const detail = el('div')
  const byId = new Map(releases.map((release) => [release.id, release]))
  for (const attempt of attempts) {
    const release = byId.get(attempt.releaseId ?? '')
    const row = el('li', 'record')
    const info = el('div')
    const edition = release ? '第 ' + release.number + ' 版' : '发布版缺失'
    info.append(el('strong', '', edition + ' · ' + (attempt.finishedAt ? '已完成' : '答题中')),
      el('p', 'secondary', formatTime(attempt.startedAt) + ' · 已答 ' + attempt.steps.length + ' 题 · ' + total(attempt) + ' 分'))
    row.append(info)
    if (release) {
      const commands = el('div', 'actions')
      if (!attempt.finishedAt) commands.append(button('继续答题', () => resume(attempt, release)))
      commands.append(button('回放', () => {
        detail.replaceChildren(renderReplay(attempt, release))
        detail.querySelector('h3')?.focus()
      }))
      row.append(commands)
    }
    records.append(row)
  }
  history.append(records, detail)
  page.append(history)
  return page
}

function renderReplay(attempt: Attempt, release: Release) {
  const panel = el('section', 'replay')
  const heading = el('h3', '', '尝试回放 · 第 ' + release.number + ' 版')
  heading.tabIndex = -1
  panel.append(heading, el('p', 'secondary', release.exercise.title))
  const steps = replay(attempt, release)
  if (!steps.length) panel.append(el('p', '', '这次尝试还没有提交答案。'))
  const timeline = el('ol', 'timeline')
  for (const step of steps) {
    const row = el('li')
    row.append(el('h4', '', step.question.title), el('p', 'prompt', step.question.prompt),
      el('p', '', '作答 · ' + step.answer), renderGrade(step),
      el('p', 'secondary', '答题时间 · ' + formatTime(step.answeredAt)),
      el('p', 'secondary', step.destination ? '进入 · ' + step.destination : '结束练习'))
    timeline.append(row)
  }
  panel.append(timeline, el('p', 'score', '累计 ' + total(attempt) + ' 分'))
  return panel
}
