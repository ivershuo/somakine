# Alpha release checklist

Somakine publishes prereleases under the npm `alpha` dist-tag. Prerelease
publishing must leave the npm `latest` tag unchanged until an explicit promotion.

## Version policy

- Public workspace packages may advance independently when a change is scoped to
  one package. Internal `@somakine/*` dependencies are exact and must already be
  available on the registry before publishing a consumer.
- The private root and vanilla example mirror the baseline workspace version but
  are not published.
- Data-pack content versions are independent of npm package versions and the
  core `schemaVersion`. Change `schemaVersion` only when the schema contract
  changes, not merely because a package or data-pack version changes.

For the current alpha release set:

- framework baseline (`core`, CLI, and unchanged data packs): `0.2.0-alpha.1`
- BodyParts3D musculoskeletal data-pack package: `0.2.0-alpha.2`
- viewer runtime: `0.2.0-alpha.4`
- wrapper update (`react`, `vue`): `0.2.0-alpha.5`
- BodyParts3D data-pack content version: `4.0.0-somakine.2`
- schema version: `0.1.0`

Release highlights:

- demand-driven, concurrency-limited asset loading and progress events;
- initial visible subsets, layer/structure styling, and occlusion-aware picking;
- deterministic constraint-aware exploded layouts and host-owned structure moves;
- type-scoped exploded layouts that keep unselected visible structures anchored;
- no-reframe layer visibility controls that exclude hidden structures from picking and move mode;
- React/Vue wrapper forwarding for loading, layout, layer ghosting, layer visibility, deep-picking, and scoped explosion APIs;
- initialization-state `reset()`, presentation-only `resetView()`, and safe reuse of dynamically loaded assets;
- corrected BodyParts3D mesh ownership so each source mesh has one canonical owner;
- expanded BodyParts3D coverage: 255 structures, 383 instances, and 23 assets.

## Preflight

```sh
npm install --package-lock-only
npm run check
```

Inspect the viewer and wrapper tarballs for this incremental release:

```sh
npm pack --dry-run --workspace @somakine/viewer
npm pack --dry-run --workspace @somakine/react
npm pack --dry-run --workspace @somakine/vue
npm pack --dry-run --workspace @somakine/bodyparts3d-musculoskeletal
```

Confirm that the viewer tarball reports `0.2.0-alpha.4` and the wrapper tarballs
report `0.2.0-alpha.5`, retain
`publishConfig.tag: "alpha"`, and point to the already published
`@somakine/core@0.2.0-alpha.1` and `@somakine/viewer@0.2.0-alpha.4`.
The BodyParts3D pack tarball must report `0.2.0-alpha.2` and contain the
deduplicated GLB assets and generated manifest.

## Publish order

Publish dependencies before consumers. The alpha.1 baseline commands are only
needed when those versions have not already been published; never rerun a
successful npm publish for the same version.

```sh
# Baseline alpha.1, only if not already published:
npm publish --workspace @somakine/core --tag alpha
npm publish --workspace @somakine/viewer --tag alpha
npm publish --workspace @somakine/bodyparts3d --tag alpha
npm publish --workspace @somakine/cli --tag alpha
npm publish --workspace @somakine/musculoskeletal-basic --tag alpha
npm publish --workspace @somakine/bodyparts3d-musculoskeletal --tag alpha

# This incremental release; publish changed runtime/data dependencies before
# their wrapper/example consumers:
npm publish --workspace @somakine/bodyparts3d-musculoskeletal --tag alpha
npm publish --workspace @somakine/viewer --tag alpha
npm publish --workspace @somakine/react --tag alpha
npm publish --workspace @somakine/vue --tag alpha
```

If npm has not yet made a dependency version available, wait for registry
propagation before publishing its consumers. Do not change an already published
version; increment the prerelease number and repeat the preflight instead.

## Verify

```sh
npm view @somakine/core@alpha version
npm view @somakine/viewer@alpha version
npm view @somakine/react@alpha version
npm view @somakine/vue@alpha version
npm view @somakine/bodyparts3d@alpha version
npm view @somakine/cli@alpha version
npm view @somakine/musculoskeletal-basic@alpha version
npm view @somakine/bodyparts3d-musculoskeletal@alpha version
```

The expected versions are `0.2.0-alpha.1` for unchanged baseline packages,
`0.2.0-alpha.2` for the BodyParts3D musculoskeletal pack, `0.2.0-alpha.4` for
the viewer, and `0.2.0-alpha.5` for React/Vue. Installing
the documented `@alpha` packages in a clean consumer project is the final smoke
test.
