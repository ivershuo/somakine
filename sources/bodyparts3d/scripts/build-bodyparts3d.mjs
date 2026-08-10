// Converts the reviewed graph-linked subset of the official BodyParts3D 4.0
// IS-A and PART-OF archives into browser-oriented GLB assets. Objects are read
// directly from SHA-256-verified ZIP files in the ignored upstream cache.
import { createHash } from "node:crypto";
import { execFile as execFileCallback } from "node:child_process";
import { createReadStream } from "node:fs";
import { lstat, mkdir, mkdtemp, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { SimplifyModifier } from "three/addons/modifiers/SimplifyModifier.js";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";

const execFile = promisify(execFileCallback);
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "..");
const outputRoot = path.join(repoRoot, "data", "derived", "bodyparts3d", "4.0");
const upstreamRoot = path.join(repoRoot, "data", "upstream", "bodyparts3d", "4.0", "CC-BY-4.0");
const sourceRoot = path.join(upstreamRoot, "files");
const upstreamManifestPath = path.join(upstreamRoot, "manifest.json");
const mappingPath = path.join(scriptDir, "bodyparts3d-graph-mapping.json");
const graphPath = path.join(repoRoot, "data", "anatomy", "v1", "graph.json");
const STRUCTURE_TYPES = new Set(["bone", "joint", "ligament", "muscle", "tendon"]);
const SOURCE_TREES = new Set(["isa", "partof"]);
const CONTEXT_RELATIONSHIPS = new Set([
  "attachment-region",
  "boundary-bones",
  "containing-muscle-organ",
  "containing-muscle-organs",
  "muscle-and-attachment-region",
  "regional-bony-frame",
]);
const ELEMENT_ID = /^FJ\d+M?$/;
const ATLAS_MAX_BYTES = 5 * 1024 * 1024;
// Per-GLB and cumulative route budget per region. The spine-trunk base already
// weighs 4.6 MB, and its fitness muscle supplements (external oblique ~4.4 MB)
// push base + largest supplement to ~9 MB, 255K vertices, ~8.9 MB GPU.
const REGION_MAX_BYTES = 10 * 1024 * 1024;
const REGION_MAX_VERTICES = 300_000;
const REGION_MAX_GPU_BYTES = 10 * 1024 * 1024;
const SHOULDER_LOD_REMOVAL_RATIO = 0.18;
const simplifyModifier = new SimplifyModifier();

installNodeFileReader();

const sourceRootReal = await verifySourceDirectory();
const upstream = JSON.parse(await readFile(upstreamManifestPath, "utf8"));
const sourceInputs = {
  isa: await loadSourceTree("isa"),
  partof: await loadSourceTree("partof"),
};
const graph = JSON.parse(await readFile(graphPath, "utf8"));
const mapping = JSON.parse(await readFile(mappingPath, "utf8"));
const resolved = resolveMappings(mapping, graph, sourceInputs);
const meshEntries = resolved.filter((entry) => entry.mode !== "context");
const directEntries = meshEntries.filter((entry) => entry.mode === "direct");
const compoundEntries = meshEntries.filter((entry) => entry.mode === "compound");
const directByRegion = new Map(graph.regions.map((region) => [region.id, []]));
for (const entry of directEntries) directByRegion.get(entry.regionId)?.push(entry);
const geometryOwners = new Map();

await mkdir(path.dirname(outputRoot), { recursive: true });
const stagingRoot = await mkdtemp(path.join(path.dirname(outputRoot), ".4.0-stage-"));

try {
  const assets = {
    atlas: await exportAsset(stagingRoot, "atlas", [resolveAtlasContext()], geometryOwners),
    regions: {},
    supplements: {},
  };

  for (const [regionId, nodes] of directByRegion) {
    if (nodes.length === 0) throw new Error(`${regionId}: no direct BodyParts3D base geometry`);
    assets.regions[regionId] = await exportAsset(stagingRoot, regionId, nodes, geometryOwners);
  }

  // Aggregate compound muscles per region, split by an optional authored
  // assetGroup (e.g. spine-trunk -> pectorals / abdominals / erector-spinae) so
  // a region ships several smaller muscle GLBs instead of one oversized one.
  const compoundByRegion = new Map(graph.regions.map((region) => [region.id, new Map()]));
  for (const node of compoundEntries) {
    const groups = compoundByRegion.get(node.regionId);
    if (!groups) continue;
    const key = node.assetGroup ?? "";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(node);
  }
  for (const [regionId, groups] of compoundByRegion) {
    for (const [assetGroup, nodes] of groups) {
      if (nodes.length === 0) continue;
      const suffix = assetGroup ? `-${assetGroup}` : "";
      const asset = await exportAsset(stagingRoot, `supplement-${regionId}-muscle${suffix}`, nodes, geometryOwners);
      (assets.supplements[regionId] ??= []).push(asset);
    }
  }

  const coverage = resolved.map(
    ({ nodeId, regionId, type, mode, renderMode, meshSources, contextNodeIds, contextRelationship, reviewReason }) => ({
    nodeId,
    regionId,
    type,
    mode,
    hasDirectMesh: mode !== "context",
    ...(meshSources
      ? {
          meshSources: meshSources.map(({ tree, fmaId, representationId, name, elementIds }) => ({
            tree,
            fmaId,
            representationId,
            name,
            elementIds,
          })),
        }
      : {}),
    ...(contextNodeIds ? { contextNodeIds } : {}),
    ...(contextRelationship ? { contextRelationship } : {}),
    ...(renderMode ? { renderMode } : {}),
    ...(reviewReason ? { reviewReason } : {}),
  }),
  );

  const manifest = {
    schemaVersion: 2,
    source: {
      id: upstream.source.id,
      version: upstream.source.version,
      licenseId: upstream.source.licenseId,
      licenseUrl: upstream.source.licenseUrl,
      attribution: upstream.source.attribution,
      downloadUrl: upstream.source.downloadPage,
      upstreamManifest: path.relative(repoRoot, upstreamManifestPath),
    },
    coordinateSystem: {
      source: "BodyParts3D millimetres; Z-up",
      output: "Three.js metres; Y-up",
      transform: "rotate -90 degrees around X, then scale by 0.001",
    },
    modifications: [
      `Mapped all ${coverage.length} public graph structures: ${directEntries.length} direct, ${compoundEntries.length} compound, and ${coverage.length - meshEntries.length} contextual.`,
      "Selected exact source elements from the verified BodyParts3D 4.0 IS-A and PART-OF archives.",
      "Combined direct meshes into eight region GLBs and packaged compound structures as lazy region supplements.",
      `Applied a reviewed ${Math.round(SHOULDER_LOD_REMOVAL_RATIO * 100)}% vertex-removal web LOD to shoulder meshes so base plus first supplement stays inside the cumulative region budget.`,
      "Converted Z-up millimetres to Y-up metres, indexed duplicate vertices, and added application grouping and category materials.",
      "Enforced one mesh owner per source geometry; aggregate and alias structures reference the canonical owner as context.",
      "Context entries reference related source-backed meshes only; no missing joint, ligament, muscle, or tendon geometry was inferred.",
    ],
    coverage,
    assets,
  };

  await writeFile(path.join(stagingRoot, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  await writeFile(
    path.join(stagingRoot, "LICENSE.txt"),
    [
      manifest.source.attribution,
      "",
      "License: Creative Commons Attribution 4.0 International",
      "https://creativecommons.org/licenses/by/4.0/",
      `Dataset license record: ${manifest.source.licenseUrl}`,
      `Source: ${manifest.source.downloadUrl}`,
      "",
      "Modifications:",
      ...manifest.modifications.map((change) => `- ${change}`),
      "",
    ].join("\n"),
  );
  await validateOutputs(stagingRoot, assets);
  await replaceDirectory(stagingRoot, outputRoot);

  console.log(
    `BodyParts3D build: ${coverage.length}/${coverage.length} graph structures (${meshEntries.length} mesh-backed, ${coverage.length - meshEntries.length} contextual) → ${path.relative(repoRoot, outputRoot)}`,
  );
} catch (error) {
  await rm(stagingRoot, { recursive: true, force: true });
  throw error;
}

async function loadSourceTree(tree) {
  const archiveName = `${tree}_BP3D_4.0_obj_99.zip`;
  const partsName = `${tree}_parts_list_e.txt`;
  const elementsName = `${tree}_element_parts.txt`;
  const archive = path.join(sourceRoot, archiveName);
  const partsTable = path.join(sourceRoot, partsName);
  const elementsTable = path.join(sourceRoot, elementsName);
  await Promise.all([
    verifySourceFile(archive, snapshotRecord(archiveName), `${tree} OBJ archive`),
    verifySourceFile(partsTable, snapshotRecord(partsName), `${tree} parts table`),
    verifySourceFile(elementsTable, snapshotRecord(elementsName), `${tree} element table`),
  ]);
  return {
    archive,
    memberRoot: `${tree}_BP3D_4.0_obj_99`,
    parts: parsePartsTable(await readFile(partsTable, "utf8")),
    elements: parseElementTable(await readFile(elementsTable, "utf8")),
  };
}

function snapshotRecord(name) {
  const record = upstream.completeSnapshot?.files?.find((candidate) => candidate.name === name);
  if (!record) throw new Error(`${name}: absent from the approved complete snapshot`);
  return record;
}

function resolveMappings(config, sourceGraph, trees) {
  if (config?.schemaVersion !== 1 || config?.sourceVersion !== upstream.source.version) {
    throw new Error("unsupported BodyParts3D graph mapping");
  }
  const structures = sourceGraph.nodes.filter((node) => STRUCTURE_TYPES.has(node.type));
  const nodeById = new Map(structures.map((node) => [node.id, node]));
  if (!Array.isArray(config.entries) || config.entries.length !== structures.length) {
    throw new Error(`BodyParts3D mapping must contain exactly ${structures.length} structure entries`);
  }
  const seen = new Set();
  const entries = config.entries.map((entry) => {
    const node = nodeById.get(entry.nodeId);
    if (!node || seen.has(entry.nodeId)) throw new Error(`${entry.nodeId}: unknown or duplicate graph mapping`);
    seen.add(entry.nodeId);
    if (!["direct", "compound", "context"].includes(entry.mode)) {
      throw new Error(`${entry.nodeId}: invalid BodyParts3D coverage mode`);
    }
    if (entry.mode === "context") {
      if (
        entry.meshSources ||
        !CONTEXT_RELATIONSHIPS.has(entry.contextRelationship) ||
        !Array.isArray(entry.contextNodeIds) ||
        entry.contextNodeIds.length === 0 ||
        (entry.renderMode !== undefined && entry.renderMode !== "context")
      ) {
        throw new Error(`${entry.nodeId}: contextual mapping must reference mesh-backed graph nodes`);
      }
      return {
        nodeId: node.id,
        regionId: node.regionId,
        type: node.type,
        mode: entry.mode,
        ...(entry.renderMode ? { renderMode: entry.renderMode } : {}),
        contextRelationship: entry.contextRelationship,
        contextNodeIds: [...new Set(entry.contextNodeIds)],
      };
    }
    if (!Array.isArray(entry.meshSources) || entry.meshSources.length === 0) {
      throw new Error(`${entry.nodeId}: mesh-backed mapping has no source representations`);
    }
    if (entry.mode === "direct" && entry.meshSources.length !== 1) {
      throw new Error(`${entry.nodeId}: direct mapping must have exactly one source representation`);
    }
    if (entry.mode === "compound" && typeof entry.reviewReason !== "string") {
      throw new Error(`${entry.nodeId}: compound mapping lacks a review reason`);
    }
    const meshSources = entry.meshSources.map((source) => resolveSource(entry.nodeId, source, trees));
    if (entry.mode === "direct") {
      const [source] = meshSources;
      if (
        !node.externalIds?.fma ||
        !node.externalIds?.bodyParts3D ||
        node.externalIds.fma !== source.fmaId ||
        node.externalIds.bodyParts3D !== source.representationId
      ) {
        throw new Error(`${entry.nodeId}: graph and official direct representation IDs differ`);
      }
    }
    const elementSources = [];
    const elementKeys = new Set();
    for (const source of meshSources) {
      for (const elementId of source.elementIds) {
        const key = `${source.tree}:${elementId}`;
        if (!elementKeys.has(key)) elementSources.push({ tree: source.tree, elementId });
        elementKeys.add(key);
      }
    }
    return {
      nodeId: node.id,
      regionId: node.regionId,
      type: node.type,
      mode: entry.mode,
      meshSources,
      ...(entry.reviewReason ? { reviewReason: entry.reviewReason } : {}),
      ...(entry.assetGroup ? { assetGroup: entry.assetGroup } : {}),
      elementSources,
    };
  });

  const meshIds = new Set(entries.filter((entry) => entry.mode !== "context").map((entry) => entry.nodeId));
  const contextById = new Map(entries.filter((entry) => entry.mode === "context").map((entry) => [entry.nodeId, entry]));
  const hasMeshBacking = (nodeId, visiting = new Set()) => {
    if (meshIds.has(nodeId)) return true;
    if (visiting.has(nodeId)) return false;
    const context = contextById.get(nodeId);
    if (!context) return false;
    const next = new Set(visiting).add(nodeId);
    return context.contextNodeIds.every((contextNodeId) => hasMeshBacking(contextNodeId, next));
  };
  for (const entry of entries.filter((candidate) => candidate.mode === "context")) {
    for (const contextNodeId of entry.contextNodeIds) {
      const contextNode = nodeById.get(contextNodeId);
      const crossRegionContext = entry.contextRelationship === "regional-bony-frame";
      if (!hasMeshBacking(contextNodeId, new Set([entry.nodeId])) || (!crossRegionContext && contextNode?.regionId !== entry.regionId)) {
        throw new Error(`${entry.nodeId}: invalid contextual mesh reference ${contextNodeId}`);
      }
    }
  }
  for (const node of structures) {
    if (!seen.has(node.id)) throw new Error(`${node.id}: missing BodyParts3D graph mapping`);
  }
  return entries;
}

function resolveSource(nodeId, source, trees) {
  if (!SOURCE_TREES.has(source.tree)) throw new Error(`${nodeId}: invalid source tree`);
  const tree = trees[source.tree];
  const part = tree.parts.get(source.fmaId);
  if (!part || part.representationId !== source.representationId) {
    throw new Error(`${nodeId}: BodyParts3D representation does not match the official ${source.tree} table`);
  }
  const availableElementIds = tree.elements.get(source.fmaId);
  const elementIds = source.elementIds ?? availableElementIds;
  if (
    !availableElementIds?.length ||
    !elementIds?.length ||
    elementIds.some((id) => !ELEMENT_ID.test(id) || !availableElementIds.includes(id))
  ) {
    throw new Error(`${nodeId}: invalid or missing BodyParts3D element files`);
  }
  return {
    tree: source.tree,
    fmaId: source.fmaId,
    representationId: source.representationId,
    name: part.name,
    elementIds: [...new Set(elementIds)],
  };
}

function resolveAtlasContext() {
  const source = resolveSource("atlas skin context", {
    tree: "isa",
    fmaId: "FMA7163",
    representationId: "BP9115",
  }, sourceInputs);
  return {
    type: "skin",
    mode: "context",
    context: true,
    meshSources: [source],
    elementSources: source.elementIds.map((elementId) => ({ tree: source.tree, elementId })),
  };
}

async function exportAsset(destination, id, nodes, geometryOwners) {
  const scene = new THREE.Scene();
  scene.name = `bodyparts3d-${id}`;
  const root = new THREE.Group();
  root.name = "BodyParts3D";
  root.rotation.x = -Math.PI / 2;
  root.scale.setScalar(0.001);
  scene.add(root);

  for (const node of nodes) root.add(await loadEntity(node, geometryOwners));
  const geometry = geometryMetrics(root);

  const glb = await new GLTFExporter().parseAsync(scene, {
    binary: true,
    onlyVisible: true,
    trs: true,
  });
  const fileName = `${id}.glb`;
  const bytes = Buffer.from(glb);
  await writeFile(path.join(destination, fileName), bytes);
  return {
    file: `/static/bodyparts3d/${fileName}`,
    bytes: bytes.byteLength,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    geometry,
    entities: nodes.map(({ nodeId, regionId, type, mode, meshSources, elementSources, context }) => ({
      ...(nodeId ? { nodeId } : {}),
      ...(regionId ? { regionId } : {}),
      type,
      mode,
      meshSources: meshSources.map(({ tree, fmaId, representationId, name, elementIds }) => ({
        tree,
        fmaId,
        representationId,
        name,
        elementIds,
      })),
      elementIds: elementSources.map(({ elementId }) => elementId),
      ...(context ? { context: true } : {}),
    })),
  };
}

async function loadEntity(node, geometryOwners) {
  const group = new THREE.Group();
  group.name = node.nodeId ?? `context:${node.type}`;
  group.userData = {
    ...(node.nodeId ? { entityId: node.nodeId } : {}),
    ...(node.regionId ? { regionId: node.regionId } : {}),
    type: node.type,
    mode: node.mode,
    source: "BodyParts3D 4.0",
    selectable: !node.context,
    context: Boolean(node.context),
  };

  for (const { tree, elementId } of node.elementSources) {
    const sourceBytes = await readArchiveObject(tree, elementId);
    registerGeometryOwner(geometryOwners, node, tree, elementId, sourceBytes);
    const object = new OBJLoader().parse(sourceBytes.toString("utf8"));
    object.name = `${tree}:${elementId}`;
    object.traverse((child) => {
      if (!child.isMesh) return;
      child.name = `${group.name}:${tree}:${elementId}`;
      child.castShadow = false;
      child.receiveShadow = false;
      child.material = materialFor(node.type, node.context);
      const sourceGeometry = child.geometry;
      let nextGeometry = mergeVertices(sourceGeometry, 0.0001);
      sourceGeometry.dispose();
      if (node.regionId === "shoulder" && !node.context) {
        const removeCount = Math.floor(
          nextGeometry.getAttribute("position").count * SHOULDER_LOD_REMOVAL_RATIO,
        );
        if (removeCount > 0) {
          const simplified = simplifyModifier.modify(nextGeometry, removeCount);
          nextGeometry.dispose();
          nextGeometry = mergeVertices(simplified, 0.0001);
          simplified.dispose();
          nextGeometry.computeVertexNormals();
        }
      }
      child.geometry = nextGeometry;
      child.geometry.computeBoundingSphere();
    });
    group.add(object);
  }
  return group;
}

function registerGeometryOwner(owners, node, tree, elementId, sourceBytes) {
  if (node.context) return;
  const fingerprint = createHash("sha256")
    .update(sourceBytes.toString("utf8").split(/\r?\n/).filter((line) => /^(?:v|f)\s/.test(line)).join("\n"))
    .digest("hex");
  const sourceKey = `${tree}:${elementId}`;
  const existing = owners.get(fingerprint);
  if (existing && existing.nodeId !== node.nodeId) {
    throw new Error(
      `duplicate BodyParts3D geometry ${sourceKey} for ${node.nodeId}; ` +
      `already owned by ${existing.sourceKey} (${existing.nodeId})`,
    );
  }
  if (existing && existing.sourceKey !== sourceKey) {
    throw new Error(
      `duplicate BodyParts3D geometry ${sourceKey} within ${node.nodeId}; ` +
      `already loaded from ${existing.sourceKey}`,
    );
  }
  owners.set(fingerprint, { nodeId: node.nodeId, sourceKey });
}

async function readArchiveObject(treeName, elementId) {
  if (!SOURCE_TREES.has(treeName) || !ELEMENT_ID.test(elementId)) {
    throw new Error(`unsafe BodyParts3D archive member: ${treeName}/${elementId}`);
  }
  const tree = sourceInputs[treeName];
  const member = `${tree.memberRoot}/${elementId}.obj`;
  try {
    const { stdout } = await execFile("unzip", ["-p", tree.archive, member], {
      encoding: null,
      maxBuffer: 64 * 1024 * 1024,
    });
    if (!Buffer.isBuffer(stdout) || stdout.length === 0) throw new Error("empty archive member");
    return stdout;
  } catch (error) {
    throw new Error(`${member}: unable to read verified archive object`, { cause: error });
  }
}

async function verifySourceFile(filePath, record, label) {
  const details = await lstat(filePath);
  const resolved = await realpath(filePath);
  if (
    details.isSymbolicLink() ||
    !details.isFile() ||
    details.size !== record.bytes ||
    path.dirname(resolved) !== sourceRootReal
  ) {
    throw new Error(`${label}: byte size or file type differs from the approved upstream snapshot`);
  }
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(filePath)) hash.update(chunk);
  if (hash.digest("hex") !== record.sha256) {
    throw new Error(`${label}: sha256 differs from the approved upstream snapshot`);
  }
}

async function verifySourceDirectory() {
  for (const directory of [upstreamRoot, sourceRoot]) {
    const details = await lstat(directory);
    if (details.isSymbolicLink() || !details.isDirectory()) {
      throw new Error(`${directory}: BodyParts3D source directory must not be a symbolic link`);
    }
  }
  return realpath(sourceRoot);
}

async function validateOutputs(destination, assets) {
  const generated = [
    ["atlas", assets.atlas],
    ...Object.entries(assets.regions),
    ...Object.values(assets.supplements).flat().map((asset) => [path.basename(asset.file, ".glb"), asset]),
  ];
  const expectedCount =
    1 + Object.keys(assets.regions).length + Object.values(assets.supplements).flat().length;
  if (generated.length !== expectedCount || Object.keys(assets.regions).length !== 8) {
    throw new Error(`expected one atlas and eight region bases, generated ${generated.length} GLBs`);
  }
  for (const [id, asset] of generated) {
    const filePath = path.join(destination, path.basename(asset.file));
    const bytes = await readFile(filePath);
    if (bytes.byteLength !== asset.bytes) throw new Error(`${asset.file}: byte size changed during generation`);
    if (createHash("sha256").update(bytes).digest("hex") !== asset.sha256) {
      throw new Error(`${asset.file}: sha256 changed during generation`);
    }
    const maxBytes = id === "atlas" ? ATLAS_MAX_BYTES : REGION_MAX_BYTES;
    if (asset.bytes > maxBytes) {
      throw new Error(`${asset.file}: ${asset.bytes} bytes exceeds the ${maxBytes}-byte transfer budget`);
    }
  }
  for (const [regionId, base] of Object.entries(assets.regions)) {
    const supplements = assets.supplements[regionId] ?? [];
    for (const supplement of supplements.length ? supplements : [null]) {
      const routeBytes = base.bytes + (supplement?.bytes ?? 0);
      const routeVertices = base.geometry.vertices + (supplement?.geometry.vertices ?? 0);
      const routeGPUBytes = base.geometry.gpuBytes + (supplement?.geometry.gpuBytes ?? 0);
      if (
        routeBytes > REGION_MAX_BYTES ||
        routeVertices > REGION_MAX_VERTICES ||
        routeGPUBytes > REGION_MAX_GPU_BYTES
      ) {
        throw new Error(
          `${regionId}: base plus first supplement exceeds a cumulative region budget ` +
            `(${routeBytes} bytes, ${routeVertices} vertices, ${routeGPUBytes} GPU bytes)`,
        );
      }
    }
  }
}

function geometryMetrics(root) {
  const geometries = new Set();
  root.traverse((object) => {
    if (object.geometry) geometries.add(object.geometry);
  });
  let vertices = 0;
  let triangles = 0;
  let gpuBytes = 0;
  for (const geometry of geometries) {
    const position = geometry.getAttribute("position");
    vertices += position?.count ?? 0;
    triangles += geometry.index ? geometry.index.count / 3 : (position?.count ?? 0) / 3;
    if (geometry.index) gpuBytes += geometry.index.array.byteLength;
    for (const attribute of Object.values(geometry.attributes)) gpuBytes += attribute.array.byteLength;
  }
  return { vertices, triangles: Math.floor(triangles), gpuBytes };
}

async function replaceDirectory(staging, target) {
  const backup = `${target}.backup-${process.pid}-${Date.now()}`;
  const hadTarget = await lstat(target).then((details) => details.isDirectory()).catch(() => false);
  if (hadTarget) await rename(target, backup);
  try {
    await rename(staging, target);
  } catch (error) {
    if (hadTarget) await rename(backup, target);
    throw error;
  }
  if (hadTarget) await rm(backup, { recursive: true, force: true });
}

function materialFor(type, context) {
  if (context) {
    return new THREE.MeshStandardMaterial({
      color: 0xd7d3c9,
      roughness: 0.9,
      metalness: 0,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  }
  const colors = {
    bone: 0xefd992,
    joint: 0xa8b2ad,
    ligament: 0x78aef2,
    muscle: 0xef6b62,
    tendon: 0xf0a24a,
  };
  return new THREE.MeshStandardMaterial({
    color: colors[type] ?? 0xa8b2ad,
    roughness: 0.72,
    metalness: 0,
    side: THREE.DoubleSide,
  });
}

function parsePartsTable(text) {
  const result = new Map();
  for (const line of text.trim().split(/\r?\n/).slice(1)) {
    const [fmaId, representationId, name] = line.split("\t");
    if (fmaId && representationId) result.set(fmaId, { representationId, name });
  }
  return result;
}

function parseElementTable(text) {
  const result = new Map();
  for (const line of text.trim().split(/\r?\n/).slice(1)) {
    const [fmaId, , elementId] = line.split("\t");
    if (!fmaId || !elementId) continue;
    const ids = result.get(fmaId) ?? [];
    ids.push(elementId);
    result.set(fmaId, ids);
  }
  return result;
}

function installNodeFileReader() {
  if (globalThis.FileReader) return;
  globalThis.FileReader = class NodeFileReader {
    result = null;
    onloadend = null;
    onerror = null;

    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then(
        (result) => {
          this.result = result;
          this.onloadend?.();
        },
        (error) => this.onerror?.(error),
      );
    }

    readAsDataURL(blob) {
      blob.arrayBuffer().then(
        (result) => {
          this.result = `data:${blob.type};base64,${Buffer.from(result).toString("base64")}`;
          this.onloadend?.();
        },
        (error) => this.onerror?.(error),
      );
    }
  };
}
