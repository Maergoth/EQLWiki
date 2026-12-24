// EQL-EOZ is the upstream for these browser-safe modules. Both applications
// execute the original sources. Never pull a branch tip during a normal build.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const modules = [
  'viewer-archive-budget.js', 'viewer-archive-header.js', 'viewer-worker-memory.js',
  'viewer-gltf-images.js', 'viewer-terrain-indices.js', 'viewer-zone-cache.js',
  'zone-load-guard.js', 'collision-geometry.js', 'navigation-policy.js',
  'route-validation.js', 'established-route-guard.js', 'route-guidance.js',
  'drop-certification.js', 'recast-route-client.js', 'recast-route-engine.js',
  'workers/recast-route.worker.entry.js'
];
const lockFile = new URL('./shared-source.json', import.meta.url);
const repository = 'Maergoth/EQL-EOZ';

async function readSource(commit, path) {
  const repo = process.env.EQL_EOZ_SOURCE;
  if (repo) return execFileSync('git', ['-C', repo, 'show', commit + ':' + path], { windowsHide: true });
  const response = await fetch('https://raw.githubusercontent.com/' + repository + '/' + commit + '/' + path,
    { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw Error('Unable to fetch ' + path + ' (' + response.status + '). Set EQL_EOZ_SOURCE to a local git checkout.');
  return Buffer.from(await response.arrayBuffer());
}

export async function sharedSource(update = false, revision) {
  const lock = JSON.parse(await readFile(lockFile, 'utf8'));
  const commit = update ? revision : lock.commit;
  if (!/^[a-f0-9]{40}$/.test(commit)) throw Error('Supply a reviewed full EQL-EOZ commit SHA.');
  const root = resolve('node_modules/.cache/eql-viewer', commit);
  const paths = ['LICENSE', ...modules.map(name => 'app/' + name)];
  // Hash every input, including cached files. An incomplete cache is safe to retry.
  const files = await Promise.all(paths.map(async path => {
    if (!update && !process.env.EQL_EOZ_SOURCE) {
      try { return await readFile(resolve(root, path)); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
    return readSource(commit, path);
  }));
  const hash = createHash('sha256');
  files.forEach((data, i) => hash.update(paths[i] + '\0' + data.length + '\0').update(data));
  const sha256 = hash.digest('hex');
  if (!update && sha256 !== lock.sha256) throw Error('Shared viewer inputs differ from the lock. Retry with a clean npm ci.');
  const license = await readFile('../LICENSES/Eye-of-Zomm-MIT.txt', 'utf8');
  if (license.replaceAll('\r\n', '\n') !== files[0].toString().replaceAll('\r\n', '\n')) {
    throw Error('Review the updated Eye of Zomm license before importing.');
  }
  for (const [index, path] of paths.entries()) {
    const target = resolve(root, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, files[index]);
  }
  if (update) await writeFile(lockFile, JSON.stringify({ repository, commit, sha256 }, null, 2) + '\n');
  return resolve(root, 'app');
}
