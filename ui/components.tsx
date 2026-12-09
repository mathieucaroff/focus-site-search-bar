import type { ReactNode } from 'react'

const KEY_LABELS: Record<string, string> = {
  Command: '⌘',
  MacCtrl: 'Ctrl',
  Up: '↑',
  Down: '↓',
  Left: '←',
  Right: '→',
}

/** Renders "Alt+Shift+Up" (or Chrome's macOS "⌥⇧↑") as keyboard keys. */
export function Keys({
  shortcut,
  size = 'md',
}: {
  shortcut: string
  size?: 'md' | 'lg'
}) {
  const parts = shortcut.includes('+')
    ? shortcut.split('+')
    : Array.from(shortcut)
  const keyClass =
    size === 'lg'
      ? 'min-w-12 rounded-lg border-b-4 px-3 py-2 text-2xl'
      : 'min-w-7 rounded-md border-b-2 px-1.5 py-0.5 text-sm'
  return (
    <span className="inline-flex items-center gap-1 align-middle">
      {parts.map((part, index) => (
        <kbd
          key={index}
          className={`${keyClass} border border-zinc-300 bg-zinc-50 text-center font-mono font-semibold text-zinc-800 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100`}
        >
          {KEY_LABELS[part] ?? part}
        </kbd>
      ))}
    </span>
  )
}

export function Button({
  children,
  onClick,
  variant = 'secondary',
  type = 'button',
  disabled,
}: {
  children: ReactNode
  onClick?: () => void
  variant?: 'primary' | 'secondary' | 'danger'
  type?: 'button' | 'submit'
  disabled?: boolean
}) {
  const colors = {
    primary:
      'bg-amber-500 text-white hover:bg-amber-600 focus-visible:outline-amber-500',
    secondary:
      'border border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-100 focus-visible:outline-zinc-400 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700',
    danger:
      'text-red-600 hover:bg-red-50 focus-visible:outline-red-500 dark:text-red-400 dark:hover:bg-red-950',
  }[variant]
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`${colors} cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50`}
    >
      {children}
    </button>
  )
}

export function Logo({ className = 'size-8' }: { className?: string }) {
  return <img src="/icon/icon.svg" alt="" className={className} />
}
