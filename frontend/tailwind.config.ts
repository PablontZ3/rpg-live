import type { Config } from 'tailwindcss';

// Paleta propia del proyecto (ver README de diseño): piedra oscura de mazmorra,
// pergamino envejecido para texto/paneles, ascua para HP/peligro, arcano para
// maná/magia, oro para nivel/experiencia. Nada de morado/violeta genérico.
const config: Config = {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        stone: {
          950: '#0f0e0c',
          900: '#171512',
          800: '#221f1a',
          700: '#332e26',
          600: '#4a4337',
        },
        parchment: {
          100: '#f3ead2',
          300: '#e4d4ab',
          500: '#d8c9a3',
          700: '#a89774',
        },
        ember: {
          400: '#e0574a',
          500: '#b23a2e',
          600: '#8f2c22',
          700: '#6e2219',
          900: '#3a130e',
        },
        arcane: {
          100: '#dcf3f1',
          300: '#86cfcb',
          400: '#4fb3ae',
          500: '#2e8b87',
          600: '#216665',
          700: '#1a4f4e',
          900: '#102e2d',
          950: '#0b1f1e',
        },
        gold: {
          400: '#e0bb4a',
          500: '#c9a227',
          600: '#a3831f',
          900: '#3a2f0c',
        },
      },
      fontFamily: {
        display: ['"Cinzel"', 'serif'],
        body: ['"Inter"', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
      keyframes: { hit: { '0%, 70%': { opacity: '1' }, '100%': { opacity: '0' } } },
      animation: { hit: 'hit 1.6s ease-out' },
      backgroundImage: {
        'stone-texture':
          'radial-gradient(circle at 20% 20%, rgba(216,201,163,0.05), transparent 40%), radial-gradient(circle at 80% 60%, rgba(46,139,135,0.06), transparent 45%)',
      },
    },
  },
  plugins: [],
};
export default config;
