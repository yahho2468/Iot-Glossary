const token = name => `rgb(var(--${name}) / <alpha-value>)`

/** @type {import('tailwindcss').Config} */
export default {
  // 터치 기기에서 탭한 뒤 hover 색이 남지 않게 한다.
  future: { hoverOnlyWhenSupported: true },
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      // 실제 색은 index.css의 라이트·다크 변수에서 정한다.
      colors: {
        page: token('page'),
        rail: token('rail'),
        raised: token('raised'),
        hover: token('hover'),
        line: token('line'),
        field: token('field'),
        ink: token('ink'),
        soft: token('soft'),
        muted: token('muted'),
        accent: { DEFAULT: token('accent'), soft: token('accent-soft'), ink: token('accent-ink'), fill: token('accent-fill'), 'fill-hover': token('accent-fill-hover') },
        danger: { DEFAULT: token('danger'), soft: token('danger-soft'), fill: token('danger-fill'), 'fill-hover': token('danger-fill-hover') },
        success: token('success'),
      },
      fontFamily: { sans: ['"Gothic A1"', '"Malgun Gothic"', '"Apple SD Gothic Neo"', 'sans-serif'] },
      boxShadow: {
        popover: '0 8px 24px -6px rgb(var(--shadow) / 0.18), 0 2px 6px -2px rgb(var(--shadow) / 0.1)',
        dialog: '0 24px 60px -16px rgb(var(--shadow) / 0.35)',
      },
    },
  },
  plugins: [],
}
