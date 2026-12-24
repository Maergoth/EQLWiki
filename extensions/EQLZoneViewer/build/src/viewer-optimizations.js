// Browser controls and folder permissions stay here. The parser, collision
// checks, route planner and worker are built from the same modules EOZ runs.
import { installViewerArchiveBudget } from '@eoz/viewer-archive-budget.js';
import { installViewerGltfImageGuard } from '@eoz/viewer-gltf-images.js';
import { installViewerZoneCache } from '@eoz/viewer-zone-cache.js';
import { installZoneLoadGuard } from '@eoz/zone-load-guard.js';
import { exportViewerCollisionGeometry, cropCollisionGeometryForRoute } from '@eoz/collision-geometry.js';
import { installEstablishedRouteGuard } from '@eoz/established-route-guard.js';
import { certifyDirectDrop } from '@eoz/drop-certification.js';
import { RecastRouteClient } from '@eoz/recast-route-client.js';
import { MAX_NAVIGATION_CLIMB_Z } from '@eoz/navigation-policy.js';
import { routeGuidance } from '@eoz/route-guidance.js';

const point = ({ x, y, z }) => ({ x, y, z });

export function remainingRoute(path, position) {
  const progress = routeGuidance(path, position, null, { offRouteDistance: 10 });
  if (!progress.active || progress.cueKind === 'off-route') return null;
  // Trim along the already validated segment. Never connect a new position
  // diagonally through a corner or across a floor just because it's close.
  const index = progress.nearestSegment;
  const a = path[index], b = path[index + 1];
  const delta = b.clone().sub(a);
  const fraction = Math.max(0, Math.min(1, position.clone().sub(a).dot(delta) / delta.lengthSq()));
  const projection = a.clone().lerp(b, fraction);
  if (Math.abs(position.y - projection.y) > MAX_NAVIGATION_CLIMB_Z) return null;
  if (!index && projection.distanceToSquared(a) < 36) return path;
  if (projection.distanceToSquared(b) < 0.01) return path.slice(index + 1);
  return [projection, ...path.slice(index + 1)];
}

export function installViewerOptimizations(app) {
  installViewerZoneCache(app);
  installViewerArchiveBudget(app);
  installViewerGltfImageGuard(app);
  installZoneLoadGuard(app, {
    onRequest() {
      app.loadRevision++;
      app.abortParser?.();
    }
  });

  const client = new RecastRouteClient({
    timeoutMs: 2200,
    workerFactory: () => new Worker(app.config.routeWorkerUrl || new URL('./recast-route.worker.js', import.meta.url), { type: 'module' })
  });
  let epoch = 0;
  let exported = null;
  function reset() {
    epoch++;
    exported = null;
    client.destroy();
    app.routeState = { status: 'idle' };
  }
  function getGeometry() {
    if (!exported) {
      const zone = epoch;
      exported = exportViewerCollisionGeometry(app.zoneGroup, { shouldCancel: () => zone !== epoch })
        .catch(() => null)
        .then(geometry => {
          if (zone !== epoch) return null;
          if (!geometry) exported = null;
          return geometry;
        });
    }
    return exported;
  }
  function endpoints(start, goal) {
    return { corridorKey: JSON.stringify([epoch, app.navigationTarget?.key, point(goal)]),
      start: point(start), goal: point(goal) };
  }

  async function meshWalk(start, goal, geometry, shouldCancel) {
    // The worker retains only a cropped corridor. Widen it once if a city
    // street or dungeon turns outside the initial search rectangle.
    for (const margin of [undefined, 256]) {
      const crop = await cropCollisionGeometryForRoute(geometry, [start, goal], { margin, dropPath: [], shouldCancel });
      if (!crop.ok || shouldCancel()) return null;
      if (!margin && crop.stats.selectedTriangles <= 256 && Math.hypot(goal.x - start.x, goal.z - start.z) >= 400 &&
          Math.abs(goal.y - start.y) < 1 && app.mapData?.lines?.length) return null;
      const drop = await certifyDirectDrop(crop.geometry, start, goal, { shouldCancel });
      if (shouldCancel()) return null;
      const request = { ...endpoints(start, goal), geometry: crop.geometry, fast: true, allowApproach: true };
      // Preserve the crop only when it can be needed for a second, directed search.
      const result = await client.route(request, { transferGeometry: !drop.ok });
      if (shouldCancel()) return null;
      if (drop.ok && !result.ok && ['goal-unreachable', 'validation-failed'].includes(result.reason)) {
        crop.geometry.offMeshConnections = [drop.connection];
        return client.route({ ...request, fast: false }, { transferGeometry: true });
      }
      if (!result.disconnected || crop.stats.margin >= 256) return result;
    }
    return null;
  }
  installEstablishedRouteGuard(app, {
    quickWalk: true,
    cachedWalk: (start, goal) => client.refresh(endpoints(start, goal)),
    getGeometry, meshWalk,
    getZoneIdentity: () => epoch,
    // Includes the initial export, worker start, a possible wider retry and
    // map-line fallback. Bound the whole request even on worker failure.
    timeoutMs: 4000,
    onState(state) {
      app.routeState = state;
      if (state.reason === 'timeout') client.destroy();
    }
  });
  return { reset, cancel: () => client.destroy() };
}
