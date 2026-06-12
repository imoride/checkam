/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // CheckAm "classic" dark — close to the CyberSecure mockup vibe.
        ink:     { 950: '#080c16', 900: '#0b0f1a', 800: '#131826', 700: '#1a2032', 600: '#1f2737' },
        surface: { DEFAULT: '#131826', soft: '#181f30', hover: '#1d2436' },
        edge:    { DEFAULT: '#1f2737', soft: '#262f43' },
        ghost:   { DEFAULT: '#8a93a6', soft: '#5e6678' },
        bone:    { DEFAULT: '#e6edf6', soft: '#c4cbd9' },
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
        glow:  '0 0 24px -6px rgba(96,165,250,.45)'
      }
    }
  },
  plugins: []
}
