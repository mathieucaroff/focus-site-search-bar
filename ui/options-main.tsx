import { StrictMode, useEffect, useState, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import browser from 'webextension-polyfill'
import {
  defaultSettings,
  loadSettings,
  onSettingsChanged,
  saveSettings,
  siteSelectorSchema,
  type Settings,
} from '@/lib/settings'
import {
  hasDebuggerPermission,
  removeDebuggerPermission,
  requestDebuggerPermission,
  supportsDebuggerFocus,
} from '@/lib/debuggerPermission'
import { Button, Keys, Logo } from './components'
import {
  canEditShortcut,
  openShortcutSettings,
  resetShortcut,
  setShortcut,
  shortcutFromEvent,
  useShortcut,
} from './shortcut'
import './style.css'

function Section({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <section className="rounded-xl border border-zinc-200 p-5 dark:border-zinc-700">
      <h2 className="mb-3 text-lg font-semibold">{title}</h2>
      {children}
    </section>
  )
}

function ShortcutSection() {
  const [shortcut, refresh] = useShortcut()
  const [recording, setRecording] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!recording) return
    const onKeyDown = async (event: KeyboardEvent) => {
      event.preventDefault()
      event.stopPropagation()
      if (event.key === 'Escape') {
        setRecording(false)
        setMessage(null)
        return
      }
      if (['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) return
      const parsed = shortcutFromEvent(event)
      if ('error' in parsed) {
        setMessage(parsed.error)
        return
      }
      try {
        await setShortcut(parsed.shortcut)
        setMessage(null)
        setRecording(false)
        await refresh()
      } catch (error) {
        setMessage(
          `${parsed.shortcut} cannot be used: ${(error as Error).message}`,
        )
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [recording, refresh])

  return (
    <Section title="Keyboard shortcut">
      <div className="flex flex-wrap items-center gap-3">
        {recording ? (
          <span className="rounded-md bg-amber-100 px-3 py-1.5 text-sm font-medium text-amber-900 dark:bg-amber-900/40 dark:text-amber-100">
            Press the new shortcut… (Esc to cancel)
          </span>
        ) : shortcut ? (
          <Keys shortcut={shortcut} />
        ) : shortcut === '' ? (
          <span className="text-sm font-medium text-red-600 dark:text-red-400">
            No shortcut set. Another extension or the browser may already use
            the default.
          </span>
        ) : null}
        <div className="ml-auto flex gap-2">
          {canEditShortcut ? (
            <>
              <Button
                variant="primary"
                onClick={() => setRecording(true)}
                disabled={recording}
              >
                Change
              </Button>
              <Button
                onClick={async () => {
                  await resetShortcut()
                  await refresh()
                }}
              >
                Reset
              </Button>
            </>
          ) : (
            <Button
              variant="primary"
              onClick={() => void openShortcutSettings()}
            >
              Change in browser settings
            </Button>
          )}
        </div>
      </div>
      {message && (
        <p className="mt-2 text-sm text-red-600 dark:text-red-400">{message}</p>
      )}
      <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-400">
        The shortcut works anywhere in the browser window, including in the
        address bar.
        {!canEditShortcut &&
          ' Chrome only lets you change extension shortcuts on its own page: look for "Focus site search bar".'}
      </p>
    </Section>
  )
}

function Toggle({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  description: string
}) {
  return (
    <label className="flex cursor-pointer gap-3 py-2">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-1 size-4 accent-amber-500"
      />
      <span>
        <span className="block font-medium">{label}</span>
        <span className="block text-sm text-zinc-600 dark:text-zinc-400">
          {description}
        </span>
      </span>
    </label>
  )
}

function LeaveAddressBarToggle() {
  const [granted, setGranted] = useState(false)

  useEffect(() => {
    const refresh = () => void hasDebuggerPermission().then(setGranted)
    refresh()
    browser.permissions.onAdded.addListener(refresh)
    browser.permissions.onRemoved.addListener(refresh)
    return () => {
      browser.permissions.onAdded.removeListener(refresh)
      browser.permissions.onRemoved.removeListener(refresh)
    }
  }, [])

  return (
    <Toggle
      label="Leave the address bar"
      description={
        'Chrome keeps your typing in the address bar even once the search field is focused, ' +
        'so without this you need to press Esc first. With it, the extension moves the focus ' +
        'into the page through Chrome’s debugger, which shows a “started debugging this ' +
        'browser” bar for a few seconds. Needs the “debugger” permission; the extension only ' +
        'uses it for this, and only when the address bar has the focus.'
      }
      checked={granted}
      onChange={async (checked) => {
        setGranted(
          checked
            ? await requestDebuggerPermission()
            : !(await removeDebuggerPermission()),
        )
      }}
    />
  )
}

function isValidSelector(selector: string): boolean {
  try {
    document.createDocumentFragment().querySelector(selector)
    return true
  } catch {
    return false
  }
}

function SiteSelectors({
  settings,
  update,
}: {
  settings: Settings
  update: (settings: Settings) => void
}) {
  const initialHost = new URLSearchParams(location.search).get('host') ?? ''
  const [host, setHost] = useState(initialHost)
  const [selector, setSelector] = useState('')
  const [error, setError] = useState<string | null>(null)

  const add = (event: FormEvent) => {
    event.preventDefault()
    const parsed = siteSelectorSchema.safeParse({ host, selector })
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Invalid rule')
      return
    }
    if (!isValidSelector(parsed.data.selector)) {
      setError(`"${parsed.data.selector}" is not a valid CSS selector`)
      return
    }
    const others = settings.siteSelectors.filter(
      (rule) => rule.host !== parsed.data.host,
    )
    update({ ...settings, siteSelectors: [...others, parsed.data] })
    setHost('')
    setSelector('')
    setError(null)
  }

  const inputClass =
    'rounded-md border border-zinc-300 bg-white px-2 py-1.5 font-mono text-sm dark:border-zinc-600 dark:bg-zinc-800'

  return (
    <Section title="Per-site search fields">
      <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-400">
        When the extension picks the wrong field on a site, give it a CSS
        selector. Use <code className="font-mono">*.example.com</code> to
        include subdomains.
      </p>
      {settings.siteSelectors.length > 0 && (
        <table className="mb-4 w-full text-sm">
          <thead>
            <tr className="text-left text-zinc-500">
              <th className="pb-1 font-medium">Site</th>
              <th className="pb-1 font-medium">Selector</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {settings.siteSelectors.map((rule) => (
              <tr
                key={rule.host}
                className="border-t border-zinc-200 dark:border-zinc-700"
              >
                <td className="py-1.5 pr-3 font-mono">{rule.host}</td>
                <td className="py-1.5 pr-3 font-mono break-all">
                  {rule.selector}
                </td>
                <td className="py-1.5 text-right">
                  <Button
                    variant="danger"
                    onClick={() =>
                      update({
                        ...settings,
                        siteSelectors: settings.siteSelectors.filter(
                          (r) => r !== rule,
                        ),
                      })
                    }
                  >
                    Remove
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <form onSubmit={add} className="flex flex-wrap gap-2">
        <input
          className={`${inputClass} w-44`}
          placeholder="github.com"
          value={host}
          onChange={(event) => setHost(event.target.value)}
          aria-label="Site"
        />
        <input
          className={`${inputClass} min-w-48 flex-1`}
          placeholder="input#query-builder-test"
          value={selector}
          onChange={(event) => setSelector(event.target.value)}
          aria-label="CSS selector"
          autoFocus={initialHost !== ''}
        />
        <Button type="submit" variant="primary">
          Add
        </Button>
      </form>
      {error && (
        <p className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p>
      )}
    </Section>
  )
}

function Options() {
  const [settings, setSettings] = useState<Settings | null>(null)

  useEffect(() => {
    void loadSettings().then(setSettings)
    return onSettingsChanged(setSettings)
  }, [])

  const update = (next: Settings) => {
    setSettings(next)
    void saveSettings(next)
  }

  const current = settings ?? defaultSettings

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-5 px-5 py-8">
      <header className="flex items-center gap-3">
        <Logo className="size-10" />
        <h1 className="text-2xl font-bold">Focus site search bar</h1>
      </header>
      <ShortcutSection />
      <Section title="Behaviour">
        <Toggle
          label="Select the text already in the field"
          description="So you can type a new search right away, like Ctrl+L does in the address bar."
          checked={current.selectText}
          onChange={(selectText) => update({ ...current, selectText })}
        />
        <Toggle
          label="Open hidden search boxes"
          description='When no field is visible, click the site’s "Search" button or press "/" for it.'
          checked={current.openHiddenSearch}
          onChange={(openHiddenSearch) =>
            update({ ...current, openHiddenSearch })
          }
        />
        <Toggle
          label="Highlight the focused field"
          description="Outline the field briefly so you can see where the focus went."
          checked={current.flash}
          onChange={(flash) => update({ ...current, flash })}
        />
        {supportsDebuggerFocus && <LeaveAddressBarToggle />}
      </Section>
      {settings && <SiteSelectors settings={settings} update={update} />}
    </main>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Options />
  </StrictMode>,
)
