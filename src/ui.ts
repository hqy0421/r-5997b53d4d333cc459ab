export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K, className = '', wording = '',
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag)
  if (className) element.className = className
  if (wording) element.textContent = wording
  return element
}

export function button(wording: string, action: () => void, className = ''): HTMLButtonElement {
  const element = el('button', className, wording)
  element.type = 'button'
  element.addEventListener('click', action)
  return element
}

export function field(wording: string, control: HTMLElement): HTMLLabelElement {
  const label = el('label', 'field')
  label.append(el('span', 'field-title', wording), control)
  return label
}

export function input(value: string, change: (value: string) => void): HTMLInputElement
export function input(value: string, change: (value: string) => void, multiline: true): HTMLTextAreaElement
export function input(value: string, change: (value: string) => void, multiline = false) {
  const control = multiline ? el('textarea') : el('input')
  control.value = value
  control.addEventListener('input', () => change(control.value))
  return control
}

export function select(value: string, options: readonly (readonly [string, string])[], change: (value: string) => void) {
  const control = el('select')
  for (const [key, label] of options) {
    const option = el('option', '', label)
    option.value = key
    control.append(option)
  }
  control.value = value
  control.addEventListener('change', () => change(control.value))
  return control
}

export function status(role = 'status') {
  const region = el('p', 'status')
  region.setAttribute('role', role)
  return region
}

export function formatTime(value: string) {
  return new Date(value).toLocaleString('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })
}

export function errorText(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}
