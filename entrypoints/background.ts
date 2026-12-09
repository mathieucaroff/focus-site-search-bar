import browser from 'webextension-polyfill'
import { focusSearchBar } from '@/lib/focusPipeline'
import { FOCUS_COMMAND, type Message } from '@/lib/messages'

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(({ reason }) => {
    if (reason === 'install') {
      void browser.tabs.create({
        url: browser.runtime.getURL('/onboarding.html'),
      })
    }
  })

  browser.commands.onCommand.addListener((command, tab) => {
    if (command === FOCUS_COMMAND) void focusSearchBar(tab)
  })

  // "Focus now" button of the popup.
  browser.runtime.onMessage.addListener((message: unknown) => {
    if ((message as Message | undefined)?.type !== 'focus-now') return
    // Let the popup close first, so that focus returns to the page.
    setTimeout(() => void focusSearchBar(), 150)
    return Promise.resolve(true)
  })
})
