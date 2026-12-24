# Building the Zone Viewer

Run these commands from the repository root with Node 22 or newer.

```sh
cd extensions/EQLZoneViewer/build
npm ci
npm run build
npm test
```

The Bash wrapper `./rebuild.sh` also runs the build. Application servers serve
the checked-in bundles and have no build step.

## Shared source

[Eye of Zomm](https://github.com/Maergoth/EQL-EOZ/tree/main/app) owns the
browser-compatible archive, geometry, memory, loading and routing modules.
Make changes to shared behavior there first. The desktop application uses
those files directly or includes them when generating its workers. The wiki
imports those exact files through the `@eoz` alias. The adapter in
`src/viewer-optimizations.js` connects them to the wiki controls and browser
permissions. Keep browser-specific code here.

`shared-source.json` pins a full upstream commit and a SHA-256 digest of the
ordered inputs. `shared-source.mjs` reads only the named modules and license.
A clean build downloads those files from the pinned commit. To build from a
local git repository, set `EQL_EOZ_SOURCE` to the EQL-EOZ checkout. This reads
committed git objects, so uncommitted changes cannot affect a release. Normal
rebuilds also work from the verified cache under `node_modules`. Game folders
and visitors' browsers never contact GitHub for the viewer.

After reviewing a change in EOZ, run the following from this directory.

```sh
npm run update:shared -- <full-40-character-commit>
npm test
```

Review the lock change, dependencies, notices and generated files. Use
`npm run build` to regenerate outputs without changing the pin. Keep
`recast-navigation` aligned with the upstream engine. Bump the extension
version and asset URLs for each release. A new EOZ commit cannot change the
production wiki until the rebuilt bundles ship.

## Outputs

`build.mjs` applies checked sage-core 0.0.38 overrides in memory. Generated
assets live in a bounded virtual file system. A changed integration point
requires reviewing the decoder before release.

| Output in `../resources/dist` | Source |
| --- | --- |
| `ZoneViewerApp.js` | `src/viewer.js` and `src/viewer-optimizations.js` |
| `zone-parser.worker.js` | `src/parser-worker.js`, sage-core and shared decoder helpers |
| `navigation.worker.js` | `src/navigation-worker.js` for local map lines |
| `recast-route.worker.js` | EOZ's worker entry point, Recast and embedded WebAssembly |

Edit the authored files. Review generated output with its source. Keep
`VERSION`, `extension.json`, both npm manifests and
[`ViewerMarkup.php`](../src/ViewerMarkup.php) aligned. Run the
[viewer checks](../docs/VALIDATION_1.16.0.md) before promoting a release.
