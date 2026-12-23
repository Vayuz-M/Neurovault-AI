/** @type {import('tailwindcss').Config} */
import typography from '@tailwindcss/typography'

// Colors live in src/index.css as variables, one set for light and one for dark
const token = name => `rgb(var(--${name}) / <alpha-value>)`

export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        page: token('page'),
        card: token('card'),
        ink: token('ink'),
        muted: token('muted'),
        line: token('line'),
        edge: token('edge'),
        main: token('main'),
        'on-main': token('on-main'),
        soft: token('soft'),
        mark: token('mark'),
        'on-mark': token('on-mark'),
        bad: token('bad'),
        'bad-soft': token('bad-soft'),
      },
      fontFamily: {
        sans: ['"Atkinson Hyperlegible Next"', 'Verdana', 'system-ui', 'sans-serif'],
      },
      typography: {
        DEFAULT: {
          css: {
            '--tw-prose-body': 'rgb(var(--ink))',
            '--tw-prose-headings': 'rgb(var(--ink))',
            '--tw-prose-bold': 'rgb(var(--ink))',
            '--tw-prose-links': 'rgb(var(--main))',
            '--tw-prose-bullets': 'rgb(var(--main))',
            '--tw-prose-counters': 'rgb(var(--muted))',
            '--tw-prose-quotes': 'rgb(var(--ink))',
            '--tw-prose-quote-borders': 'rgb(var(--main))',
            '--tw-prose-code': 'rgb(var(--ink))',
            '--tw-prose-pre-bg': 'rgb(var(--soft))',
            '--tw-prose-pre-code': 'rgb(var(--ink))',
            '--tw-prose-hr': 'rgb(var(--line))',
            '--tw-prose-th-borders': 'rgb(var(--edge))',
            '--tw-prose-td-borders': 'rgb(var(--line))',
            maxWidth: '68ch',
            table: { display: 'block', overflowX: 'auto' },
          },
        },
      },
    },
  },
  plugins: [typography],
}
