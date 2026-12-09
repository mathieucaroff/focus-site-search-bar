import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import browser from 'webextension-polyfill'
import {
  hasDebuggerPermission,
  requestDebuggerPermission,
  supportsDebuggerFocus,
} from '@/lib/debuggerPermission'
import { DEFAULT_SHORTCUT } from '@/lib/messages'
import { Button, Keys, Logo } from './components'
import { canEditShortcut, openShortcutSettings, useShortcut } from './shortcut'
import './style.css'

/** Chrome only: offer the debugger permission that lets the shortcut leave the address bar. */
function AddressBarCard() {
  const [granted, setGranted] = useState<boolean | null>(null)
  useEffect(() => void hasDebuggerPermission().then(setGranted), [])
  if (granted === null) return null

  return (
    <section className="rounded-xl border border-zinc-200 p-5 text-left dark:border-zinc-700">
      <h2 className="mb-2 font-semibold">
        Using the shortcut from the address bar
      </h2>
      {granted ? (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Enabled: the shortcut moves your typing from the address bar to the
          page.
        </p>
      ) : (
        <>
          <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-400">
            Chrome keeps your typing in the address bar even after the search
            field is focused, so you would have to press Esc first. The
            extension can move the focus to the page through Chrome’s debugger:
            Chrome then shows a “started debugging this browser” bar for a few
            seconds. This needs the “debugger” permission, used only for this.
          </p>
          <Button
            variant="primary"
            onClick={async () => setGranted(await requestDebuggerPermission())}
          >
            Enable
          </Button>
        </>
      )}
    </section>
  )
}

function Onboarding() {
  const [shortcut] = useShortcut()

  return (
    <main className="mx-auto flex max-w-xl flex-col items-center gap-6 px-5 py-16 text-center">
      <Logo className="size-20" />
      <h1 className="text-3xl font-bold">Focus site search bar is ready</h1>

      {shortcut ? (
        <>
          <p className="text-lg text-zinc-600 dark:text-zinc-400">
            On any website, press
          </p>
          <Keys shortcut={shortcut} size="lg" />
          <p className="text-lg text-zinc-600 dark:text-zinc-400">
            to jump to its search bar, even while you are in the address bar.
          </p>
        </>
      ) : shortcut === '' ? (
        <p className="text-lg text-red-600 dark:text-red-400">
          The default shortcut ({DEFAULT_SHORTCUT}) is already used by another
          extension. Choose another one below.
        </p>
      ) : null}

      <div className="flex flex-wrap justify-center gap-3">
        <Button
          variant="primary"
          onClick={() =>
            canEditShortcut
              ? void browser.runtime.openOptionsPage()
              : void openShortcutSettings()
          }
        >
          Change the shortcut
        </Button>
        <Button onClick={() => void browser.runtime.openOptionsPage()}>
          Settings
        </Button>
      </div>

      {supportsDebuggerFocus && <AddressBarCard />}

      <p className="text-sm text-zinc-500">
        Browser pages (settings, new tab, extension stores) cannot be scripted
        by extensions, so the shortcut does nothing there.
      </p>
    </main>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Onboarding />
  </StrictMode>,
)
