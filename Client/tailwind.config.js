/** @type {import('tailwindcss').Config} */
export default {
  // 터치 기기에서 탭한 뒤 hover 색이 남지 않게 한다.
  future: { hoverOnlyWhenSupported: true },
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {},
  },
  plugins: [],
}