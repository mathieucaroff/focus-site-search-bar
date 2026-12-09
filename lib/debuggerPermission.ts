import browser from 'webextension-polyfill'
import type { Browser } from 'wxt/browser'

/**
 * Chrome only: the optional "debugger" permission lets the extension move
 * keyboard focus from the address bar into the page (Page.bringToFront).
 */
export const supportsDebuggerFocus = !import.meta.env.FIREFOX

const permission = {
  permissions: ['debugger'],
} as Browser.permissions.Permissions

export async function hasDebuggerPermission(): Promise<boolean> {
  if (!supportsDebuggerFocus) return false
  return browser.permissions.contains(permission)
}

/** Must be called from a user gesture (a click in an extension page). */
export async function requestDebuggerPermission(): Promise<boolean> {
  return browser.permissions.request(permission)
}

export async function removeDebuggerPermission(): Promise<boolean> {
  return browser.permissions.remove(permission)
}

/** The raw Chrome API: the polyfill does not wrap `debugger`. */
export function chromeDebugger(): typeof browser.debugger {
  return (globalThis as unknown as { chrome: typeof browser }).chrome.debugger
}
