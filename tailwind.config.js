/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        hubspot: { DEFAULT: '#FF7A59', dark: '#e8634a' },
        wix:     { DEFAULT: '#0C6EFC', dark: '#0a5fd6' },
      },
    },
  },
  plugins: [],
};
