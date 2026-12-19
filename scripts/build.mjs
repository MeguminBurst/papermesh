import { build } from 'esbuild'
import { readFileSync as read, writeFileSync as write, mkdirSync as dir } from 'node:fs'
dir('dist', { recursive: true })
const js = (
  await build({
    entryPoints: ['src/app.ts'],
    write: false,
    format: 'iife',
    bundle: true,
    minify: true,
    charset: 'utf8',
    target: 'es2022',
  })
).outputFiles[0].text
const page = read('src/index.html', 'utf8')
  .replace('<!--css-->', () => '<style>' + read('src/styles.css', 'utf8') + '</style>')
  .replace('<!--app-->', () => '<script>' + js.replace(/<\/script/gi, '<\\/script') + '</script>')
write('dist/PaperMesh.html', page)
