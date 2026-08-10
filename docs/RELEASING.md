# Alpha release checklist

Somakine publishes prereleases under the npm `alpha` dist-tag. Prerelease
publishing must leave the npm `latest` tag unchanged until an explicit promotion.

## Version policy

- All eight public workspace packages use the same package version.
- Internal `@somakine/*` dependencies are exact and must use that same version.
- The private root and vanilla example mirror the workspace version but are not
  published.
- Data-pack content versions are independent of npm package versions and the
  core `schemaVersion`. Change `schemaVersion` only when the schema contract
  changes, not merely because a package or data-pack version changes.

For this release:

- npm package version: `0.2.0-alpha.1`
- BodyParts3D data-pack content version: `4.0.0-somakine.2`
- schema version: `0.1.0`

Release highlights:

- demand-driven, concurrency-limited asset loading and progress events;
- initial visible subsets, layer/structure styling, and occlusion-aware picking;
- deterministic constraint-aware exploded layouts and host-owned structure moves;
- React/Vue forwarding for the new loading and layout APIs;
- expanded BodyParts3D coverage: 255 structures, 411 instances, and 23 assets.

## Preflight

```sh
npm install --package-lock-only
npm run check
```

Inspect each public tarball before publishing:

```sh
npm pack --dry-run --workspace @somakine/core
npm pack --dry-run --workspace @somakine/viewer
npm pack --dry-run --workspace @somakine/bodyparts3d
npm pack --dry-run --workspace @somakine/cli
npm pack --dry-run --workspace @somakine/musculoskeletal-basic
npm pack --dry-run --workspace @somakine/bodyparts3d-musculoskeletal
npm pack --dry-run --workspace @somakine/react
npm pack --dry-run --workspace @somakine/vue
```

Confirm that package metadata contains `publishConfig.tag: "alpha"`, that no
package points to an older internal version, and that the working tree contains
only the intended release commit.

## Publish order

Publish dependencies before consumers. `--tag alpha` is stated explicitly even
though each package also sets the tag in `publishConfig`.

```sh
npm publish --workspace @somakine/core --tag alpha

npm publish --workspace @somakine/viewer --tag alpha
npm publish --workspace @somakine/bodyparts3d --tag alpha
npm publish --workspace @somakine/cli --tag alpha
npm publish --workspace @somakine/musculoskeletal-basic --tag alpha
npm publish --workspace @somakine/bodyparts3d-musculoskeletal --tag alpha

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

Every command must report the intended version. Installing the documented
`@alpha` packages in a clean consumer project is the final smoke test.
