import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { sharedSource } from './shared-source.mjs';

const shared = await sharedSource(process.argv[2] === '--update', process.argv[3]);
const dist = resolve('../resources/dist');

// Apply checked changes to the locked decoder in memory. npm ci leaves the
// upstream sources intact and a moved integration point must fail the build.
function change(text, from, to) {
  if (text.split(from).length !== 2) throw Error('Review the sage-core integration at ' + from);
  return text.replace(from, to);
}
const decoder = {
  name: 'local-sage-adapter',
  setup(builder) {
    builder.onLoad({ filter: /[\\/]sage-core[\\/]lib[\\/].*\.js$/ }, async ({ path }) => {
      const name = path.replaceAll('\\', '/').split('/sage-core/lib/').pop();
      if (['util/fileHandler.js', 's3d/s3d-decoder.js', 'eqg/gltf-export/v3.js'].includes(name)) {
        return { contents: await readFile('overrides/sage-core/lib/' + name, 'utf8') };
      }
      if (name === 'eqg/gltf-export/v4.js') {
        const contents = change(await readFile(path, 'utf8'), 'const [name, mod] of Object.entries(this.models)',
          'const [name, mod] of viewerPlacedEqgModelEntries(this.models, this.zone.terrain.placeableGroups, { integratedTerrain: false, modelNameFallback: true })');
        return { contents: "import { viewerPlacedEqgModelEntries } from '@eoz/viewer-worker-memory.js';\n" + contents };
      }
      if (name === 'eqg/eqg-decoder.js') {
        return { contents: change(await readFile(path, 'utf8'), "writeEQFile('textures', fileName\n", "await writeEQFile('textures', fileName\n") };
      }
      if (name === 'pfs/pfs.js') {
        const contents = change(await readFile(path, 'utf8'), 'inflate(tempBuffer)',
          'viewerInflatePfsBlock(tempBuffer, inflateLength, { Inflate })');
        return { contents: "import { Inflate } from 'pako';\nimport { viewerInflatePfsBlock } from '@eoz/viewer-archive-budget.js';\n" + contents };
      }
    });
  }
};

async function bundle(entry, file, options = {}) {
  await build({
    entryPoints: [entry], outfile: resolve(dist, file), alias: { '@eoz': shared },
    platform: 'browser', bundle: true, minify: true, format: 'iife', target: 'es2020',
    legalComments: 'eof', logLevel: 'info', ...options
  });
}
await bundle('src/viewer.js', 'ZoneViewerApp.js', { format: 'esm' });
await bundle('src/parser-worker.js', 'zone-parser.worker.js', {
  plugins: [decoder], external: ['node:fs', 'node:path'],
  define: { 'import.meta.env.DEV': 'false', 'import.meta.env.VITE_LOCAL_DEV': '"false"' }
});
await bundle('src/navigation-worker.js', 'navigation.worker.js');
await bundle(resolve(shared, 'workers/recast-route.worker.entry.js'), 'recast-route.worker.js',
  { format: 'esm', target: 'es2022' });
