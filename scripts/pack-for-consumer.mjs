import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '..')

const PACKAGE_DIRS = ['core', 'fonts', 'pdf', 'react', 'templates', 'designer']

const rawOutDir = process.argv.slice(2).find((arg) => arg !== '--')
if (!rawOutDir) {
  console.error('Usage: pnpm pack:consumer <outDir>')
  process.exit(1)
}

const outDir = path.resolve(process.cwd(), rawOutDir)

function runPnpm(args, cwd = repoRoot) {
  const npmExecPath = process.env.npm_execpath
  if (npmExecPath && /pnpm\.(c|m)?js$/i.test(npmExecPath)) {
    execFileSync(process.execPath, [npmExecPath, ...args], {
      cwd,
      stdio: 'inherit',
    })
    return
  }

  execFileSync('pnpm', args, {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  })
}

// 1. Build all workspace packages
runPnpm(['-r', 'build'])

// 2. Pack target packages into <outDir>
await fs.mkdir(outDir, { recursive: true })
for (const pkgDir of PACKAGE_DIRS) {
  runPnpm(
    ['pack', '--pack-destination', outDir],
    path.join(repoRoot, 'packages', pkgDir),
  )
}

// 3. Copy runtime assets (fonts, garuda placeholder, harfbuzz-subset.wasm)
const assetsDir = path.join(outDir, 'assets')
const assetsFontsDir = path.join(assetsDir, 'fonts')
await fs.mkdir(assetsFontsDir, { recursive: true })

const fontsSourceDir = path.join(repoRoot, 'packages', 'fonts', 'files')
const fontEntries = await fs.readdir(fontsSourceDir)
for (const entry of fontEntries) {
  if (entry.endsWith('.ttf')) {
    await fs.copyFile(
      path.join(fontsSourceDir, entry),
      path.join(assetsFontsDir, entry),
    )
  }
}

await fs.copyFile(
  path.join(
    repoRoot,
    'packages',
    'templates',
    'assets',
    'garuda-placeholder.png',
  ),
  path.join(assetsDir, 'garuda-placeholder.png'),
)

const requireFromPdf = createRequire(
  path.join(repoRoot, 'packages', 'pdf', 'package.json'),
)
const wasmPath = requireFromPdf.resolve('harfbuzzjs/dist/harfbuzz-subset.wasm')
await fs.copyFile(wasmPath, path.join(assetsDir, 'harfbuzz-subset.wasm'))

const outEntries = (await fs.readdir(outDir))
  .filter((f) => f.endsWith('.tgz'))
  .sort()
console.log(`\nPacked ${outEntries.length} tarballs into ${outDir}:`)
for (const tgz of outEntries) {
  console.log(`  - ${tgz}`)
}
console.log(`Copied assets into ${assetsDir}`)
