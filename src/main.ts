import { begin, type Attempt } from './attempts/run.ts'
import type { Release } from './graph/model.ts'
import { sample } from './graph/sample.ts'
import { renderSession, type Session } from './learner/session.ts'
import { renderLibrary } from './library/library.ts'
import { openWorkspace } from './storage/workspace.ts'
import { renderStudio } from './studio/editor.ts'
import { button, el, errorText, status } from './ui.ts'
import './style.css'

const root = document.querySelector<HTMLDivElement>('#app')!

async function main() {
  const workspace = await openWorkspace()
  const draft = await workspace.loadDraft(sample)
  let selected = draft.entry
  let viewRevision = 0

  const header = el('header', 'masthead')
  const brand = el('div', 'brand')
  brand.append(el('p', 'eyebrow', 'LessonLattice'), el('h1', '', '交互练习工坊'))
  const navigation = el('nav')
  navigation.setAttribute('aria-label', '工作区')
  const studioTab = button('编排', () => showStudio())
  const libraryTab = button('发布与回放', () => { void showLibrary() })
  navigation.append(studioTab, libraryTab)
  header.append(brand, navigation)
  const body = el('main')
  root.append(header, body)

  function setView(view: 'studio' | 'library' | 'session') {
    if (view === 'studio') studioTab.setAttribute('aria-current', 'page')
    else studioTab.removeAttribute('aria-current')
    if (view === 'library') libraryTab.setAttribute('aria-current', 'page')
    else libraryTab.removeAttribute('aria-current')
    return ++viewRevision
  }

  function showStudio() {
    setView('studio')
    body.replaceChildren(renderStudio({
      draft, selected,
      pick: (id) => {
        selected = id
        showStudio()
        const newControl = [...body.querySelectorAll<HTMLButtonElement>('[data-map-node]')]
          .find((control) => control.dataset.mapNode === id)
        newControl?.focus()
      },
      refresh: showStudio,
      save: () => workspace.saveDraft(draft),
      preview: () => {
        const exercise = structuredClone(draft)
        try {
          openSession({ exercise, attempt: begin(exercise, null), label: '草稿试答', save: async () => {} }, showStudio)
        } catch (issue) {
          const message = body.querySelector('[role="status"]')
          if (message) message.textContent = errorText(issue)
        }
      },
    }))
  }

  function openSession(session: Session, leave: () => void) {
    setView('session')
    body.replaceChildren(renderSession(session, leave))
    const heading = body.querySelector('h2')
    if (heading) {
      heading.tabIndex = -1
      heading.focus()
    }
  }

  function openPublished(attempt: Attempt, release: Release) {
    openSession({
      exercise: release.exercise, attempt, label: '正式练习 · 第 ' + release.number + ' 版',
      save: (previous, next) => workspace.saveAnswer(previous, next),
    }, () => { void showLibrary() })
  }

  async function showLibrary() {
    const revision = setView('library')
    const message = status()
    message.textContent = '正在读取本地发布版和答题记录…'
    body.replaceChildren(message)
    try {
      const [releases, attempts] = await Promise.all([workspace.listReleases(), workspace.listAttempts()])
      if (revision !== viewRevision) return
      body.replaceChildren(renderLibrary({
        releases, attempts, resume: openPublished,
        publish: async () => {
          await workspace.publish(draft)
          if (revision === viewRevision) await showLibrary()
        },
        start: async (release) => {
          const attempt = begin(release.exercise, release.id)
          await workspace.createAttempt(attempt)
          if (revision === viewRevision) openPublished(attempt, release)
        },
      }))
    } catch (issue) {
      if (revision === viewRevision) message.textContent = errorText(issue)
    }
  }

  showStudio()
}

void main().catch((error) => {
  const message = status('alert')
  message.textContent = errorText(error)
  root.replaceChildren(message)
})
