export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      keyframes: {
        pop: { '0%': { transform: 'scale(1.6) translateY(-10px)', opacity: 0 }, '100%': { transform: 'scale(1)', opacity: 1 } },
        glow: { '0%,100%': { boxShadow: '0 0 0 2px rgba(250,204,21,.9)' }, '50%': { boxShadow: '0 0 14px 4px rgba(250,204,21,.6)' } },
        banner: { '0%': { transform: 'scale(.3)', opacity: 0 }, '20%': { transform: 'scale(1.15)', opacity: 1 }, '80%': { opacity: 1 }, '100%': { opacity: 0 } },
      },
      animation: { pop: 'pop .35s ease-out', glow: 'glow 1.2s ease-in-out infinite', banner: 'banner 1.4s ease-out forwards' },
    },
  },
  plugins: [],
};
