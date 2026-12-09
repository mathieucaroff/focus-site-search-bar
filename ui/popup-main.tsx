import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import browser from 'webextension-polyfill'
import type { Message } from '@/lib/messages'
import { loadSettings, resolveSelector } from '@/lib/settings'
import { Button, Keys, Logo } from './components'
import { openShortcutSettings, useShortcut } from './shortcut'
import './style.css'

function Popup() {
  const [shortcut] = useShortcut()
  const [host, setHost] = useState<string | null>(null)
  const [customSelector, setCustomSelector] = useState<string | null>(null)

  useEffect(() => {
    void (async () => {
      const [tab] = await browser.tabs.query({
        active: true,
        currentWindow: true,
      })
      if (!tab?.url || !/^https?:/.test(tab.url)) return
      setHost(new URL(tab.url).host)
      setCustomSelector(resolveSelector(tab.url, await loadSettings()))
    })()
  }, [])

  const focusNow = async () => {
    await browser.runtime.sendMessage({ type: 'focus-now' } satisfies Message)
    window.close()
  }

  const openOptions = async (query = '') => {
    await browser.tabs.create({
      url: browser.runtime.getURL(`/options.html${query}`),
    })
    window.close()
  }

  return (
    <main className="flex w-72 flex-col gap-3 p-4">
      <header className="flex items-center gap-2">
        <Logo className="size-6" />
        <h1 className="font-semibold">Focus site search bar</h1>
      </header>

      <Button variant="primary" onClick={() => void focusNow()}>
        Focus the search bar now
      </Button>

      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {shortcut ? (
          <>
            Shortcut: <Keys shortcut={shortcut} />
          </>
        ) : shortcut === '' ? (
          <button
            className="cursor-pointer text-red-600 underline dark:text-red-400"
            onClick={() => void openShortcutSettings()}
          >
            No shortcut set: choose one
          </button>
        ) : null}
      </p>

      {host && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {customSelector ? (
            <>
              <span className="font-mono">{host}</span> uses{' '}
              <code className="font-mono break-all">{customSelector}</code>
              .{' '}
            </>
          ) : (
            'Wrong field on this site? '
          )}
          <button
            className="cursor-pointer text-amber-700 underline dark:text-amber-400"
            onClick={() =>
              void openOptions(`?host=${encodeURIComponent(host)}`)
            }
          >
            {customSelector ? 'Change' : 'Set a custom selector'}
          </button>
        </p>
      )}

      <button
        className="cursor-pointer self-start text-sm text-zinc-500 underline hover:text-zinc-800 dark:hover:text-zinc-200"
        onClick={() => void openOptions()}
      >
        Settings
      </button>
    </main>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Popup />
  </StrictMode>,
)
