import type { Attempt } from '../attempts/run.ts'
import type { Exercise, Release } from '../graph/model.ts'
import { checkExercise } from '../graph/validate.ts'

function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function committed(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error ?? new Error('本地写入未完成。'))
  })
}

export async function openWorkspace(name = 'lessonlattice'): Promise<Workspace> {
  const request = indexedDB.open(name, 1)
  request.onupgradeneeded = () => {
    const db = request.result
    db.createObjectStore('draft')
    db.createObjectStore('releases', { keyPath: 'id' }).createIndex('edition', 'number', { unique: true })
    db.createObjectStore('attempts', { keyPath: 'id' })
  }
  return new Workspace(await result(request))
}

export class Workspace {
  private readonly db: IDBDatabase

  constructor(db: IDBDatabase) {
    this.db = db
  }

  close() {
    this.db.close()
  }

  async loadDraft(seed: Exercise): Promise<Exercise> {
    const stored: Exercise | undefined = await result(this.db.transaction('draft').objectStore('draft').get('current'))
    return stored ?? structuredClone(seed)
  }

  async saveDraft(draft: Exercise) {
    const tx = this.db.transaction('draft', 'readwrite')
    const done = committed(tx)
    tx.objectStore('draft').put(draft, 'current')
    await done
  }

  async publish(draft: Exercise, now = new Date().toISOString(), id: string = crypto.randomUUID()): Promise<Release> {
    const issues = checkExercise(draft)
    if (issues.length) throw new Error(issues.join(' '))
    const exercise = structuredClone(draft)
    const tx = this.db.transaction(['draft', 'releases'], 'readwrite')
    const done = committed(tx)
    const store = tx.objectStore('releases')
    let release: Release
    const latest = store.index('edition').openCursor(null, 'prev')
    latest.onsuccess = () => {
      release = { id, number: (latest.result?.value.number ?? 0) + 1, publishedAt: now, exercise }
      store.add(release)
      tx.objectStore('draft').put(exercise, 'current')
    }
    await done
    return release!
  }

  async listReleases(): Promise<Release[]> {
    const store = this.db.transaction('releases').objectStore('releases')
    return (await result(store.index('edition').getAll())).reverse()
  }

  async listAttempts(): Promise<Attempt[]> {
    const store = this.db.transaction('attempts').objectStore('attempts')
    const attempts: Attempt[] = await result(store.getAll())
    return attempts.sort((a, b) => b.startedAt.localeCompare(a.startedAt) || b.id.localeCompare(a.id))
  }

  async createAttempt(attempt: Attempt) {
    if (!attempt.releaseId || attempt.steps.length) throw new Error('只有待开始的正式尝试可以登记。')
    const tx = this.db.transaction(['attempts', 'releases'], 'readwrite')
    const done = committed(tx)
    const release = tx.objectStore('releases').get(attempt.releaseId)
    release.onsuccess = () => {
      if (!release.result) tx.abort()
      else tx.objectStore('attempts').add(attempt)
    }
    await done
  }

  async saveAnswer(previous: Attempt, next: Attempt) {
    if (!next.releaseId || next.id !== previous.id || next.releaseId !== previous.releaseId
        || next.steps.length !== previous.steps.length + 1) throw new Error('答题记录与尝试不一致。')
    const tx = this.db.transaction('attempts', 'readwrite')
    const done = committed(tx)
    const store = tx.objectStore('attempts')
    const request = store.get(next.id)
    let stale = false
    request.onsuccess = () => {
      const saved: Attempt | undefined = request.result
      if (!saved || saved.finishedAt !== null || saved.steps.length !== previous.steps.length
          || saved.currentNodeId !== previous.currentNodeId || saved.releaseId !== previous.releaseId) {
        stale = true
        tx.abort()
      } else store.put(next)
    }
    try {
      await done
    } catch (error) {
      if (stale) throw new Error('此尝试已在其他标签页推进。请从发布与回放重新继续。')
      throw error
    }
  }
}
