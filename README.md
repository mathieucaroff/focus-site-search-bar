# Focus Site Search Bar

A Chrome and Firefox extension: press **Alt+Shift+↑** (Alt+Shift+Up) to put the cursor in the
search bar of the website you are on. The shortcut also works while you are in
the address bar.

The extension picks the field that looks most like a search field:
`type="search"`, a search landmark, a name like `q`, or a placeholder or label
saying "Search" (in many languages). It looks inside web components too. If the
search box is hidden behind a "Search" button or a `/` / `Ctrl+K` shortcut, it
opens it. When nothing looks like a search field, it uses the first text field
of the page.

## Settings

Open them from the toolbar button, then **Settings**.

![Settings page](screenshot/settings-chrome.png)

- **Keyboard shortcut**
  - Firefox: change it directly in the settings page.
  - Chrome and Edge: change it on `chrome://extensions/shortcuts`; the settings
    page has a button that opens it.
- **Select the text already in the field** (on by default): type to replace
  the previous search.
- **Open hidden search boxes** (on by default).
- **Highlight the focused field** (on by default): a short outline shows where
  the focus went.
- **Leave the address bar** (Chrome only, off by default). Chrome keeps your
  typing in the address bar even after the search field is focused. With this
  setting, the extension moves the focus to the page using Chrome's debugger.
  This needs the optional `debugger` permission, and Chrome shows a "started
  debugging this browser" bar for a few seconds each time it is used. Without
  it, the toolbar button shows **Esc**: press Esc to leave the address bar and
  type in the search field.
- **Per-site search fields**: when the extension picks the wrong field on a
  site, give it a CSS selector (for example `github.com` →
  `#query-builder-test`). Use `*.example.com` to include subdomains.

## Toolbar badge

| Badge | Meaning                                                                 |
| ----- | ----------------------------------------------------------------------- |
| `Esc` | The search field is focused, but the address bar kept the focus.        |
| `?`   | No search field was found on the page.                                  |
| `✕`   | Browser pages (settings, new tab, extension stores) cannot be scripted. |

## Permissions

- `activeTab` and `scripting`: run on the current tab only, and only when you
  press the shortcut or use the toolbar button. The extension has no access to
  your other tabs or sites.
- `storage`: your settings.
- `debugger` (Chrome, optional): see **Leave the address bar** above.

## Development

```sh
bun install
bunx wxt prepare  # install skips scripts (bunfig.toml)
bun run dev       # Chrome, with hot reload
bun run devf      # Firefox
bun run test      # unit tests (happy-dom)
bun run compile   # type check
bun run zip       # Chrome package; zipf for Firefox
```

## Bugs and Feature Requests

Report issues at https://github.com/mathieucaroff/focus-site-search-bar/issues

## License (JAM License)

> License is hereby granted to use this software and distribute it freely, as long as this copyright notice is retained and modifications are clearly marked.
>
> ALL WARRANTIES ARE HEREBY DISCLAIMED.
