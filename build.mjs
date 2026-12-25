import { readdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { build } from 'esbuild'

const outdir = 'plugin/hooks'
for (const file of readdirSync(outdir)) if (file.endsWith('.js')) rmSync(`${outdir}/${file}`)

// Ruby embeds C++, whose grammar alone is larger than Claude Code accepts in one file. C stands in for it.
const withoutCpp = {
  name: 'without-cpp',
  setup: (b) => b.onResolve({ filter: /^\.\/cpp\.mjs$/ }, (args) => ({ path: join(dirname(args.importer), 'c.mjs') })),
}

const shared = { bundle: true, format: 'esm', platform: 'neutral', mainFields: ['module', 'main'], legalComments: 'none', logLevel: 'warning' }
// Claude Code reads module files of up to 1 MiB, so each language is a chunk of its own
const languages = readdirSync('src/langs').map((file) => [`lang-${file.replace('.ts', '')}`, `src/langs/${file}`])
await build({ ...shared, splitting: true, outdir, chunkNames: 'chunk-[hash]', plugins: [withoutCpp], entryPoints: { register: 'src/register.ts', ...Object.fromEntries(languages) } })
await build({ ...shared, bundle: false, outdir, entryPoints: ['src/ui/viewer.ts'] })
