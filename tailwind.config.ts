import type { Config } from 'tailwindcss'

const config: Config = {
  content: [
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './hooks/**/*.{ts,tsx}',
    './lib/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        display: ['var(--font-display)', 'ui-serif', 'Georgia', 'serif'],
        sans: ['var(--font-sans)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'ui-monospace', 'monospace'],
      },
      colors: {
        canvas: 'var(--canvas)',
        paper: 'var(--paper)',
        'paper-raised': 'var(--paper-raised)',
        hairline: 'var(--hairline)',
        edge: 'var(--edge)',
        ink: 'var(--ink)',
        'ink-dim': 'var(--ink-dim)',
        'ink-soft': 'var(--ink-soft)',
        muted: 'var(--muted)',
        accent: 'var(--accent)',
        'accent-soft': 'var(--accent-soft)',
        go: 'var(--go)',
        pivot: 'var(--pivot)',
        kill: 'var(--kill)',
      },
      letterSpacing: {
        widest: '0.22em',
      },
    },
  },
  plugins: [],
}

export default config
