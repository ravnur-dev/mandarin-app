export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'media', // automatic dark mode via prefers-color-scheme
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        chinese: ['Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
