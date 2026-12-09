/** Name of the keyboard command declared in the manifest. */
export const FOCUS_COMMAND = 'focus-search-bar'

/**
 * Not Alt+Shift+<letter>: on Windows, Firefox gives those to its menu bar
 * access keys (Alt+Shift+F opens the File menu) instead of the extension.
 */
export const DEFAULT_SHORTCUT = 'Alt+Shift+Up'

export type Message = { type: 'focus-now' }
