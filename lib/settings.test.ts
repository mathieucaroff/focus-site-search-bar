import { describe, expect, mock, test } from 'bun:test'

// The polyfill refuses to load outside of an extension.
mock.module('webextension-polyfill', () => ({ default: {} }))
const { defaultSettings, hostMatches, resolveSelector, siteSelectorSchema } =
  await import('./settings')

describe('hostMatches', () => {
  test('exact host, ignoring www.', () => {
    expect(hostMatches('github.com', 'github.com')).toBe(true)
    expect(hostMatches('github.com', 'www.github.com')).toBe(true)
    expect(hostMatches('github.com', 'gist.github.com')).toBe(false)
  })

  test('wildcard subdomains include the base domain', () => {
    expect(hostMatches('*.example.com', 'example.com')).toBe(true)
    expect(hostMatches('*.example.com', 'a.b.example.com')).toBe(true)
    expect(hostMatches('*.example.com', 'badexample.com')).toBe(false)
  })
})

describe('resolveSelector', () => {
  const settings = {
    ...defaultSettings,
    siteSelectors: [
      { host: '*.example.com', selector: '#wide' },
      { host: 'docs.example.com', selector: '#docs' },
      { host: 'localhost:3000', selector: '#local' },
    ],
  }

  test('the most specific rule wins', () => {
    expect(resolveSelector('https://docs.example.com/a', settings)).toBe(
      '#docs',
    )
    expect(resolveSelector('https://shop.example.com/', settings)).toBe('#wide')
  })

  test('ports are part of the host', () => {
    expect(resolveSelector('http://localhost:3000/', settings)).toBe('#local')
    expect(resolveSelector('http://localhost:4000/', settings)).toBeNull()
  })

  test('no URL or an invalid URL gives no selector', () => {
    expect(resolveSelector(undefined, settings)).toBeNull()
    expect(resolveSelector('not a url', settings)).toBeNull()
  })
})

describe('siteSelectorSchema', () => {
  test('normalizes and validates hosts', () => {
    expect(
      siteSelectorSchema.parse({ host: ' GitHub.com ', selector: ' #q ' }),
    ).toEqual({
      host: 'github.com',
      selector: '#q',
    })
    expect(
      siteSelectorSchema.safeParse({
        host: 'https://github.com',
        selector: '#q',
      }).success,
    ).toBe(false)
    expect(
      siteSelectorSchema.safeParse({ host: 'github.com', selector: ' ' })
        .success,
    ).toBe(false)
  })
})
