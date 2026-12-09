import { useCallback, useEffect, useState } from 'react'
import browser from 'webextension-polyfill'
import { FOCUS_COMMAND } from '@/lib/messages'

/** Firefox-only parts of the commands API. */
interface FirefoxCommands {
  update(detail: {
    name: string
    shortcut?: string
    description?: string
  }): Promise<void>
  reset(name: string): Promise<void>
  openShortcutSettings?(): Promise<void>
}

const firefoxCommands = browser.commands as unknown as Partial<FirefoxCommands>

/** Whether the shortcut can be changed from inside the extension (Firefox). */
export const canEditShortcut = typeof firefoxCommands.update === 'function'

export async function getShortcut(): Promise<string> {
  const commands = await browser.commands.getAll()
  return (
    commands.find((command) => command.name === FOCUS_COMMAND)?.shortcut ?? ''
  )
}

/** The current shortcut ('' when unset), kept up to date. */
export function useShortcut(): [string | null, () => Promise<void>] {
  const [shortcut, setShortcut] = useState<string | null>(null)
  const refresh = useCallback(async () => setShortcut(await getShortcut()), [])
  useEffect(() => {
    void refresh()
    // Chrome changes the shortcut on its own page: refresh when coming back.
    const onFocus = () => void refresh()
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [refresh])
  return [shortcut, refresh]
}

export async function setShortcut(shortcut: string): Promise<void> {
  await firefoxCommands.update!({ name: FOCUS_COMMAND, shortcut })
}

export async function resetShortcut(): Promise<void> {
  await firefoxCommands.reset!(FOCUS_COMMAND)
}

/** Opens the browser's own keyboard-shortcut settings. */
export async function openShortcutSettings(): Promise<void> {
  if (firefoxCommands.openShortcutSettings) {
    await firefoxCommands.openShortcutSettings()
    return
  }
  if (import.meta.env.FIREFOX) {
    // Older Firefox: about:addons cannot be opened by extensions.
    return
  }
  const scheme = navigator.userAgent.includes('Edg/') ? 'edge' : 'chrome'
  await browser.tabs.create({ url: `${scheme}://extensions/shortcuts` })
}

const isMac = /Mac|iPhone|iPad/.test(navigator.platform)

const KEY_NAMES: Record<string, string> = {
  Comma: 'Comma',
  Period: 'Period',
  Space: 'Space',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
  Insert: 'Insert',
  Delete: 'Delete',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
}

/**
 * Converts a keydown event to the manifest shortcut format ("Alt+Shift+Up"),
 * or returns an explanation when the combination is not allowed.
 */
export function shortcutFromEvent(
  event: KeyboardEvent,
): { shortcut: string } | { error: string } {
  const code = event.code
  let key: string | undefined
  // Firefox matches letters by the character typed, so take the letter from
  // the user's layout (Dvorak, AZERTY, custom ones) rather than from the
  // physical key, which `code` names after QWERTY.
  if (/^[a-z]$/i.test(event.key)) key = event.key.toUpperCase()
  else if (/^Key[A-Z]$/.test(code)) key = code.slice(3)
  else if (/^Digit\d$/.test(code)) key = code.slice(5)
  else if (/^F([1-9]|1[0-2])$/.test(code)) key = code
  else key = KEY_NAMES[code]
  if (!key)
    return {
      error:
        'Press a modifier (Alt, Ctrl) together with a letter, digit or F-key',
    }

  const modifiers: string[] = []
  if (event.altKey) modifiers.push('Alt')
  if (event.ctrlKey) modifiers.push(isMac ? 'MacCtrl' : 'Ctrl')
  if (event.metaKey && isMac) modifiers.push('Command')
  if (event.shiftKey) modifiers.push('Shift')

  const primary = modifiers.filter((modifier) => modifier !== 'Shift')
  if (primary.length === 0 && !/^F\d+$/.test(key)) {
    return { error: 'Include Alt or Ctrl' + (isMac ? ' or ⌘' : '') }
  }
  if (modifiers.length > 2) return { error: 'Use at most two modifier keys' }
  return { shortcut: [...modifiers, key].join('+') }
}
