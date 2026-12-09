/**
 * Finds the search bar of the current page and focuses it.
 *
 * This function is injected into the page with
 * `scripting.executeScript({ func: findAndFocus, args: [config] })`, which
 * serializes it with `Function.prototype.toString()`. It must therefore be
 * fully self-contained: no imports, no references to module-level values, and
 * only type-level references outside of its body.
 */

export interface FocusConfig {
  /** User-provided CSS selector for this site, tried before the heuristic. */
  selector: string | null
  /** Select the text already present in the field. */
  selectText: boolean
  /** Click "Search" buttons (or press "/") to reveal a hidden search box. */
  openHiddenSearch: boolean
  /** Briefly outline the focused field. */
  flash: boolean
  /** How long to wait for a hidden search box to appear, in milliseconds. */
  waitMs: number
}

export type FocusStatus = 'focused' | 'none'

export interface FocusResult {
  status: FocusStatus
  /** How the target was found, for debugging. */
  via: 'selector' | 'heuristic' | 'first-input' | 'revealed' | 'none'
  /** Short description of the focused element, for debugging. */
  target: string | null
  /** Whether the page has keyboard focus (false when the address bar has it). */
  pageHasFocus: boolean
}

export async function findAndFocus(config: FocusConfig): Promise<FocusResult> {
  const SEARCH_WORD =
    /search|query|recherch|suche|busca|buscar|cerca|pesquis|zoek|szukaj|hledat|keresés|ricerca|検索|搜索|搜尋|검색|поиск|пошук|بحث|חיפוש/i
  const SEARCH_NAMES = new Set([
    'q',
    's',
    'k',
    'p',
    'wd',
    'term',
    'text',
    'query',
    'search',
    'keyword',
    'keywords',
    'searchterm',
    'search_term',
    'search_query',
    'search-query',
    'field-keywords',
  ])
  const NOT_SEARCH =
    /e-?mail|user|login|log-in|sign-?in|sign-?up|passw|newsletter|subscri|comment|message|reply|captcha|coupon|promo|voucher|zip|postal|phone|address|card|cvv|otp/i
  const NOT_SEARCH_AUTOCOMPLETE =
    /username|email|password|one-time-code|tel|address|postal|name|cc-|organization|country/i
  const MIN_SEARCH_SCORE = 20
  const MIN_TRIGGER_SCORE = 20
  const TEXT_INPUT_TYPES = new Set([
    '',
    'text',
    'search',
    'email',
    'url',
    'tel',
  ])

  // ---------------------------------------------------------------- DOM walk

  /** The host of the shadow root containing `node`, if any. */
  const hostOf = (node: Node): Element | null => {
    const root = node.getRootNode()
    // nodeType instead of instanceof: Firefox content scripts see Xray wrappers.
    return root.nodeType === Node.DOCUMENT_FRAGMENT_NODE
      ? ((root as ShadowRoot).host ?? null)
      : null
  }

  /** Parent across shadow-root boundaries. */
  const parentOf = (el: Element): Element | null => {
    return el.parentElement ?? hostOf(el)
  }

  /** `Element.closest`, but crossing open shadow-root boundaries. */
  const closestDeep = (el: Element, selector: string): Element | null => {
    let node: Element | null = el
    while (node) {
      const found: Element | null = node.closest(selector)
      if (found) return found
      node = hostOf(node)
    }
    return null
  }

  /** All elements in document order, including those inside open shadow roots. */
  const allElements = (root: Document | ShadowRoot): Element[] => {
    const out: Element[] = []
    for (const el of Array.from(root.querySelectorAll('*'))) {
      out.push(el)
      if (el.shadowRoot) out.push(...allElements(el.shadowRoot))
    }
    return out
  }

  const deepActiveElement = (): Element | null => {
    let active = document.activeElement
    while (active?.shadowRoot?.activeElement) {
      active = active.shadowRoot.activeElement
    }
    return active
  }

  const attr = (el: Element, name: string) => el.getAttribute(name) ?? ''

  const describe = (el: Element): string => {
    let text = el.localName
    if (el.id) text += `#${el.id}`
    const name = attr(el, 'name')
    if (name) text += `[name="${name}"]`
    return text
  }

  // ------------------------------------------------------------- predicates

  const isEditable = (el: Element): boolean => {
    const tag = el.localName
    if (tag === 'input') {
      const input = el as HTMLInputElement
      const type = attr(el, 'type').toLowerCase()
      return TEXT_INPUT_TYPES.has(type) && !input.disabled && !input.readOnly
    }
    if (tag === 'textarea') {
      const textarea = el as HTMLTextAreaElement
      return !textarea.disabled && !textarea.readOnly
    }
    // Only the root of an editable region: its parent is not editable.
    const html = el as HTMLElement
    if (html.isContentEditable) {
      const parent = parentOf(el) as HTMLElement | null
      return !parent?.isContentEditable
    }
    // Some environments do not implement isContentEditable.
    const editable = attr(el, 'contenteditable').toLowerCase()
    if (editable === '' && el.hasAttribute('contenteditable')) return true
    return editable === 'true' || editable === 'plaintext-only'
  }

  const isVisible = (el: Element): boolean => {
    if (closestDeep(el, '[aria-hidden="true"], [inert], [hidden]')) return false
    const html = el as HTMLElement
    if (typeof html.checkVisibility === 'function') {
      const visible = html.checkVisibility({
        checkOpacity: true,
        checkVisibilityCSS: true,
        opacityProperty: true,
        visibilityProperty: true,
      })
      if (!visible) return false
    } else {
      for (let node: Element | null = el; node; node = parentOf(node)) {
        const style = getComputedStyle(node)
        if (style.display === 'none') return false
        if (
          node === el &&
          (style.visibility === 'hidden' || style.opacity === '0')
        )
          return false
      }
    }
    const rect = el.getBoundingClientRect()
    if (rect.width < 2 || rect.height < 2) return false
    // Visually hidden ("sr-only") fields are pushed off the page.
    if (rect.right + window.scrollX <= 0) return false
    if (rect.bottom + window.scrollY <= 0) return false
    return true
  }

  // ---------------------------------------------------------------- scoring

  const labelText = (el: Element): string => {
    const labels = (el as HTMLInputElement).labels
    return labels
      ? Array.from(labels, (label) => label.textContent ?? '').join(' ')
      : ''
  }

  const score = (el: Element): number => {
    let total = 0
    const type = attr(el, 'type').toLowerCase()
    const name = attr(el, 'name').toLowerCase()
    const role = attr(el, 'role').toLowerCase()
    const identity = [
      el.id,
      attr(el, 'class'),
      name,
      attr(el, 'placeholder'),
      attr(el, 'aria-label'),
      attr(el, 'aria-placeholder'),
      attr(el, 'title'),
      attr(el, 'data-testid'),
    ].join(' ')

    if (type === 'search') total += 50
    if (role === 'searchbox') total += 50
    if (closestDeep(el, 'search, [role="search"]')) total += 40
    if (SEARCH_NAMES.has(name)) total += 30
    if (SEARCH_WORD.test(identity)) total += 30
    if (SEARCH_WORD.test(labelText(el))) total += 20
    if (attr(el, 'enterkeyhint').toLowerCase() === 'search') total += 20
    if (attr(el, 'inputmode').toLowerCase() === 'search') total += 20

    const form = closestDeep(el, 'form') as HTMLFormElement | null
    if (form) {
      if (
        SEARCH_WORD.test(
          attr(form, 'action') + ' ' + form.id + ' ' + attr(form, 'class'),
        )
      )
        total += 15
      const buttons = form.querySelectorAll(
        'button, input[type="submit"], input[type="image"]',
      )
      for (const button of Array.from(buttons)) {
        const label = [
          button.textContent,
          attr(button, 'value'),
          attr(button, 'aria-label'),
          attr(button, 'title'),
          attr(button, 'alt'),
          attr(button, 'class'),
        ].join(' ')
        if (SEARCH_WORD.test(label)) {
          total += 15
          break
        }
      }
      if (form.querySelector('input[type="password"]')) total -= 60
    }

    if (closestDeep(el, 'header, nav, [role="banner"], [role="navigation"]'))
      total += 10
    if (el.getBoundingClientRect().top + window.scrollY < 250) total += 5

    if (NOT_SEARCH.test(name + ' ' + el.id)) total -= 30
    if (NOT_SEARCH_AUTOCOMPLETE.test(attr(el, 'autocomplete'))) total -= 40
    if (type === 'email' || type === 'tel') total -= 20
    if (el.localName !== 'input') total -= 10
    return total
  }

  const candidates = (): Element[] =>
    allElements(document).filter((el) => isEditable(el) && isVisible(el))

  /** The visible fields, and the best one that looks like a search field. */
  const pick = (): { search: Element | null; fields: Element[] } => {
    const fields = candidates()
    // Position bonuses alone (header, top of page) do not make a search field.
    let search: Element | null = null
    let bestScore = MIN_SEARCH_SCORE - 1
    for (const el of fields) {
      const s = score(el)
      if (s > bestScore) {
        search = el
        bestScore = s
      }
    }
    return { search, fields }
  }

  // ------------------------------------------------------ hidden search box

  const triggerScore = (el: Element): number => {
    if (!isVisible(el)) return 0
    // The "go" button of a search form, not a way to open one.
    if (attr(el, 'type').toLowerCase() === 'submit' && closestDeep(el, 'form'))
      return 0
    let total = 0
    if (el.localName === 'a' && SEARCH_WORD.test(attr(el, 'href'))) total += 10
    const text = (el.textContent ?? '').trim()
    const identity = [
      attr(el, 'aria-label'),
      attr(el, 'title'),
      attr(el, 'class'),
      el.id,
      attr(el, 'data-testid'),
      text.length <= 40 ? text : '',
    ].join(' ')
    if (SEARCH_WORD.test(identity)) total += 30
    for (const kbd of Array.from(el.querySelectorAll('kbd'))) {
      if (/^(\/|k|⌘\s*k|ctrl\s*\+?\s*k)$/i.test((kbd.textContent ?? '').trim()))
        total += 20
    }
    if (attr(el, 'aria-haspopup') || attr(el, 'aria-expanded') === 'false')
      total += 5
    return total
  }

  const sleep = (ms: number) =>
    new Promise((resolve) => setTimeout(resolve, ms))

  /**
   * Waits for a field to appear: one the site focused, one that looks like a
   * search field, or one that was not visible before (`known`).
   */
  const waitForField = async (
    ms: number,
    known: Set<Element>,
  ): Promise<Element | null> => {
    const deadline = Date.now() + ms
    do {
      await sleep(50)
      const active = deepActiveElement()
      if (active && isEditable(active) && isVisible(active)) return active
      const { search, fields } = pick()
      if (search) return search
      const fresh = fields.find((el) => !known.has(el))
      if (fresh) return fresh
    } while (Date.now() < deadline)
    return null
  }

  /** Clicks `el` without letting a link navigate away, unless the site handles the click. */
  const safeClick = (el: Element) => {
    const isLink = closestDeep(el, 'a[href]') !== null
    // Registered last on window: runs after the site's own click handlers.
    const guard = (event: Event) => event.preventDefault()
    if (isLink) window.addEventListener('click', guard)
    try {
      ;(el as HTMLElement).click()
    } finally {
      if (isLink) window.removeEventListener('click', guard)
    }
  }

  const pressKey = (
    key: string,
    modifiers: { ctrlKey?: boolean; metaKey?: boolean },
  ) => {
    const init = {
      key,
      code: key === '/' ? 'Slash' : `Key${key.toUpperCase()}`,
      keyCode: key === '/' ? 191 : key.toUpperCase().charCodeAt(0),
      bubbles: true,
      cancelable: true,
      composed: true,
      ...modifiers,
    }
    const target = document.body ?? document.documentElement
    target.dispatchEvent(new KeyboardEvent('keydown', init))
    target.dispatchEvent(new KeyboardEvent('keyup', init))
  }

  /**
   * Reveals a hidden search box: clicks the best "Search" button, then (only on
   * pages without any field) presses the usual search shortcuts.
   */
  const reveal = async (known: Set<Element>): Promise<Element | null> => {
    let trigger: Element | null = null
    let triggerBest = MIN_TRIGGER_SCORE - 1
    for (const el of allElements(document)) {
      if (!el.matches('button, a, [role="button"], summary, label')) continue
      const s = triggerScore(el)
      if (s > triggerBest) {
        trigger = el
        triggerBest = s
      }
    }
    if (trigger) {
      safeClick(trigger)
      const found = await waitForField(config.waitMs, known)
      if (found) return found
    }
    if (known.size > 0) return null
    // Many sites (GitHub, YouTube, MDN, docs sites) bind "/" or Ctrl/⌘+K.
    pressKey('/', {})
    const found = await waitForField(config.waitMs / 2, known)
    if (found) return found
    pressKey('k', { ctrlKey: true })
    pressKey('k', { metaKey: true })
    return waitForField(config.waitMs / 2, known)
  }

  // ------------------------------------------------------------------ focus

  const focus = (el: Element) => {
    const html = el as HTMLElement
    window.focus()
    html.focus()
    const rect = el.getBoundingClientRect()
    if (rect.bottom < 0 || rect.top > window.innerHeight) {
      html.scrollIntoView({ block: 'center' })
    }

    const isTextControl =
      el.localName === 'input' || el.localName === 'textarea'
    if (isTextControl) {
      const control = el as HTMLInputElement
      if (config.selectText) {
        control.select()
      } else {
        try {
          const end = control.value.length
          control.setSelectionRange(end, end)
        } catch {
          // Some input types (email) do not support selection ranges.
        }
      }
    } else {
      const selection = window.getSelection()
      if (selection) {
        const range = document.createRange()
        range.selectNodeContents(el)
        if (!config.selectText) range.collapse(false)
        selection.removeAllRanges()
        selection.addRange(range)
      }
    }

    if (config.flash) {
      const { outline, outlineOffset, transition } = html.style
      html.style.transition = 'none'
      html.style.outline = '3px solid #f59e0b'
      html.style.outlineOffset = '2px'
      setTimeout(() => {
        html.style.outline = outline
        html.style.outlineOffset = outlineOffset
        html.style.transition = transition
      }, 600)
    }
  }

  // ------------------------------------------------------------------- main

  let target: Element | null = null
  let via: FocusResult['via'] = 'none'

  if (config.selector) {
    try {
      const matches = allElements(document).filter((el) =>
        el.matches(config.selector!),
      )
      target = matches.find(isVisible) ?? null
      if (target) via = 'selector'
    } catch {
      // Invalid selector: fall back to the heuristic.
    }
  }

  const { search, fields } = pick()
  if (!target && search) {
    target = search
    via = 'heuristic'
  }

  if (!target && config.openHiddenSearch) {
    target = await reveal(new Set(fields))
    if (target) via = 'revealed'
  }

  if (!target && fields[0]) {
    target = fields[0]
    via = 'first-input'
  }

  if (!target) {
    return {
      status: 'none',
      via: 'none',
      target: null,
      pageHasFocus: document.hasFocus(),
    }
  }

  focus(target)
  return {
    status: 'focused',
    via,
    target: describe(target),
    pageHasFocus: document.hasFocus(),
  }
}

/**
 * Re-focuses the page's active element after the browser moved keyboard focus
 * back into the page. Injected like `findAndFocus`, so it is self-contained.
 */
export function refocusActiveElement(): boolean {
  let active = document.activeElement as HTMLElement | null
  while (active?.shadowRoot?.activeElement) {
    active = active.shadowRoot.activeElement as HTMLElement
  }
  window.focus()
  active?.focus()
  return document.hasFocus()
}
