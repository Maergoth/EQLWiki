# Zone Viewer 1.16 checks

From `extensions/EQLZoneViewer/build`, run `npm ci`, `npm run build` and
`npm test`. CI repeats these steps on viewer changes and checks the committed
bundles against the build. The synthetic tests use generated geometry only.
They cover the shipped Recast worker, movement, duplicate and superseded
loads, terrain winding, resource limits, raw texture cleanup and asset versions.

## Browser checks

Use private local game files. Keep them, screenshots and measurements out of git.

1. Connect a folder using a directory handle and repeat with the folder-input
   fallback. Check the initial list before any archive reads. Search for
   additional archives, including a zone absent from the catalog.
2. Load S3D zones and a large EQG zone with a loose layout. Confirm textured
   geometry, props, local map labels and interactive first-person movement.
   Rapidly select different zones. Only the last request may finish as ready.
3. Preview a label. Verify a clear straight walk, a turn, movement along
   the line and movement off it. Test an overlapping floor and a solid wall.
   An unverified path must leave just the destination marker. Cancel a
   request and switch zones while a route is pending.
4. Inspect the network for same-origin bundles only during zone and route
   loading. Local game data must never leave the browser. Test an invalid
   archive and verify the next valid selection loads.
5. Reopen the World Map. Check that IndexedDB retains the atlas and no parsed
   3D scene. Check the four asset URLs and version on the deployed Special
   page and confirm the worker responses contain JavaScript.

For step validation, load South Qeynos with local map labels. Route from the
default dock start to both North Qeynos exits and the boat or translocator.
Check the path again after moving onto the deck. Verify that a character
cannot be routed through the dock wall to a ledge narrower than its radius.
Keep local archives, geometry and coordinates out of the repository.

Record the platforms and actual results in the release review. A synthetic
test or a successful fetch alone does not verify the live user interface.
