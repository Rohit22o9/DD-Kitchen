/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          forest: '#264329',
          'forest-dark': '#182E1B',
          'forest-light': '#365D3B',
          orange: '#ED8533',
          'orange-hover': '#E07621',
          'orange-text': '#A34E0B', // orange that is readable as text on white
          'orange-light': '#FDF3EB',
          mint: '#EBF5EE',
          cream: '#FAFCF9',
          dark: '#152217',
          muted: '#55685A',
        },
        line: '#DFE7E1',
      },
      fontFamily: { sans: ['"Plus Jakarta Sans Variable"', 'system-ui', '-apple-system', '"Segoe UI"', 'sans-serif'] },
      boxShadow: { card: '0 1px 2px rgba(22, 38, 25, 0.05)', pop: '0 12px 32px -8px rgba(22, 38, 25, 0.22)' },
    },
  },
  plugins: [],
}
