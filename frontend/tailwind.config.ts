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
        },
        arcane: {
          400: '#4fb3ae',
          500: '#2e8b87',
          600: '#216665',
        },
        gold: {
          400: '#e0bb4a',
          500: '#c9a227',
        },
      },
      fontFamily: {
        display: ['"Cinzel"', 'serif'],
        body: ['"Inter"', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
      backgroundImage: {
        'stone-texture':
          'radial-gradient(circle at 20% 20%, rgba(216,201,163,0.05), transparent 40%), radial-gradient(circle at 80% 60%, rgba(46,139,135,0.06), transparent 45%)',
      },
    },
  },
  plugins: [],
};
export default config;
