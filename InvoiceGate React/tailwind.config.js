/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Pure neutral dark palette (no blue/navy tint)
        canvas: {
          light: '#F7F7F5',
          dark: '#121212',
        },
        sidebar: {
          light: '#FFFFFF',
          dark: '#181818',
        },
        surface: {
          light: '#FFFFFF',
          dark: '#1E1E1E',
        },
        elevated: {
          light: '#F2F2EE',
          dark: '#252525',
        },
        borderc: {
          light: '#E5E5E0',
          dark: '#333333',
        },
        ink: {
          light: '#171717',
          mutedLight: '#525252',
          dark: '#EAEAEA',
          mutedDark: '#A1A1AA',
        },
        accent: {
          DEFAULT: '#1F6F4A',
          hover: '#195B3C',
          dark: '#3D9970',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
