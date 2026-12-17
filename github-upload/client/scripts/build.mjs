import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { rollup } from 'rollup';
import resolve from '@rollup/plugin-node-resolve';
import commonjs from '@rollup/plugin-commonjs';
import replace from '@rollup/plugin-replace';
import { transform as sucraseTransform } from 'sucrase';
import { minify } from 'terser';
import postcss from 'postcss';
import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';
import tailwindConfig from '../tailwind.config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const distDir = path.join(root, 'dist');
const assetsDir = path.join(distDir, 'assets');

fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(assetsDir, { recursive: true });

// 1. Build Tailwind CSS (pure JS)
const cssPath = path.join(root, 'src', 'index.css');
const rawCss = fs.readFileSync(cssPath, 'utf8');
const cssResult = await postcss([
  tailwindcss({ ...tailwindConfig, content: [path.join(root, 'index.html'), path.join(root, 'src/**/*.{js,jsx}')] }),
  autoprefixer(),
]).process(rawCss, { from: cssPath });

const cssHash = crypto.createHash('sha256').update(cssResult.css).digest('hex').slice(0, 8);
const cssFile = `index-${cssHash}.css`;
fs.writeFileSync(path.join(assetsDir, cssFile), cssResult.css);

// 2. Bundle React + JSX (pure JS Rollup 2 + Sucrase)
const jsxPlugin = {
  name: 'pure-jsx-css',
  load(id) {
    if (id.endsWith('.css')) return '';
    return null;
  },
  transform(code, id) {
    if (id.includes('node_modules')) return null;
    if (id.endsWith('.jsx') || id.endsWith('.js')) {
      const out = sucraseTransform(code, {
        transforms: ['jsx'],
        jsxRuntime: 'automatic',
        production: true,
        filePath: id,
      });
      return { code: out.code, map: null };
    }
    return null;
  },
};

const bundle = await rollup({
  input: path.join(root, 'src', 'main.jsx'),
  plugins: [
    replace({
      preventAssignment: true,
      values: {
        'process.env.NODE_ENV': JSON.stringify('production'),
        'import.meta.env.VITE_SERVER_URL': JSON.stringify(process.env.VITE_SERVER_URL || ''),
        'import.meta.env.VITE_TRANSPORT': JSON.stringify(process.env.VITE_TRANSPORT || 'p2p'),
      },
    }),
    jsxPlugin,
    resolve({ browser: true, extensions: ['.mjs', '.js', '.jsx', '.json'] }),
    commonjs(),
  ],
  onwarn(warning, warn) {
    if (warning.code === 'THIS_IS_UNDEFINED' || warning.code === 'CIRCULAR_DEPENDENCY') return;
    warn(warning);
  },
});

const { output } = await bundle.generate({ format: 'es' });
await bundle.close();

const min = await minify(output[0].code, { module: true, compress: true, mangle: true });
const jsCode = min.code || output[0].code;
const jsHash = crypto.createHash('sha256').update(jsCode).digest('hex').slice(0, 8);
const jsFile = `index-${jsHash}.js`;
fs.writeFileSync(path.join(assetsDir, jsFile), jsCode);

// 3. Emit index.html (relative ./assets/ paths for GitHub Pages subpath compatibility)
const html = `<!doctype html>
<html lang="zh-Hant">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <meta name="theme-color" content="#0b3d2e" />
    <title>香港麻雀 · 四人連線</title>
    <link rel="stylesheet" href="./assets/${cssFile}" />
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="./assets/${jsFile}"></script>
  </body>
</html>
`;
fs.writeFileSync(path.join(distDir, 'index.html'), html);
fs.writeFileSync(path.join(distDir, '.nojekyll'), '');
console.log(`Built dist/assets/${cssFile} and dist/assets/${jsFile}`);
