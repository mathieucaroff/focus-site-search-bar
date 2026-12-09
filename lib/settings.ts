import browser from 'webextension-polyfill'
import { z } from 'zod'

export const siteSelectorSchema = z.object({
  /** A hostname such as `github.com`, or `*.example.com` for all subdomains. */
  host: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^(\*\.)?[a-z0-9.-]+(:\d+)?$/,
      'Use a hostname like github.com or *.example.com',
    ),
  selector: z.string().trim().min(1, 'Enter a CSS selector'),
})

export const settingsSchema = z.object({
  siteSelectors: z.array(siteSelectorSchema).default([]),
  selectText: z.boolean().default(true),
  openHiddenSearch: z.boolean().default(true),
  flash: z.boolean().default(true),
})

export type SiteSelector = z.infer<typeof siteSelectorSchema>
export type Settings = z.infer<typeof settingsSchema>

const STORAGE_KEY = 'settings'

export const defaultSettings: Settings = settingsSchema.parse({})

export async function loadSettings(): Promise<Settings> {
  const stored = await browser.storage.sync.get(STORAGE_KEY)
  const parsed = settingsSchema.safeParse(stored[STORAGE_KEY] ?? {})
  return parsed.success ? parsed.data : defaultSettings
}

export async function saveSettings(settings: Settings): Promise<void> {
  await browser.storage.sync.set({
    [STORAGE_KEY]: settingsSchema.parse(settings),
  })
}

export function onSettingsChanged(
  callback: (settings: Settings) => void,
): () => void {
  const listener = (
    changes: Record<string, { newValue?: unknown }>,
    area: string,
  ) => {
    if (area !== 'sync' || !(STORAGE_KEY in changes)) return
    const parsed = settingsSchema.safeParse(
      changes[STORAGE_KEY]?.newValue ?? {},
    )
    callback(parsed.success ? parsed.data : defaultSettings)
  }
  browser.storage.onChanged.addListener(listener)
  return () => browser.storage.onChanged.removeListener(listener)
}

/** Whether `hostname` matches `pattern` (exact, or `*.example.com` suffix). */
export function hostMatches(pattern: string, hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^www\./, '')
  const target = pattern.toLowerCase().replace(/^www\./, '')
  if (target.startsWith('*.')) {
    const base = target.slice(2)
    return host === base || host.endsWith(`.${base}`)
  }
  return host === target
}

/** The user's CSS selector for this page's host, if any. The most specific pattern wins. */
export function resolveSelector(
  url: string | undefined,
  settings: Settings,
): string | null {
  if (!url) return null
  let host: string
  try {
    host = new URL(url).host
  } catch {
    return null
  }
  const matches = settings.siteSelectors.filter((rule) =>
    hostMatches(rule.host, host),
  )
  matches.sort((a, b) => b.host.length - a.host.length)
  return matches[0]?.selector ?? null
}
