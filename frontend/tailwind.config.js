/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        paper:   '#F7F2EA',
        paperdim:'#EFE8DC',
        ink:     '#1B1B2A',
        inkdim:  '#54546A',
        coral:   '#E0524A',
        coraldark:'#B83E37',
        teal:    '#2D8B85',
        gold:    '#D9A24B',
        violet:  '#6F5C9E',
        line:    '#DCD3C4',
      },
      fontFamily: {
        display: ['"Fraunces"', 'serif'],
        body:    ['"Inter"', 'sans-serif'],
        mono:    ['"IBM Plex Mono"', 'monospace'],
      },
      keyframes: {
        drift: {
          '0%':   { transform: 'translateX(0)' },
          '100%': { transform: 'translateX(-50%)' },
        },
        driftReverse: {
          '0%':   { transform: 'translateX(-50%)' },
          '100%': { transform: 'translateX(0)' },
        },
        fadeUp: {
          '0%':   { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        pulseGlow: {
          '0%, 100%': { opacity: '0.4' },
          '50%':      { opacity: '1' },
        },
      },
      animation: {
        drift: 'drift 90s linear infinite',
        driftSlow: 'drift 140s linear infinite',
        driftReverse: 'driftReverse 110s linear infinite',
        fadeUp: 'fadeUp 0.5s ease-out forwards',
        pulseGlow: 'pulseGlow 2.4s ease-in-out infinite',
      },
    },
  },
  plugins: [],
}