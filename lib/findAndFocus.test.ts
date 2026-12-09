import { describe, expect, test } from 'bun:test'
import { Window } from 'happy-dom'
import {
  findAndFocus,
  type FocusConfig,
  type FocusResult,
} from './findAndFocus'

const baseConfig: FocusConfig = {
  selector: null,
  selectText: true,
  openHiddenSearch: true,
  flash: false,
  waitMs: 300,
}

/**
 * Runs `findAndFocus` inside a fresh happy-dom window, from its source text, as
 * `scripting.executeScript` would. This also proves the function is
 * self-contained: it cannot reach anything from this module.
 */
async function run(
  html: string,
  config: Partial<FocusConfig> = {},
  setup?: (window: Window) => void,
): Promise<{ result: FocusResult; window: Window }> {
  const window = new Window({
    url: 'https://example.com/',
    width: 1280,
    height: 800,
  })
  // happy-dom has no layout: give every element a box unless data-rect overrides it.
  const proto = window.Element.prototype as unknown as {
    getBoundingClientRect: () => DOMRect
    getAttribute: (name: string) => string | null
  }
  proto.getBoundingClientRect = function () {
    const [left, top, width, height] = (
      this.getAttribute('data-rect') ?? '10,100,200,30'
    )
      .split(',')
      .map(Number) as [number, number, number, number]
    return {
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height,
      x: left,
      y: top,
    } as DOMRect
  }
  window.document.body.innerHTML = html
  setup?.(window)
  const func = window.eval(
    `(${findAndFocus.toString()})`,
  ) as typeof findAndFocus
  const result = await func({ ...baseConfig, ...config })
  return { result, window }
}

const active = (window: Window) => {
  let el = window.document.activeElement
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement
  return el
}

describe('findAndFocus', () => {
  test('prefers the search box over a login form that comes first', async () => {
    const { result, window } = await run(`
      <form action="/login">
        <input name="username" autocomplete="username">
        <input type="password" name="password">
      </form>
      <header><form action="/search"><input id="site-search" name="q"></form></header>
    `)
    expect(result.status).toBe('focused')
    expect(result.via).toBe('heuristic')
    expect(active(window)?.id).toBe('site-search')
  })

  test('recognizes a search landmark and placeholder', async () => {
    const { window } = await run(`
      <input id="newsletter" placeholder="Your e-mail">
      <search><input id="target" placeholder="Search products"></search>
    `)
    expect(active(window)?.id).toBe('target')
  })

  test('finds a search field inside an open shadow root', async () => {
    const { result, window } = await run(
      '<site-search></site-search>',
      {},
      (w) => {
        const host = w.document.querySelector('site-search')!
        const root = host.attachShadow({ mode: 'open' })
        root.innerHTML = '<input type="search" id="shadow-input" name="q">'
      },
    )
    expect(result.status).toBe('focused')
    expect(active(window)?.id).toBe('shadow-input')
  })

  test('skips hidden, disabled, readonly and off-screen fields', async () => {
    const { result, window } = await run(`
      <input type="search" style="display:none">
      <input type="search" disabled>
      <input type="search" readonly>
      <input type="search" data-rect="-10000,0,1,1">
      <input type="search" aria-hidden="true">
      <div hidden><input type="search"></div>
      <input type="checkbox">
      <input id="plain">
    `)
    expect(result.via).toBe('first-input')
    expect(active(window)?.id).toBe('plain')
  })

  test('falls back to the first visible text input', async () => {
    const { result, window } = await run(`
      <input type="hidden" name="token">
      <input id="first">
      <input id="second">
    `)
    expect(result.via).toBe('first-input')
    expect(active(window)?.id).toBe('first')
  })

  test('uses the per-site selector before the heuristic', async () => {
    const { result, window } = await run(
      `<input type="search" id="search"><textarea id="custom"></textarea>`,
      { selector: '#custom' },
    )
    expect(result.via).toBe('selector')
    expect(active(window)?.id).toBe('custom')
  })

  test('falls back to the heuristic when the selector matches nothing or is invalid', async () => {
    for (const selector of ['#missing', '[[[']) {
      const { result, window } = await run(
        `<input type="search" id="search">`,
        { selector },
      )
      expect(result.via).toBe('heuristic')
      expect(active(window)?.id).toBe('search')
    }
  })

  test('selects the existing text, or puts the caret at the end', async () => {
    const html = `<input type="search" id="s" value="old query">`
    let { window } = await run(html)
    let input = active(window) as unknown as HTMLInputElement
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 9])
    ;({ window } = await run(html, { selectText: false }))
    input = active(window) as unknown as HTMLInputElement
    expect([input.selectionStart, input.selectionEnd]).toEqual([9, 9])
  })

  test('clicks a "Search ⌘K" button to reveal a hidden search box', async () => {
    const { result, window } = await run(
      `<nav><a href="/search">Search page</a><button id="open"><span>Search</span> <kbd>⌘K</kbd></button></nav>`,
      {},
      (w) => {
        w.document.getElementById('open')!.addEventListener('click', () => {
          setTimeout(() => {
            const input = w.document.createElement('input')
            input.id = 'revealed'
            w.document.body.appendChild(input)
          }, 50)
        })
      },
    )
    expect(result.via).toBe('revealed')
    expect(active(window)?.id).toBe('revealed')
    expect(window.location.pathname).toBe('/')
  })

  test('prefers revealing the search box over an unrelated field (GitHub)', async () => {
    const { result, window } = await run(
      `<header><button id="open">Search or jump to…</button></header>
       <main><input type="email" name="user_email" placeholder="Email address"></main>`,
      {},
      (w) => {
        w.document.getElementById('open')!.addEventListener('click', () => {
          const dialog = w.document.createElement('dialog')
          dialog.setAttribute('open', '')
          dialog.innerHTML = '<input id="query-builder">'
          w.document.body.appendChild(dialog)
        })
      },
    )
    expect(result.via).toBe('revealed')
    expect(active(window)?.id).toBe('query-builder')
  })

  test('clicks a search link that the site handles (Wikipedia)', async () => {
    const { result, window } = await run(
      `<a id="toggle" href="/wiki/Special:Search" title="Search Wikipedia"><span>Search</span></a>`,
      {},
      (w) => {
        w.document.addEventListener('click', (event) => {
          if (!(event.target as Element).closest('#toggle')) return
          event.preventDefault()
          const input = w.document.createElement('input')
          input.id = 'searchInput'
          input.type = 'search'
          w.document.body.appendChild(input)
        })
      },
    )
    expect(result.via).toBe('revealed')
    expect(active(window)?.id).toBe('searchInput')
  })

  test('does not follow a search link that the site does not handle', async () => {
    let navigationPrevented = false
    await run(
      `<a id="link" href="https://example.com/search">Search</a>`,
      { waitMs: 100 },
      (w) => {
        // happy-dom does not navigate: observe the default action instead.
        w.addEventListener('click', (event) => {
          queueMicrotask(() => (navigationPrevented = event.defaultPrevented))
        })
      },
    )
    expect(navigationPrevented).toBe(true)
  })

  test('falls back to the first field at once when there is nothing to reveal', async () => {
    const start = Date.now()
    const { result } = await run(
      `<input id="name" name="username"><p>Hello</p>`,
      { waitMs: 2000 },
    )
    expect(result.via).toBe('first-input')
    expect(Date.now() - start).toBeLessThan(500)
  })

  test('presses "/" when there is no search button', async () => {
    const { result, window } = await run('<p>No fields</p>', {}, (w) => {
      w.document.addEventListener('keydown', (event) => {
        if ((event as KeyboardEvent).key !== '/') return
        const input = w.document.createElement('input')
        input.id = 'slash'
        w.document.body.appendChild(input)
      })
    })
    expect(result.via).toBe('revealed')
    expect(active(window)?.id).toBe('slash')
  })

  test('reports when there is no field at all', async () => {
    const { result } = await run('<p>Nothing to search</p>', { waitMs: 100 })
    expect(result).toMatchObject({ status: 'none', via: 'none', target: null })
  })

  test('does not try to reveal fields when disabled', async () => {
    let clicked = false
    const { result } = await run(
      '<button id="b">Search</button>',
      { openHiddenSearch: false },
      (w) => {
        w.document
          .getElementById('b')!
          .addEventListener('click', () => (clicked = true))
      },
    )
    expect(result.status).toBe('none')
    expect(clicked).toBe(false)
  })
})
