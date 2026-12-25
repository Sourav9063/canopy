import { build } from 'esbuild'
const here = new URL('.', import.meta.url).pathname
await build({
  entryPoints: [here + 'src/register.js'], outfile: here + 'plugin/hooks/register.js',
  bundle: true, format: 'esm', platform: 'neutral', mainFields: ['module', 'main'],
  minifySyntax: true, legalComments: 'none', logLevel: 'info',
  // The Client module path must stay a literal the engine can read
  external: ['./viewer.js'],
})
await build({ entryPoints: [here + 'src/viewer.js'], outfile: here + 'plugin/hooks/viewer.js', format: 'esm' })
