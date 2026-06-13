/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ink: {
          950: 'rgb(var(--ink-950) / <alpha-value>)',
          900: 'rgb(var(--ink-900) / <alpha-value>)',
          800: 'rgb(var(--ink-800) / <alpha-value>)',
          700: 'rgb(var(--ink-700) / <alpha-value>)',
          600: 'rgb(var(--ink-600) / <alpha-value>)'
        },
        surface: {
          DEFAULT: 'rgb(var(--surface) / <alpha-value>)',
          soft: 'rgb(var(--surface-soft) / <alpha-value>)',
          hover: 'rgb(var(--surface-hover) / <alpha-value>)'
        },
        edge: {
          DEFAULT: 'rgb(var(--edge) / <alpha-value>)',
          soft: 'rgb(var(--edge-soft) / <alpha-value>)'
        },
        ghost: {
          DEFAULT: 'rgb(var(--ghost) / <alpha-value>)',
          soft: 'rgb(var(--ghost-soft) / <alpha-value>)'
        },
        bone: {
          DEFAULT: 'rgb(var(--bone) / <alpha-value>)',
          soft: 'rgb(var(--bone-soft) / <alpha-value>)'
        },
        accent: {
          green:  '#34d399',
          red:    '#f87171',
          yellow: '#fbbf24',
          violet: '#a78bfa',
          cyan:   '#22d3ee',
          blue:   '#60a5fa'
        }
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'monospace']
      },
      boxShadow: {
        panel: '0 1px 0 0 rgba(255,255,255,.04) inset, 0 12px 24px -16px rgba(0,0,0,.4)',
        'panel-light': '0 1px 3px rgba(0,0,0,.06), 0 4px 12px rgba(0,0,0,.04)',
        glow:  '0 0 24px -6px rgba(96,165,250,.45)'
      },
      keyframes: {
        'fade-in': { from: { opacity: '0', transform: 'translateY(8px)' }, to: { opacity: '1', transform: 'translateY(0)' } },
        'slide-in': { from: { opacity: '0', transform: 'translateX(20px)' }, to: { opacity: '1', transform: 'translateX(0)' } },
        'pulse-dot': { '0%, 100%': { opacity: '1' }, '50%': { opacity: '.4' } },
        shimmer: { '0%': { transform: 'translateX(-100%)' }, '100%': { transform: 'translateX(100%)' } },
        'toast-in': { from: { opacity: '0', transform: 'translateY(16px) scale(.95)' }, to: { opacity: '1', transform: 'translateY(0) scale(1)' } }
      },
      animation: {
        'fade-in': 'fade-in .3s ease-out both',
        'slide-in': 'slide-in .3s ease-out both',
        'pulse-dot': 'pulse-dot 2s ease-in-out infinite',
        shimmer: 'shimmer 1.5s ease-in-out infinite',
        'toast-in': 'toast-in .3s ease-out both'
      }
    }
  },
  plugins: []
}
