# Third-party notices

## sage-core 0.0.38 / EQ Sage

- Project: EQ Sage
- Component: `sage-core`
- License: MIT
- Use: S3D/PFS/WLD and EQG decoding and glTF generation

The bundled build contains local modifications that replace generated-file writes with an in-memory virtual filesystem, remove runtime Draco compression, and adapt the decoder for a same-origin browser worker.

See `LICENSES/sage-core-MIT.txt`.

## Three.js 0.180.0

- License: MIT
- Use: WebGL rendering, glTF loading, DDS loading, orbit controls, and pointer-lock controls

See `LICENSES/three-MIT.txt`.

## Eye of Zomm

The viewer builds shared loading, parser and navigation modules from
[Maergoth/EQL-EOZ](https://github.com/Maergoth/EQL-EOZ) at the commit in
`build/shared-source.json`. See `LICENSES/Eye-of-Zomm-MIT.txt`.

## Recast and Detour

The same-origin navigation worker bundles
[recast-navigation-js 0.43.1](https://github.com/isaac-mason/recast-navigation-js)
and [Recast Navigation](https://github.com/recastnavigation/recastnavigation)
compiled to WebAssembly. See `LICENSES/recast-navigation-js-MIT.txt` and
`LICENSES/RecastNavigation-Zlib.txt`.
