/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#25231f',
        muted: '#77736b',
        cream: '#fffaf0',
        mango: '#ffc629',
        tangerine: '#f47721',
        leaf: '#25835a'
      },
      boxShadow: {
        card: '0 12px 32px rgba(58, 45, 17, 0.07)'
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif']
      }
    }
  },
  plugins: []
};
