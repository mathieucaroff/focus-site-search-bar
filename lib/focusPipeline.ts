import browser from 'webextension-polyfill'
import type { Browser } from 'wxt/browser'
import {
  findAndFocus,
  refocusActiveElement,
  type FocusConfig,
  type FocusResult,
} from './findAndFocus'
import { chromeDebugger, hasDebuggerPermission } from './debuggerPermission'
import { loadSettings, resolveSelector } from './settings'

type Tab = Browser.tabs.Tab

const action = browser.action ?? browser.browserAction

const manifest = browser.runtime.getManifest()
const defaultTitle =
  (manifest.action ?? manifest.browser_action)?.default_title ?? manifest.name

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function inject<Args extends unknown[], Result>(
  tabId: number,
  func: (...args: Args) => Result,
  args: Args,
): Promise<Awaited<Result> | undefined> {
  const [injection] = await browser.scripting.executeScript({
    target: { tabId },
    func: func as (...args: unknown[]) => Result,
    args,
  })
  return injection?.result as Awaited<Result> | undefined
}

const badgeTimers = new Map<number, ReturnType<typeof setTimeout>>()

/** Shows a short message on the toolbar button of `tabId` for a few seconds. */
async function flashBadge(
  tabId: number,
  text: string,
  title: string,
  color: string,
) {
  clearTimeout(badgeTimers.get(tabId))
  await Promise.allSettled([
    action.setBadgeText({ tabId, text }),
    action.setBadgeBackgroundColor({ tabId, color }),
    action.setTitle({ tabId, title }),
  ])
  badgeTimers.set(
    tabId,
    setTimeout(() => {
      badgeTimers.delete(tabId)
      void Promise.allSettled([
        action.setBadgeText({ tabId, text: '' }),
        action.setTitle({ tabId, title: defaultTitle }),
      ])
    }, 2500),
  )
}

/**
 * Ways to move keyboard focus from the browser UI (address bar, toolbar) into
 * the page, tried in order until the page reports that it has focus.
 *
 * Chrome restores the address-bar focus after window focus changes, tab
 * switches and popups (tested on Chrome 158), so it only has the opt-in
 * debugger step.
 */
const focusSteps: { name: string; run: (tab: Tab) => Promise<void> }[] =
  import.meta.env.FIREFOX
    ? [
        {
          name: 'focus-window',
          run: async (tab) => {
            await browser.windows.update(tab.windowId, { focused: true })
          },
        },
        {
          // Switching tabs restores the per-tab focus, which for the temporary
          // extension page is its content.
          name: 'tab-switch',
          run: async (tab) => {
            const temp = await browser.tabs.create({
              url: browser.runtime.getURL('/blank.html'),
              index: tab.index + 1,
              windowId: tab.windowId,
              active: true,
            })
            try {
              await sleep(30)
              await browser.tabs.update(tab.id!, { active: true })
            } finally {
              if (temp.id !== undefined) await browser.tabs.remove(temp.id)
            }
          },
        },
      ]
    : [
        {
          // Shows Chrome's "started debugging this browser" bar for a few seconds.
          name: 'debugger',
          run: async (tab) => {
            if (!(await hasDebuggerPermission())) return
            const target = { tabId: tab.id! }
            await chromeDebugger().attach(target, '1.3')
            try {
              await chromeDebugger().sendCommand(target, 'Page.bringToFront')
            } finally {
              await chromeDebugger().detach(target)
            }
          },
        },
      ]

async function activeTab(): Promise<Tab | undefined> {
  const [tab] = await browser.tabs.query({
    active: true,
    lastFocusedWindow: true,
  })
  return tab
}

/** Focuses the search bar of `tab` (default: the active tab of the focused window). */
export async function focusSearchBar(tab?: Tab): Promise<FocusResult | null> {
  tab ??= await activeTab()
  const tabId = tab?.id
  if (!tab || tabId === undefined) return null

  const settings = await loadSettings()
  let result: FocusResult | undefined
  try {
    const url = tab.url ?? (await inject(tabId, () => location.href, []))
    const config: FocusConfig = {
      selector: resolveSelector(url, settings),
      selectText: settings.selectText,
      openHiddenSearch: settings.openHiddenSearch,
      flash: settings.flash,
      waitMs: 1000,
    }
    result = await inject(tabId, findAndFocus, [config])
  } catch (error) {
    console.warn('[focus-search] cannot run on this page:', error)
    await flashBadge(
      tabId,
      '✕',
      'Browser pages cannot be scripted by extensions',
      '#6b7280',
    )
    return null
  }

  if (!result || result.status === 'none') {
    console.debug('[focus-search] no field found')
    await flashBadge(
      tabId,
      '?',
      'No search field found on this page',
      '#d97706',
    )
    return result ?? null
  }

  console.debug('[focus-search] focused', result.target, 'via', result.via)
  if (result.pageHasFocus) return result

  // The field is focused inside the page, but the browser UI holds keyboard focus.
  for (const step of focusSteps) {
    try {
      await step.run(tab)
      await sleep(30)
      if (await inject(tabId, refocusActiveElement, [])) {
        console.debug('[focus-search] page focus obtained via', step.name)
        return { ...result, pageHasFocus: true }
      }
    } catch (error) {
      console.warn(`[focus-search] step ${step.name} failed:`, error)
    }
  }

  console.debug('[focus-search] could not move focus out of the browser UI')
  const hint =
    !import.meta.env.FIREFOX && !(await hasDebuggerPermission())
      ? '. To skip this step, enable "Leave the address bar" in the settings'
      : ''
  await flashBadge(
    tabId,
    'Esc',
    `Search field focused: press Esc to leave the address bar${hint}`,
    '#2563eb',
  )
  return result
}
