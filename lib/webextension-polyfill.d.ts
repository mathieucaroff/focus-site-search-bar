// webextension-polyfill ships without types. WXT aliases `wxt/browser` to this
// polyfill, so its promise-based Chrome typings describe it well.
declare module 'webextension-polyfill' {
  const browser: typeof import('wxt/browser').browser
  export default browser
}
