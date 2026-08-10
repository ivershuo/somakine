import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import test from "node:test";
import * as THREE from "three";
import { assertSelfContainedGlb, applySideVisibility, calculateViewFit, combineStructureSides, createPrimitiveObject, disposeObject3D, findGltfNode, matchesSide, normalizeViewVector, pickStructureHit, structureHighlightObjects, verifyAssetBytes, visibleStructureHits } from "@somakine/viewer";
import { buildExplosionPlan } from "../packages/viewer/dist/explode.js";
import { AssetLoadQueue } from "../packages/viewer/dist/loading.js";
import { isEffectiveStructureVisible, restoreInitialVisibilityState } from "../packages/viewer/dist/visibility.js";
import { captureViewSnapshot, restoreViewSnapshot } from "../packages/viewer/dist/view.js";

if (!globalThis.crypto) globalThis.crypto = webcrypto;

test("asset loading queue de-duplicates work and caps active jobs", async () => {
  const queue = new AssetLoadQueue({ concurrency: 2 });
  let active = 0;
  let maximumActive = 0;
  let calls = 0;
  const load = (key) => queue.enqueue(key, async () => {
    calls += 1;
    active += 1;
    maximumActive = Math.max(maximumActive, active);
    await new Promise((resolve) => setTimeout(resolve, 2));
    active -= 1;
    return key;
  });

  const values = await Promise.all([load("a"), load("a"), load("b"), load("c"), load("d")]);
  assert.deepEqual(values, ["a", "a", "b", "c", "d"]);
  assert.equal(calls, 4);
  assert.equal(maximumActive, 2);
});

test("primitive renderer constructs disposable Three.js geometry", () => {
  const object = createPrimitiveObject({
    id: "somakine:asset:test",
    kind: "primitive",
    primitive: { shape: "capsule", dimensions: [1, 2, 1], color: "#ffffff" },
    sourceIds: ["fixture"],
    licenseId: "fixture",
  });
  assert.equal(object.type, "Mesh");
  disposeObject3D(object);
});

test("runtime asset verification checks length and digest", async () => {
  const bytes = new TextEncoder().encode("somakine");
  const digest = await webcrypto.subtle.digest("SHA-256", bytes);
  const sha256 = Buffer.from(digest).toString("hex");
  const asset = {
    id: "somakine:asset:test-glb",
    kind: "gltf",
    uri: "assets/test.glb",
    mediaType: "model/gltf-binary",
    sha256,
    bytes: bytes.byteLength,
    geometry: { vertices: 1, gpuBytes: 1 },
    sourceIds: ["fixture"],
    licenseId: "fixture",
  };
  await verifyAssetBytes(asset, bytes.buffer);
  await assert.rejects(() => verifyAssetBytes({ ...asset, sha256: "0".repeat(64) }, bytes.buffer), /SHA-256 mismatch/);
});

test("GLB inspection rejects hidden network references", () => {
  assert.doesNotThrow(() => assertSelfContainedGlb(glb({ asset: { version: "2.0" }, scenes: [{}], scene: 0 })));
  assert.throws(
    () => assertSelfContainedGlb(glb({ asset: { version: "2.0" }, images: [{ uri: "https://tracker.example/image.png" }] })),
    /must not contain external or data URIs/,
  );
});

test("node selection accepts original glTF names sanitized by Three.js", () => {
  const root = new THREE.Group();
  const child = new THREE.Group();
  child.name = THREE.PropertyBinding.sanitizeNodeName("head-neck:atlas");
  root.add(child);
  assert.equal(findGltfNode(root, "head-neck:atlas"), child);
});

test("camera fit keeps portrait views inside the limiting field of view", () => {
  const wide = calculateViewFit(1, 38, 2);
  const portrait = calculateViewFit(1, 38, 0.5);
  assert.ok(portrait.distance > wide.distance);
  assert.ok(portrait.minDistance < portrait.distance);
  assert.ok(portrait.distance < portrait.maxDistance);
  assert.ok(portrait.near > 0);
  assert.ok(portrait.far > portrait.distance);
});

test("view vectors normalize and safely fall back from invalid axes", () => {
  assert.deepEqual(normalizeViewVector([0, 0, 2], [0, 1, 0]), [0, 0, 1]);
  assert.deepEqual(normalizeViewVector([0, 0, 0], [0, 1, 0]), [0, 1, 0]);
  assert.deepEqual(normalizeViewVector([Number.NaN, 0, 0], [0, 0, 1]), [0, 0, 1]);
});

test("view snapshots restore camera framing after a visibility refit", () => {
  const camera = new THREE.PerspectiveCamera(38, 1, 0.01, 100);
  camera.position.set(3, 4, 5);
  camera.near = 0.25;
  camera.far = 80;
  camera.zoom = 1.15;
  const controls = {
    target: new THREE.Vector3(0.5, 0.75, -0.25),
    minDistance: 1.2,
    maxDistance: 24,
    update() {},
  };
  const initial = captureViewSnapshot(camera, controls);

  camera.position.set(-8, 2, 1);
  camera.near = 0.01;
  camera.far = 500;
  camera.zoom = 2;
  controls.target.set(4, 5, 6);
  controls.minDistance = 0.05;
  controls.maxDistance = 500;

  restoreViewSnapshot(camera, controls, initial);
  assert.deepEqual(camera.position.toArray(), [3, 4, 5]);
  assert.deepEqual(controls.target.toArray(), [0.5, 0.75, -0.25]);
  assert.equal(camera.near, 0.25);
  assert.equal(camera.far, 80);
  assert.equal(camera.zoom, 1.15);
  assert.equal(controls.minDistance, 1.2);
  assert.equal(controls.maxDistance, 24);
});

test("explosion planner is deterministic and preserves anatomical axis order", () => {
  const targets = [
    explosionTarget("left-rib", [-4, 2, 0], [2, 2, 2], "trunk", -1),
    explosionTarget("right-rib", [4, 2, 0], [2, 2, 2], "trunk", 1),
    explosionTarget("thoracic", [0, 3, 0], [2, 4, 2], "trunk", 0),
    explosionTarget("cervical", [0, 7, 0], [1.5, 3, 1.5], "head", 0),
    explosionTarget("skull", [0, 10, 0], [4, 3, 4], "head", 0),
    explosionTarget("left-foot", [-2, -10, 0], [3, 2, 5], "foot", -1),
    explosionTarget("right-foot", [2, -10, 0], [3, 2, 5], "foot", 1),
  ];
  const first = buildExplosionPlan(targets);
  const second = buildExplosionPlan([...targets].reverse());
  for (const target of targets) {
    assert.deepEqual(first.offsets.get(target.key).toArray(), second.offsets.get(target.key).toArray());
  }

  const finalCenter = (key) => {
    const target = targets.find((candidate) => candidate.key === key);
    return target.bounds.getCenter(new THREE.Vector3()).add(first.offsets.get(key));
  };
  assert.ok(finalCenter("skull").y >= finalCenter("cervical").y);
  assert.ok(finalCenter("cervical").y >= finalCenter("thoracic").y);
  assert.ok(finalCenter("left-rib").x < finalCenter("right-rib").x);
  assert.ok(first.offsets.get("left-rib").x <= 0);
  assert.ok(first.offsets.get("right-rib").x >= 0);
  assert.ok(first.offsets.get("left-foot").y <= 0);
  assert.ok(first.offsets.get("skull").y >= 0);
  assert.ok(finalCenter("left-rib").distanceTo(finalCenter("right-rib")) > 8);
  assert.ok([...first.offsets.values()].some((offset) => Math.abs(offset.z) > 1e-6));
});

test("explosion planner keeps unselected structures as fixed anatomical anchors", () => {
  const plan = buildExplosionPlan([
    explosionTarget("bone", [0, 0, 0], [4, 4, 4], "body", 0, false),
    explosionTarget("muscle", [0, 0, 0], [1, 1, 1], "body", 0, true),
  ]);
  assert.equal(plan.stats.targets, 2);
  assert.equal(plan.offsets.has("bone"), false);
  assert.equal(plan.offsets.has("muscle"), true);
});

test("explosion planning stays a bounded low-frequency operation at full-pack scale", () => {
  const targets = [];
  for (let index = 0; index < 411; index += 1) {
    const row = Math.floor(index / 17);
    const column = index % 17;
    const side = column < 8 ? -1 : column > 8 ? 1 : 0;
    targets.push(explosionTarget(
      `part-${index.toString().padStart(3, "0")}`,
      [(column - 8) * 0.36, (row - 12) * 0.42, ((index * 7) % 11 - 5) * 0.24],
      [0.55, 0.7, 0.5],
      `region-${index % 8}`,
      side,
    ));
  }
  const started = performance.now();
  const plan = buildExplosionPlan(targets);
  const elapsed = performance.now() - started;
  assert.equal(plan.offsets.size, 411);
  assert.equal(plan.stats.broadPhasePairs, 411 * 410 / 2);
  assert.ok(plan.stats.candidateEvaluations <= 411 * 26);
  // Generous CI guardrail: this runs only when visibility/load state changes,
  // never per frame or per slider event.
  assert.ok(elapsed < 500, `explosion planning took ${elapsed.toFixed(1)}ms`);
});

test("structure sides collapse to a single selection side", () => {
  assert.equal(combineStructureSides([]), "none");
  assert.equal(combineStructureSides(["none"]), "none");
  assert.equal(combineStructureSides(["left"]), "left");
  assert.equal(combineStructureSides(["right"]), "right");
  assert.equal(combineStructureSides(["left", "right"]), "bilateral");
  assert.equal(combineStructureSides(["bilateral"]), "bilateral");
  assert.equal(combineStructureSides(["none", "left"]), "left");
  assert.equal(combineStructureSides(new Set(["left", "none", "right"])), "bilateral");
});

test("matchesSide treats bilateral instances as part of either side", () => {
  assert.equal(matchesSide("left", "left"), true);
  assert.equal(matchesSide("left", "right"), false);
  assert.equal(matchesSide("right", "right"), true);
  assert.equal(matchesSide("bilateral", "left"), true);
  assert.equal(matchesSide("bilateral", "right"), true);
  assert.equal(matchesSide("none", "left"), false);
  assert.equal(matchesSide(undefined, "left"), false);
});

test("structureHighlightObjects narrows to the requested side of a paired structure", () => {
  const id = "somakine:structure:humerus";
  const group = pairedGroup(id, ["left", "right"]);
  const groups = new Map([[id, group]]);
  const representation = { mode: "direct" };
  // No side → the whole structure group.
  assert.deepEqual(structureHighlightObjects(groups, id, representation, undefined), [group]);
  // Side narrows to that side's instance child only.
  assert.deepEqual(structureHighlightObjects(groups, id, representation, "left"), [group.children[0]]);
  assert.deepEqual(structureHighlightObjects(groups, id, representation, "right"), [group.children[1]]);
});

test("structureHighlightObjects includes bilateral instances for either side", () => {
  const id = "somakine:structure:skull";
  const group = pairedGroup(id, ["bilateral"]);
  const groups = new Map([[id, group]]);
  const representation = { mode: "direct" };
  assert.deepEqual(structureHighlightObjects(groups, id, representation, "left"), [group.children[0]]);
  assert.deepEqual(structureHighlightObjects(groups, id, representation, "right"), [group.children[0]]);
});

test("structureHighlightObjects falls back to the whole structure when the requested side is absent", () => {
  const id = "somakine:structure:second-metatarsal";
  const group = pairedGroup(id, ["none"]); // a non-lateralized bone
  const groups = new Map([[id, group]]);
  const representation = { mode: "direct" };
  // Asking for "left" on a none-only structure addresses the whole structure.
  assert.deepEqual(structureHighlightObjects(groups, id, representation, "left"), [group]);
});

test("structureHighlightObjects filters context structures by side", () => {
  const femurId = "somakine:structure:femur";
  const femur = pairedGroup(femurId, ["left", "right"]);
  const groups = new Map([[femurId, femur]]);
  const representation = { mode: "context", contextStructureIds: [femurId] };
  assert.deepEqual(
    structureHighlightObjects(groups, "somakine:structure:knee-joint", representation, "left"),
    [femur.children[0]],
  );
});

test("applySideVisibility isolates a side but leaves a non-lateral group whole", () => {
  const left = new THREE.Object3D();
  left.userData.somakineSide = "left";
  const right = new THREE.Object3D();
  right.userData.somakineSide = "right";
  const paired = new THREE.Group();
  paired.add(left, right);
  applySideVisibility(paired, "left");
  assert.equal(left.visible, true);
  assert.equal(right.visible, false);

  // A non-lateral group has no matching-side instance: nothing is hidden.
  const none = new THREE.Object3D();
  none.userData.somakineSide = "none";
  const midline = new THREE.Group();
  midline.add(none);
  applySideVisibility(midline, "left");
  assert.equal(none.visible, true);
});

test("picking skips hits on hidden structures and takes the nearest visible one", () => {
  const bone = pickHit("somakine:structure:femur");
  const muscle = pickHit("somakine:structure:deltoid");
  // The hidden muscle is nearer (listed first) but must be skipped in favour of the bone.
  assert.equal(pickStructureHit([muscle, bone], (id) => id === "somakine:structure:femur").structureId, "somakine:structure:femur");
  // Both visible: the nearest (first) hit wins.
  assert.equal(pickStructureHit([muscle, bone], () => true).structureId, "somakine:structure:deltoid");
  // Everything hidden resolves to nothing.
  assert.equal(pickStructureHit([muscle, bone], () => false), undefined);
  // Hits without a structure id (decorations, controls) are ignored.
  assert.equal(pickStructureHit([pickHit(), bone], () => true).structureId, "somakine:structure:femur");
});

test("layer visibility restores only the current semantic structure set", () => {
  const semanticVisibleIds = new Set(["bone", "muscle"]);
  const hiddenLayerTypes = new Set(["muscle"]);

  assert.equal(isEffectiveStructureVisible("bone", "bone", semanticVisibleIds, hiddenLayerTypes), true);
  assert.equal(isEffectiveStructureVisible("muscle", "muscle", semanticVisibleIds, hiddenLayerTypes), false);
  assert.equal(isEffectiveStructureVisible("unselected-muscle", "muscle", semanticVisibleIds, hiddenLayerTypes), false);

  hiddenLayerTypes.delete("muscle");
  assert.equal(isEffectiveStructureVisible("bone", "bone", semanticVisibleIds, hiddenLayerTypes), true);
  assert.equal(isEffectiveStructureVisible("muscle", "muscle", semanticVisibleIds, hiddenLayerTypes), true);
  assert.equal(isEffectiveStructureVisible("unselected-muscle", "muscle", semanticVisibleIds, hiddenLayerTypes), false);
});

test("reset visibility restores the immutable initial subset without evicting dynamic assets", () => {
  const initialVisibleIds = new Set(["initial-bone", "initial-muscle"]);
  const semanticVisibleIds = new Set(["dynamic-a"]);
  const hiddenLayerTypes = new Set(["muscle"]);
  const loadedStructureIds = new Set(["initial-bone", "initial-muscle", "dynamic-a"]);

  restoreInitialVisibilityState(semanticVisibleIds, hiddenLayerTypes, initialVisibleIds);

  assert.deepEqual(semanticVisibleIds, initialVisibleIds);
  assert.equal(hiddenLayerTypes.size, 0);
  assert.deepEqual(loadedStructureIds, new Set(["initial-bone", "initial-muscle", "dynamic-a"]));
  assert.equal(initialVisibleIds.has("dynamic-a"), false);
});

test("picking skips hit objects hidden by themselves or an ancestor", () => {
  const hidden = new THREE.Object3D();
  hidden.userData.structureId = "somakine:structure:femur";
  hidden.visible = false;
  assert.equal(pickStructureHit([{ object: hidden }], () => true), undefined);
  assert.deepEqual(visibleStructureHits([{ object: hidden, distance: 1 }], () => true), []);

  const hiddenParent = new THREE.Group();
  hiddenParent.visible = false;
  const child = new THREE.Object3D();
  child.userData.structureId = "somakine:structure:femur";
  hiddenParent.add(child);
  assert.deepEqual(visibleStructureHits([{ object: child, distance: 1 }], () => true), []);
});

test("visibleStructureHits keeps occluded structures and deduplicates per side", () => {
  const bone = pickHit("somakine:structure:femur");
  const muscle = pickHit("somakine:structure:deltoid");
  // Hidden muscle is skipped in favour of the visible bone behind it.
  assert.deepEqual(
    visibleStructureHits([muscle, bone], (id) => id === "somakine:structure:femur").map((h) => h.structureId),
    ["somakine:structure:femur"],
  );
  // Both visible: reported nearest-first, including the occluded one.
  assert.deepEqual(visibleStructureHits([muscle, bone], () => true).map((h) => h.structureId), [
    "somakine:structure:deltoid",
    "somakine:structure:femur",
  ]);
  // Duplicate hits for the same structure-and-side collapse to the nearest.
  assert.deepEqual(visibleStructureHits([muscle, muscle, bone], () => true).map((h) => h.structureId), [
    "somakine:structure:deltoid",
    "somakine:structure:femur",
  ]);
  // But left and right sides of one paired structure stay distinct picks.
  const left = sideHit("somakine:structure:humerus", "left");
  const right = sideHit("somakine:structure:humerus", "right");
  assert.equal(visibleStructureHits([left, right], () => true).length, 2);
  // Hits without a structure id (decorations, controls) are ignored.
  assert.equal(visibleStructureHits([pickHit(), bone], () => true).length, 1);
});

function sideHit(structureId, side) {
  return { object: { userData: { structureId, somakineSide: side } } };
}

function pickHit(structureId) {
  return { object: { userData: structureId ? { structureId } : {} } };
}

function pairedGroup(id, sides) {
  const group = new THREE.Group();
  group.name = id;
  group.userData.structureId = id;
  for (const side of sides) {
    const instance = new THREE.Object3D();
    instance.userData.somakineSide = side;
    group.add(instance);
  }
  return group;
}

function explosionTarget(key, center, size, regionId, lateralSign, movable = true) {
  const half = new THREE.Vector3(...size).multiplyScalar(0.5);
  const middle = new THREE.Vector3(...center);
  return {
    key,
    bounds: new THREE.Box3(middle.clone().sub(half), middle.clone().add(half)),
    regionId,
    lateralSign,
    movable,
  };
}

function glb(document) {
  const encoded = new TextEncoder().encode(JSON.stringify(document));
  const jsonLength = Math.ceil(encoded.length / 4) * 4;
  const output = new Uint8Array(20 + jsonLength);
  const view = new DataView(output.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, output.byteLength, true);
  view.setUint32(12, jsonLength, true);
  view.setUint32(16, 0x4e4f534a, true);
  output.fill(0x20, 20);
  output.set(encoded, 20);
  return output.buffer;
}
