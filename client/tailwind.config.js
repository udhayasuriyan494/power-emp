const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: token('paper'),
        surface: token('surface'),
        sunken: token('sunken'),
        ink: token('ink'),
        muted: token('muted'),
        line: token('line'),
        brand: { DEFAULT: token('brand'), strong: token('brand-strong'), soft: token('brand-soft'), on: token('brand-on') },
        present: { DEFAULT: token('present'), soft: token('present-soft') },
        half: { DEFAULT: token('half'), soft: token('half-soft') },
        absent: { DEFAULT: token('absent'), soft: token('absent-soft') },
      },
      fontFamily: {
        display: ['ui-serif', '"Iowan Old Style"', '"Palatino Linotype"', 'Georgia', 'serif'],
        sans: ['ui-sans-serif', 'system-ui', '"Segoe UI"', 'Roboto', '"Helvetica Neue"', 'Arial', 'sans-serif'],
      },
      borderRadius: { xl: '0.875rem', '2xl': '1.25rem' },
      boxShadow: {
        card: '0 1px 0 rgb(var(--ink) / 0.04), 0 8px 24px -12px rgb(var(--ink) / 0.14)',
        pop: '0 24px 60px -20px rgb(var(--ink) / 0.35)',
      },
      transitionTimingFunction: { out: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    },
  },
  plugins: [],
};
