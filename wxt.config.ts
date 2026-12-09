import { defineConfig } from 'wxt'
import tailwindcss from '@tailwindcss/vite'
import packageInfo from './package.json' with { type: 'json' }
import { DEFAULT_SHORTCUT, FOCUS_COMMAND } from './lib/messages'

export default defineConfig({
  srcDir: '.',
  modules: ['@wxt-dev/module-react', '@wxt-dev/webextension-polyfill'],
  vite: () => ({
    plugins: [tailwindcss()],
  }),
  manifest: ({ browser }) => ({
    // Firefox (AMO) caps the name at 45 characters
    name: 'Focus site search bar',
    short_name: 'Focus-S',
    description:
      'Focuses the search bar of the currently open tab of the current window',
    version: packageInfo.version,
    // activeTab is granted when the shortcut is pressed or the popup opened, so
    // the extension never needs access to every site.
    permissions: ['storage', 'activeTab', 'scripting'],
    // Chrome gives no other way to move keyboard focus from the address bar to
    // the page than the debugger's Page.bringToFront. Opt-in, from the settings.
    ...(browser === 'firefox' ? {} : { optional_permissions: ['debugger'] }),
    commands: {
      [FOCUS_COMMAND]: {
        suggested_key: { default: DEFAULT_SHORTCUT },
        description: "Focus the site's search bar",
      },
    },
    icons: {
      '16': 'icon/icon-16x16.png',
      '32': 'icon/icon-32x32.png',
      '48': 'icon/icon-48x48.png',
      '128': 'icon/icon-128x128.png',
      '180': 'icon/icon-180x180.png',
      '192': 'icon/icon-192x192.png',
      '512': 'icon/icon-512x512.png',
      '1024': 'icon/icon-1024x1024.png',
    },
    browser_specific_settings: {
      gecko: {
        // The ID AMO assigned to the listing: updates must keep it
        id: '{3b9433e1-b198-435b-8e0a-887ccb7c41c8}',
        strict_min_version: '102.0',
        // Firefox's built-in data consent: the extension collects nothing
        data_collection_permissions: { required: ['none'] },
      },
      gecko_android: {
        strict_min_version: '113.0',
      },
    },
  }),
})
