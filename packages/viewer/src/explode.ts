import * as THREE from "three";

export interface ExplosionTarget {
  key: string;
  bounds: THREE.Box3;
  regionId: string;
  lateralSign: -1 | 0 | 1;
  /** Keep this target as an anatomical anchor/blocker without moving it. */
  movable?: boolean;
}

export interface ExplosionPlanStats {
  targets: number;
  broadPhasePairs: number;
  blockingPairs: number;
  candidateEvaluations: number;
}

export interface ExplosionPlan {
  offsets: Map<string, THREE.Vector3>;
  dependencies: Map<string, readonly string[]>;
  bodyRadius: number;
  stats: ExplosionPlanStats;
}

interface PreparedTarget extends ExplosionTarget {
  center: THREE.Vector3;
  radius: number;
  preferred: THREE.Vector3;
  regionPreferred: THREE.Vector3;
  axisSigns: readonly [-1 | 0 | 1, -1 | 0 | 1, -1 | 0 | 1];
  blockers: PreparedTarget[];
}

interface CandidateDirection {
  vector: THREE.Vector3;
  x: number;
  y: number;
  z: number;
}

const EPSILON = 1e-8;
const DIRECTIONS = canonicalDirections();

/**
 * Build a compact, deterministic exploded-view layout from object bounds.
 *
 * This is deliberately a bounds-only planner: it applies the blocking,
 * canonical-direction and compactness ideas from exploded-view diagrams
 * without putting triangle intersection work on the interaction path.
 */
export function buildExplosionPlan(input: readonly ExplosionTarget[]): ExplosionPlan {
  const targets = input
    .filter((target) => !target.bounds.isEmpty())
    .map((target) => ({ ...target, bounds: target.bounds.clone(), movable: target.movable !== false }))
    .sort((a, b) => a.key.localeCompare(b.key));
  const emptyStats: ExplosionPlanStats = {
    targets: targets.length,
    broadPhasePairs: 0,
    blockingPairs: 0,
    candidateEvaluations: 0,
  };
  if (targets.length === 0) {
    return { offsets: new Map(), dependencies: new Map(), bodyRadius: 0, stats: emptyStats };
  }

  const bodyBounds = new THREE.Box3();
  for (const target of targets) bodyBounds.union(target.bounds);
  const bodyCenter = bodyBounds.getCenter(new THREE.Vector3());
  const bodyRadius = Math.max(bodyBounds.getBoundingSphere(new THREE.Sphere()).radius, 0.01);
  const deadZone = bodyRadius * 0.025;
  const contactPadding = bodyRadius * 0.008;

  const regionBounds = new Map<string, THREE.Box3>();
  for (const target of targets) {
    const bounds = regionBounds.get(target.regionId) ?? new THREE.Box3();
    bounds.union(target.bounds);
    regionBounds.set(target.regionId, bounds);
  }
  const regionCenters = new Map<string, THREE.Vector3>();
  for (const [id, bounds] of regionBounds) regionCenters.set(id, bounds.getCenter(new THREE.Vector3()));

  const prepared: PreparedTarget[] = targets.map((target) => {
    const center = target.bounds.getCenter(new THREE.Vector3());
    const radius = Math.max(target.bounds.getBoundingSphere(new THREE.Sphere()).radius, bodyRadius * 0.002);
    const relative = center.clone().sub(bodyCenter);
    const axisSigns: readonly [-1 | 0 | 1, -1 | 0 | 1, -1 | 0 | 1] = [
      target.lateralSign || signedOutsideDeadZone(relative.x, deadZone),
      signedOutsideDeadZone(relative.y, deadZone),
      signedOutsideDeadZone(relative.z, deadZone),
    ];
    const regionPreferred = regionCenters.get(target.regionId)!.clone().sub(bodyCenter);
    const preferred = center.clone().sub(bodyCenter);
    if (regionPreferred.lengthSq() < EPSILON) regionPreferred.copy(preferred);
    if (regionPreferred.lengthSq() < EPSILON) regionPreferred.set(0, 1, 0);
    regionPreferred.normalize();
    if (preferred.lengthSq() < EPSILON) preferred.copy(regionPreferred);
    preferred.normalize().multiplyScalar(0.78).addScaledVector(regionPreferred, 0.22);
    // Parts on a model-space mid-plane have no radial component on that axis.
    // Add a small deterministic tangential preference so a planar source can
    // still open into depth. Clear anatomical half-spaces remain hard limits
    // in preservesHalfSpaces(), so this cannot swap left/right or up/down.
    for (const axis of ["x", "y", "z"] as const) {
      const axisIndex = axis === "x" ? 0 : axis === "y" ? 1 : 2;
      if (axisSigns[axisIndex] === 0) preferred[axis] += stableSigned(`${target.key}|${axis}`) * 0.3;
    }
    preferred.normalize();
    return {
      ...target,
      center,
      radius,
      preferred,
      regionPreferred,
      axisSigns,
      blockers: [],
    };
  });

  let broadPhasePairs = 0;
  let blockingPairs = 0;
  for (let left = 0; left < prepared.length; left += 1) {
    for (let right = left + 1; right < prepared.length; right += 1) {
      broadPhasePairs += 1;
      const a = prepared[left]!;
      const b = prepared[right]!;
      if (!boxesOverlapWithPadding(a.bounds, b.bounds, contactPadding)) continue;
      a.blockers.push(b);
      b.blockers.push(a);
      blockingPairs += 1;
    }
  }

  // Outside-in planning approximates reverse topological disassembly: exposed
  // parts claim their best direction before central parts choose among the
  // remaining compact directions in the same anatomical region.
  const planningOrder = prepared.filter((target) => target.movable).sort((a, b) => {
    const radialDifference = b.center.distanceToSquared(bodyCenter) - a.center.distanceToSquared(bodyCenter);
    return Math.abs(radialDifference) > EPSILON ? radialDifference : a.key.localeCompare(b.key);
  });
  const directionUseByRegion = new Map<string, Uint16Array>();
  const offsets = new Map<string, THREE.Vector3>();
  const dependencies = new Map<string, readonly string[]>();
  let candidateEvaluations = 0;

  for (const target of planningOrder) {
    const directionUse = directionUseByRegion.get(target.regionId) ?? new Uint16Array(DIRECTIONS.length);
    directionUseByRegion.set(target.regionId, directionUse);
    let bestIndex = -1;
    let bestEscape = 0;
    let bestScore = Number.POSITIVE_INFINITY;
    let bestDependencies: string[] = [];

    for (let index = 0; index < DIRECTIONS.length; index += 1) {
      const direction = DIRECTIONS[index]!;
      if (!preservesHalfSpaces(direction, target.axisSigns)) continue;
      const outwardAlignment = direction.vector.dot(target.preferred);
      if (outwardAlignment < -0.001) continue;
      candidateEvaluations += 1;
      let escape = 0;
      const blockers: string[] = [];
      for (const blocker of target.blockers) {
        const distance = escapeDistance(target.bounds, blocker.bounds, direction, contactPadding);
        if (distance <= 0) continue;
        escape = Math.max(escape, distance);
        blockers.push(blocker.key);
      }
      escape = Math.min(escape, bodyRadius * 0.22);
      const regionAlignment = direction.vector.dot(target.regionPreferred);
      const reusePenalty = directionUse[index]! * 0.018;
      const planarPenalty = missingOpenAxes(direction, target.axisSigns) * 0.075;
      const score = escape / bodyRadius
        + (1 - outwardAlignment) * 0.34
        + (1 - regionAlignment) * 0.055
        + reusePenalty
        + planarPenalty
        + stableUnitInterval(`${target.key}|${index}`) * 1e-7;
      if (score >= bestScore) continue;
      bestIndex = index;
      bestEscape = escape;
      bestScore = score;
      bestDependencies = blockers;
    }

    // Every target has at least one direction compatible with its occupied
    // half-spaces, but retain a deterministic fallback for degenerate inputs.
    if (bestIndex < 0) bestIndex = closestDirection(target.preferred);
    const direction = DIRECTIONS[bestIndex]!.vector;
    directionUse[bestIndex] = directionUse[bestIndex]! + 1;
    const radialDistance = target.center.distanceTo(bodyCenter);
    const compactDistance = bodyRadius * 0.075
      + Math.min(target.radius * 0.42, bodyRadius * 0.085)
      + Math.min(radialDistance * 0.11, bodyRadius * 0.09);
    const distance = Math.min(bodyRadius * 0.38, compactDistance + bestEscape);
    offsets.set(target.key, direction.clone().multiplyScalar(distance));
    dependencies.set(target.key, Object.freeze(bestDependencies.sort()));
  }

  // Blocking alone does not understand anatomy. Preserve clearly distinct
  // original axis order so skull/cervical, left/right and anterior/posterior
  // structures cannot overtake one another in the final layout.
  const movableTargets = prepared.filter((target) => target.movable);
  preserveAxisOrder(movableTargets, offsets, "x", bodyRadius * 0.015);
  preserveAxisOrder(movableTargets, offsets, "y", bodyRadius * 0.012);
  preserveAxisOrder(movableTargets, offsets, "z", bodyRadius * 0.015);

  return {
    offsets,
    dependencies,
    bodyRadius,
    stats: { targets: prepared.length, broadPhasePairs, blockingPairs, candidateEvaluations },
  };
}

function canonicalDirections(): CandidateDirection[] {
  const output: CandidateDirection[] = [];
  for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) {
    if (x === 0 && y === 0 && z === 0) continue;
    const vector = new THREE.Vector3(x, y, z).normalize();
    output.push({ vector, x: vector.x, y: vector.y, z: vector.z });
  }
  return output;
}

function signedOutsideDeadZone(value: number, deadZone: number): -1 | 0 | 1 {
  return value < -deadZone ? -1 : value > deadZone ? 1 : 0;
}

function preservesHalfSpaces(
  direction: CandidateDirection,
  signs: readonly [-1 | 0 | 1, -1 | 0 | 1, -1 | 0 | 1],
): boolean {
  return signs[0] * direction.x >= -EPSILON
    && signs[1] * direction.y >= -EPSILON
    && signs[2] * direction.z >= -EPSILON;
}

function missingOpenAxes(
  direction: CandidateDirection,
  signs: readonly [-1 | 0 | 1, -1 | 0 | 1, -1 | 0 | 1],
): number {
  let missing = 0;
  if (signs[0] === 0 && Math.abs(direction.x) < EPSILON) missing += 1;
  if (signs[1] === 0 && Math.abs(direction.y) < EPSILON) missing += 1;
  if (signs[2] === 0 && Math.abs(direction.z) < EPSILON) missing += 1;
  return missing;
}

function boxesOverlapWithPadding(a: THREE.Box3, b: THREE.Box3, padding: number): boolean {
  return a.min.x - padding <= b.max.x && a.max.x + padding >= b.min.x
    && a.min.y - padding <= b.max.y && a.max.y + padding >= b.min.y
    && a.min.z - padding <= b.max.z && a.max.z + padding >= b.min.z;
}

function escapeDistance(
  moving: THREE.Box3,
  blocker: THREE.Box3,
  direction: CandidateDirection,
  clearance: number,
): number {
  let distance = Number.POSITIVE_INFINITY;
  if (direction.x > EPSILON) distance = Math.min(distance, (blocker.max.x + clearance - moving.min.x) / direction.x);
  else if (direction.x < -EPSILON) distance = Math.min(distance, (moving.max.x - blocker.min.x + clearance) / -direction.x);
  if (direction.y > EPSILON) distance = Math.min(distance, (blocker.max.y + clearance - moving.min.y) / direction.y);
  else if (direction.y < -EPSILON) distance = Math.min(distance, (moving.max.y - blocker.min.y + clearance) / -direction.y);
  if (direction.z > EPSILON) distance = Math.min(distance, (blocker.max.z + clearance - moving.min.z) / direction.z);
  else if (direction.z < -EPSILON) distance = Math.min(distance, (moving.max.z - blocker.min.z + clearance) / -direction.z);
  return Number.isFinite(distance) ? Math.max(0, distance) : 0;
}

function closestDirection(preferred: THREE.Vector3): number {
  let selected = 0;
  let alignment = Number.NEGATIVE_INFINITY;
  for (let index = 0; index < DIRECTIONS.length; index += 1) {
    const candidateAlignment = DIRECTIONS[index]!.vector.dot(preferred);
    if (candidateAlignment <= alignment) continue;
    selected = index;
    alignment = candidateAlignment;
  }
  return selected;
}

function preserveAxisOrder(
  targets: readonly PreparedTarget[],
  offsets: Map<string, THREE.Vector3>,
  axis: "x" | "y" | "z",
  tolerance: number,
): void {
  const sorted = [...targets].sort((a, b) => a.center[axis] - b.center[axis] || a.key.localeCompare(b.key));
  let eligible = 0;
  let lowerMaximum = Number.NEGATIVE_INFINITY;
  for (let index = 0; index < sorted.length; index += 1) {
    const current = sorted[index]!;
    while (eligible < index && sorted[eligible]!.center[axis] <= current.center[axis] - tolerance) {
      const lower = sorted[eligible]!;
      lowerMaximum = Math.max(lowerMaximum, lower.center[axis] + offsets.get(lower.key)![axis]);
      eligible += 1;
    }
    const offset = offsets.get(current.key)!;
    const finalCoordinate = current.center[axis] + offset[axis];
    if (finalCoordinate < lowerMaximum) offset[axis] += lowerMaximum - finalCoordinate;
  }
}

function stableUnitInterval(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x7feb352d);
  hash ^= hash >>> 15;
  hash = Math.imul(hash, 0x846ca68b);
  hash ^= hash >>> 16;
  return (hash >>> 0) / 0x100000000;
}

function stableSigned(value: string): number {
  return stableUnitInterval(value) * 2 - 1;
}
