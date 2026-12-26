import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { build } from 'esbuild';
import { Vector3 } from 'three';
import { ZoneViewer } from '../../resources/dist/ZoneViewerApp.js';
import { sharedSource } from '../shared-source.mjs';

// Load the actual browser adapter with the same locked module alias as production.
const root = await sharedSource();
const { outputFiles } = await build({
  stdin: { contents: `
    export * from './src/viewer-optimizations.js';
    export * from '@eoz/viewer-terrain-indices.js';
    export * from '@eoz/viewer-worker-memory.js';
    export * from '@eoz/viewer-archive-budget.js';
    export * from '@eoz/viewer-archive-header.js';
    export * from '@eoz/viewer-gltf-images.js';
  `, resolveDir: process.cwd() },
  alias: { '@eoz': root }, bundle: true, format: 'esm', write: false
});
const shared = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));

test('large terrain stays 32-bit and winding is preserved', () => {
  assert.ok(shared.viewerTerrainIndices([0, 1, 65535]) instanceof Uint16Array);
  assert.deepEqual(shared.viewerTerrainIndices([0, 65536, 2]), new Uint32Array([0, 2, 65536]));
  assert.throws(() => shared.viewerTerrainIndices([0, -1, 3]), /invalid/);
});

test('worker transfers only the requested bytes and skips unplaced EQG props', () => {
  const bytes = Uint8Array.of(1, 2, 3, 4);
  assert.equal(shared.viewerOwnedTransferBuffer(bytes), bytes.buffer);
  assert.deepEqual(new Uint8Array(shared.viewerOwnedTransferBuffer(bytes.subarray(1, 3))), Uint8Array.of(2, 3));
  const models = { floor: { name: 'floor.ter' }, lamp: {}, unused: {} };
  const placed = shared.viewerPlacedEqgModelEntries(models, [{ placeables: [{ modelFile: 'Lamp' }] }]);
  assert.deepEqual(placed, [['lamp', models.lamp]]);
  const calls = [], writes = [];
  return shared.exportViewerActorsSerial([1, 2], async actor => {
    calls.push('build ' + actor);
    writes.push(async () => calls.push('write ' + actor));
  }, writes).then(() => assert.deepEqual(calls, ['build 1', 'write 1', 'build 2', 'write 2']));
});

test('invalid archive headers and oversized files fail before allocation', async () => {
  await assert.rejects(shared.viewerArchiveNames(new Blob([new Uint8Array(16)])), /PFS/);
  const oversized = { name: 'bad.eqg', size: 129 * 1024 ** 2, slice() { assert.fail('read oversized input'); } };
  await assert.rejects(shared.inspectViewerArchives([oversized]), { code: 'EQL_VIEWER_MEMORY_LIMIT' });
  const writer = shared.createViewerGeneratedAssetWriter(new Map(), () => assert.fail('copied oversized asset'));
  await assert.rejects(writer('zones/bad.glb', { byteLength: oversized.size }), { code: 'EOZ_VIEWER_GENERATED_LIMIT' });
});

function viewer(overrides = {}) {
  const app = {
    source: {}, loadRevision: 0, navigationBuildToken: 1,
    els: { zoneSelect: { value: 'S3D:first' } },
    selectedZoneRecord() {
      const [format, id] = this.els.zoneSelect.value.split(':');
      return { format, id };
    },
    async loadSelectedZone() { this.currentZoneRecord = this.selectedZoneRecord(); },
    async findNavigationPath() { return null; },
    ...overrides
  };
  app.routes = shared.installViewerOptimizations(app);
  return app;
}

test('simultaneous loads share work, a later zone supersedes old requests', async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const loads = [];
  const app = viewer({ async loadSelectedZone() {
    const record = this.selectedZoneRecord();
    loads.push(record.id);
    await gate;
    this.currentZoneRecord = record;
  } });
  const first = app.loadSelectedZone();
  assert.equal(app.loadSelectedZone(), first);
  app.els.zoneSelect.value = 'S3D:second';
  const second = app.loadSelectedZone();
  app.els.zoneSelect.value = 'S3D:last';
  const last = app.loadSelectedZone();
  release();
  assert.equal((await first).reason, 'superseded');
  assert.equal((await second).reason, 'superseded');
  assert.equal((await last).ok, true);
  assert.equal(app.currentZoneRecord.id, 'last');
  assert.deepEqual(loads, ['first', 'last']);
});

test('world graph remains cached, zone payloads and raw texture aliases are released', async () => {
  const writes = [];
  const app = viewer({
    cache: { open() {}, get() {}, set(key) { writes.push(key); }, clearPrefix() {} },
    async displayParsedZone() { this.rawTextures = new Map([['example', {}]]); }
  });
  await app.cache.set('world:graph', {});
  await app.cache.set('zone:example', {});
  await app.displayParsedZone({ zoneBuffer: new ArrayBuffer(4), textures: {}, objects: {} });
  assert.deepEqual(writes, ['world:graph']);
  assert.equal(app.rawTextures.size, 0);
});

test('first-person movement trims a verified segment or requests a new path for a different floor', () => {
  const p = (x, y = 0, z = 0) => new Vector3(x, y, z);
  const path = [p(0), p(50), p(50, 0, 50)];
  assert.equal(shared.remainingRoute(path, p(1)), path);
  assert.deepEqual(shared.remainingRoute(path, p(20, 0, 2)), [p(20), ...path.slice(1)]);
  assert.equal(shared.remainingRoute(path, p(20, 8)), null);
  assert.equal(shared.remainingRoute(path, p(20, 20)), null);
  const target = { follow: true, ground: path.at(-1), lastFoot: p(0), nextCheck: 0, nextSearch: 0 };
  let reroutes = 0;
  const app = { fp: { eyeHeight: 6 }, navigationTarget: target, navigationPath: path,
    perspective: { position: p(20, 26) }, navigationStartPoint: () => p(20, 20),
    buildWalkingRoute() { reroutes++; } };
  ZoneViewer.prototype.refreshWalkingRoute.call(app, 100);
  ZoneViewer.prototype.refreshWalkingRoute.call(app, 800);
  assert.equal(reroutes, 1);
});

test('shipped worker builds a corridor, rechecks a moved origin and rejects a different floor or destination', async t => {
  let handle, result;
  globalThis.self = { addEventListener(type, listener) { if (type === 'message') handle = listener; },
    postMessage(data) { result = data.result; } };
  t.after(() => { delete globalThis.self; });
  await import('../../resources/dist/recast-route.worker.js');
  async function route(request) {
    result = null;
    await handle({ data: { id: 'test', action: 'route', request } });
    assert.ok(result);
    return result;
  }
  const p = (x, z, y = 0) => ({ x, y, z });
  const geometry = {
    positions: new Float32Array([-350,0,-350, -350,0,350, 350,0,-350, 350,0,350]),
    indices: new Uint32Array([0,1,2,2,1,3]),
    generationBounds: [[-350,0,-350],[350,0,350]]
  };
  const walk = { corridorKey: 'zone/goal', start: p(-240, -40), goal: p(240, 40) };
  const initial = await route({ ...walk, geometry, fast: true });
  assert.equal(initial.ok, true, initial.reason);
  const update = { ...walk, refresh: true, start: p(-190, -25) };
  const moved = await route(update);
  assert.equal(moved.generationMs, 0);
  assert.deepEqual(moved.path[0], update.start);
  assert.equal((await route({ ...update, start: p(0, 0, 50) })).ok, false);
  assert.equal((await route({ ...update, corridorKey: 'other' })).ok, false);
  const wall = { ...geometry,
    positions: new Float32Array([...geometry.positions, 0,0,-350, 0,20,-350, 0,0,350, 0,20,350]),
    indices: new Uint32Array([...geometry.indices, 4,5,6,6,5,7]) };
  assert.equal((await route({ ...walk, geometry: wall })).ok, false);

  // The shipped worker must clear an oblique curb without accepting a
  // gap between floors. Exercise the bundle, including its pinned validator.
  const curb = {
    positions: new Float32Array([
      -15,0,-10, -15,0,10, 0,0,-10, 0,0,10,
      0,1,-10, 0,1,10, 15,1,-10, 15,1,10
    ]),
    indices: new Uint32Array([0,1,2, 2,1,3, 4,5,6, 6,5,7, 2,3,4, 4,3,5])
  };
  const crossing = { start: p(-3,-7), goal: p(3,7,1), geometry: curb, fast: true };
  const stepped = await route(crossing);
  assert.equal(stepped.ok, true, stepped.reason);
  assert.deepEqual(stepped.path.at(-1), crossing.goal);
  const gap = { positions: curb.positions.slice(), indices: curb.indices.slice(0, 12) };
  gap.positions[6] = gap.positions[9] = -2;
  gap.positions[12] = gap.positions[15] = 2;
  assert.equal((await route({ ...crossing, geometry: gap })).ok, false);
});

test('the wiki publishes all workers at the release version', async () => {
  const markup = await readFile('../src/ViewerMarkup.php', 'utf8');
  const version = (await readFile('../VERSION','utf8')).trim();
  for (const name of ['ZoneViewerApp.js', 'zone-parser.worker.js', 'navigation.worker.js', 'recast-route.worker.js']) {
    assert.ok(markup.includes('/' + name + '?v=' + version));
    assert.ok((await readFile('../resources/dist/' + name)).length > 0);
  }
  for (const file of ['../extension.json', 'package.json', 'package-lock.json']) {
    assert.equal(JSON.parse(await readFile(file, 'utf8')).version, version);
  }
});
