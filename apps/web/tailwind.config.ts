import type { Config } from 'tailwindcss';

export default {
  content: [
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#f7f2ff',
          100: '#efe6ff',
          200: '#dbc7ff',
          300: '#c39dff',
          400: '#a86bff',
          500: '#8b3dff',
          600: '#7523f2',
          700: '#5e1bc4',
          800: '#45148f',
          900: '#2c0d5c'
        }
      }
    }
  },
  plugins: []
} satisfies Config;
