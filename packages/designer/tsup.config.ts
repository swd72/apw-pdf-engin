import fs from 'node:fs/promises'
import path from 'node:path'
import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  dts: true,
  clean: true,
  sourcemap: true,
  target: 'es2022',
  external: [
    'react',
    'react-dom',
    'pdfjs-dist',
    '@apw-pdf/core',
    '@apw-pdf/fonts',
    '@apw-pdf/pdf',
    '@apw-pdf/react',
    '@apw-pdf/templates',
  ],
  async onSuccess() {
    const tokens = await fs.readFile(path.resolve('src/ui/tokens.css'), 'utf8')
    const ui = await fs.readFile(path.resolve('src/ui/ui.css'), 'utf8')
    await fs.writeFile(
      path.resolve('dist/styles.css'),
      `${tokens.trimEnd()}\n\n${ui.trimStart()}`,
      'utf8',
    )
  },
})
