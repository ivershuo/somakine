// Generates BodyParts3D-backed graph coverage for the full musculoskeletal set.
//
// Reads the verified BodyParts3D 4.0 source tables (the same SHA-256-checked
// archives the build consumes) and the existing anatomy bundle, then emits NEW
// bone graph nodes, bilingual content, source-traced identity assertions,
// structural `part_of` edges, and direct mesh mappings — without touching the
// curated nodes. Identity (English name, FMA id, BodyParts3D representation,
// partonomic hierarchy) comes straight from the verified source; only the zh-CN
// label is a terminology mapping. Run without flags to write a staging report;
// run with `--apply` to merge idempotently into the bundle.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptRoot = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptRoot, "..");
const sourceRoot = path.join(repoRoot, "data", "upstream", "bodyparts3d", "4.0", "CC-BY-4.0", "files");
const dataRoot = path.join(repoRoot, "data", "anatomy", "v1");
const terminologyPath = path.join(scriptRoot, "bodyparts3d-terminology-zh.json");
const mappingPath = path.join(scriptRoot, "bodyparts3d-graph-mapping.json");

const BONE_ROOT = "FMA5018"; // bone organ
const SOURCE_ID = "bodyparts3d-4";
const HANDBOOK_ID = "kinexis-handbook";
const RETRIEVED_AT = "2026-07-30";
const TRANSFORMATION =
  "Identity (name, FMA id, BodyParts3D representation, partonomic hierarchy) transcribed from the verified BodyParts3D 4.0 source tables; the zh-CN label is a standard-terminology mapping pending qualified review.";
const EDGE_TRANSFORMATION =
  "Structural co-membership transcribed from BodyParts3D's partonomic hierarchy: both structures belong to the same regional set. This is not a functional articulation, attachment, or load path.";

const REGION_LABEL_EN = {
  "head-neck": "head and neck",
  shoulder: "shoulder",
  "elbow-forearm": "elbow and forearm",
  "wrist-hand": "wrist and hand",
  "spine-trunk": "spine and trunk",
  "hip-pelvis": "hip and pelvis",
  knee: "knee",
  "ankle-foot": "ankle and foot",
};
const REGION_LABEL_ZH = {
  "head-neck": "头颈",
  shoulder: "肩部",
  "elbow-forearm": "肘与前臂",
  "wrist-hand": "腕与手",
  "spine-trunk": "脊柱与躯干",
  "hip-pelvis": "髋与骨盆",
  knee: "膝",
  "ankle-foot": "踝与足",
};

// --- source table parsing (mirrors frontend/scripts/build-bodyparts3d.mjs) ----

function parsePartsTable(text) {
  const parts = new Map();
  for (const line of text.trim().split(/\r?\n/).slice(1)) {
    const [fmaId, representationId, name] = line.split("\t");
    if (fmaId && representationId) parts.set(fmaId, { representationId, name: name ?? "" });
  }
  return parts;
}

function parseElementTable(text) {
  const elements = new Map();
  for (const line of text.trim().split(/\r?\n/).slice(1)) {
    const [fmaId, , elementId] = line.split("\t");
    if (!fmaId || !elementId) continue;
    const ids = elements.get(fmaId) ?? [];
    ids.push(elementId);
    elements.set(fmaId, ids);
  }
  return elements;
}

function parseInclusion(text) {
  const children = new Map();
  for (const line of text.trim().split(/\r?\n/).slice(1)) {
    const [parent, , child] = line.split("\t");
    if (!parent || !child) continue;
    const list = children.get(parent) ?? [];
    list.push(child);
    children.set(parent, list);
  }
  return children;
}

async function loadIsa() {
  return {
    parts: parsePartsTable(await readFile(path.join(sourceRoot, "isa_parts_list_e.txt"), "utf8")),
    elements: parseElementTable(await readFile(path.join(sourceRoot, "isa_element_parts.txt"), "utf8")),
    children: parseInclusion(await readFile(path.join(sourceRoot, "isa_inclusion_relation_list.txt"), "utf8")),
  };
}

function descendants(root, children) {
  const out = new Set();
  const stack = [root];
  while (stack.length) {
    const node = stack.pop();
    const kids = children.get(node);
    if (!kids) continue;
    for (const child of kids) {
      if (!out.has(child)) {
        out.add(child);
        stack.push(child);
      }
    }
  }
  return out;
}

// --- node selection: bilateral-merged, leaf-specific, category-dropped --------

const ABSTRACT_RE =
  /^(long|short|flat|irregular|pneumatized|sesamoid|accessory|sutural|wormian) bone$|^bone organ$|^set of bones|^bone of |^segment of bone|^zone of bone|^part of bone|^body of bone|^region of bone|^epiphysis|^metaphysis|^diaphysis|^set of |^skeleton of |bones$/;
const canon = (name) => name.replace(/\s*\b(left|right)\b\s*/g, " ").replace(/\s+/g, " ").trim();

function buildNodes(tree, rootId, type) {
  const all = [...descendants(rootId, tree.children)].filter((f) => {
    const name = tree.parts.get(f)?.name ?? "";
    return tree.elements.has(f) && !ABSTRACT_RE.test(name);
  });
  const canonOf = (f) => canon(tree.parts.get(f)?.name ?? f);
  const keep = new Set();
  for (const f of all) {
    const cName = canonOf(f);
    const ebDesc = [...descendants(f, tree.children)].filter((d) => {
      const name = tree.parts.get(d)?.name ?? "";
      return d !== f && tree.elements.has(d) && !ABSTRACT_RE.test(name);
    });
    const sameCanonical = ebDesc.every((d) => canonOf(d) === cName);
    if (ebDesc.length === 0 || sameCanonical) keep.add(f);
  }
  const groups = new Map();
  for (const f of keep) {
    const cName = canonOf(f);
    const group = groups.get(cName) ?? { fmas: [], elementIds: new Set(), raw: new Set() };
    group.fmas.push(f);
    group.raw.add(tree.parts.get(f)?.name ?? f);
    for (const el of tree.elements.get(f)) group.elementIds.add(el);
    groups.set(cName, group);
  }
  const nodes = [];
  for (const [cName, group] of groups) {
    const generic = group.fmas.find((f) => (tree.parts.get(f)?.name ?? "").trim() === cName);
    const repFma = generic ?? group.fmas[0];
    const rep = tree.parts.get(repFma);
    nodes.push({
      type,
      canonicalName: cName,
      fmaId: repFma,
      representationId: rep?.representationId,
      elementIds: [...group.elementIds].sort(),
      rawNames: [...group.raw].sort(),
    });
  }
  return nodes.sort((a, b) => a.canonicalName.localeCompare(b.canonicalName));
}

// --- region classification (keyword rules over BodyParts3D partonomic names) ---

const REGION_RULES = [
  ["head-neck", /(^skull$|^atlas$|^axis$|cervical vertebra|occipital bone|frontal bone|parietal bone|temporal bone|sphenoid bone|ethmoid|vomer|nasal bone|lacrimal bone|maxilla|mandible|zygomatic bone|palatine bone|hyoid bone|inferior nasal concha)/],
  ["shoulder", /^clavicle$|^scapula$/],
  ["elbow-forearm", /^humerus$|^ulna$|^radius$|^olecranon/],
  ["wrist-hand", /metacarpal bone$|phalanx of.*(finger|thumb)$|^scaphoid$|^lunate$|^triquetral$|^pisiform$|^trapezium$|^trapezoid$|^capitate$|^hamate$|carpal bone$/],
  ["spine-trunk", /thoracic vertebra$|lumbar vertebra$|^sacrum$|^coccyx$|^sternum$|rib$|^vertebra$/],
  ["hip-pelvis", /^hip bone$|^pelvis$|^ilium$|^ischium$|^pubis$|inominate|acetabulum/],
  ["knee", /^femur$|^patella$|^tibia$|^fibula$/],
  ["ankle-foot", /metatarsal bone$|phalanx of.*(toe|big toe)$|^talus$|^calcaneus$|^cuboid bone$|^navicular bone of foot$|cuneiform bone$|sesamoid bone of foot$|^tarsal bone$/],
];

function classifyBone(name) {
  for (const [region, re] of REGION_RULES) if (re.test(name)) return region;
  return null;
}

// --- existing bundle reconciliation -------------------------------------------

async function loadExisting() {
  const graph = JSON.parse(await readFile(path.join(dataRoot, "graph.json"), "utf8"));
  const en = JSON.parse(await readFile(path.join(dataRoot, "content.en.json"), "utf8"));
  const zh = JSON.parse(await readFile(path.join(dataRoot, "content.zh-CN.json"), "utf8"));
  const assertions = JSON.parse(await readFile(path.join(dataRoot, "assertions.json"), "utf8"));
  const existingFma = new Set();
  for (const node of graph.nodes) {
    if (node.externalIds?.fma) existingFma.add(node.externalIds.fma);
  }
  const anchorByRegion = new Map();
  for (const node of graph.nodes) {
    if (node.type === "bone" && node.role === "anchor" && !anchorByRegion.has(node.regionId)) {
      anchorByRegion.set(node.regionId, node.id);
    }
  }
  return { graph, en, zh, assertions, existingFma, anchorByRegion };
}

// --- slug / text helpers ------------------------------------------------------

function kebab(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
function titleCase(name) {
  return name.replace(/\b\w/g, (c) => c.toUpperCase());
}

// --- record emission ----------------------------------------------------------

function emitRecords(candidates, terminology, existing) {
  const usedIds = new Set(existing.graph.nodes.map((n) => n.id));
  const usedSlugs = new Set([...existing.graph.nodes.map((n) => n.slug), ...existing.graph.regions.map((r) => r.slug)]);
  const out = { nodes: [], edges: [], assertions: [], contentEn: {}, contentZh: {}, mapping: [], missing: [], unclassified: [] };
  for (const c of candidates) {
    if (existing.existingFma.has(c.fmaId)) continue;
    const region = classifyBone(c.canonicalName);
    if (!region) {
      out.unclassified.push(c.canonicalName);
      continue;
    }
    const keb = kebab(c.canonicalName);
    const id = `${region}:${keb}`;
    const slug = `${region}-${keb}`;
    if (usedIds.has(id) || usedSlugs.has(slug)) continue;
    const zhName = terminology[c.canonicalName];
    if (!zhName) {
      out.missing.push(c.canonicalName);
      continue;
    }
    usedIds.add(id);
    usedSlugs.add(slug);
    const nameEn = titleCase(c.canonicalName);
    const anchor = existing.anchorByRegion.get(region);
    out.nodes.push({
      id, slug, regionId: region, type: "bone", role: "anchor",
      externalIds: { fma: c.fmaId, bodyParts3D: c.representationId },
    });
    out.contentEn[id] = {
      name: nameEn,
      summary: `${nameEn} is a bone of the ${REGION_LABEL_EN[region]} region. Identity and mesh are transcribed from the BodyParts3D dataset.`,
      aliases: [], assertionIds: { name: `assertion:${id}:name`, summary: `assertion:${id}:summary` },
    };
    out.contentZh[id] = {
      name: zhName,
      summary: `${zhName}是${REGION_LABEL_ZH[region]}的一块骨。身份与网格转录自 BodyParts3D 数据集。`,
      aliases: [], assertionIds: { name: `assertion:${id}:name`, summary: `assertion:${id}:summary` },
    };
    out.assertions.push({
      id: `assertion:${id}:name`, subjectId: id, field: "name", evidenceRole: "anatomy-identity",
      sourceIds: [SOURCE_ID, HANDBOOK_ID], reviewStatus: "clinical-review-pending",
      localeApplicability: ["en", "zh-CN"], transformationNotes: TRANSFORMATION, retrievedAt: RETRIEVED_AT,
    });
    out.assertions.push({
      id: `assertion:${id}:summary`, subjectId: id, field: "summary", evidenceRole: "editorial-anatomy",
      sourceIds: [SOURCE_ID, HANDBOOK_ID], reviewStatus: "clinical-review-pending",
      localeApplicability: ["en", "zh-CN"], transformationNotes: TRANSFORMATION, retrievedAt: RETRIEVED_AT,
    });
    if (anchor && anchor !== id) {
      const edgeId = `${id}|part_of|${anchor}`;
      out.edges.push({
        id: edgeId, regionId: region, source: id, type: "part_of", target: anchor,
        assertionId: `assertion:${id}:part_of:${anchor}:relationship`,
      });
      out.assertions.push({
        id: `assertion:${id}:part_of:${anchor}:relationship`, subjectId: edgeId, field: "relationship",
        evidenceRole: "editorial-anatomy", sourceIds: [SOURCE_ID], reviewStatus: "clinical-review-pending",
        localeApplicability: ["en", "zh-CN"], transformationNotes: EDGE_TRANSFORMATION, retrievedAt: RETRIEVED_AT,
      });
    }
    out.mapping.push({ nodeId: id, mode: "direct", meshSources: [{ tree: "isa", fmaId: c.fmaId, representationId: c.representationId }] });
  }
  return out;
}

// --- merge --------------------------------------------------------------------

function mergeBundle(existing, records) {
  const nodeIds = new Set(existing.graph.nodes.map((n) => n.id));
  const edgeIds = new Set(existing.graph.edges.map((e) => e.id));
  const assertionIds = new Set(existing.assertions.assertions.map((a) => a.id));
  let added = { nodes: 0, edges: 0, assertions: 0, contentEn: 0, contentZh: 0, mapping: 0 };
  for (const node of records.nodes) {
    if (!nodeIds.has(node.id)) { existing.graph.nodes.push(node); nodeIds.add(node.id); added.nodes++; }
  }
  for (const edge of records.edges) {
    if (!edgeIds.has(edge.id)) { existing.graph.edges.push(edge); edgeIds.add(edge.id); added.edges++; }
  }
  for (const a of records.assertions) {
    if (!assertionIds.has(a.id)) { existing.assertions.assertions.push(a); assertionIds.add(a.id); added.assertions++; }
  }
  for (const [id, content] of Object.entries(records.contentEn)) {
    if (!(id in existing.en.nodes)) { existing.en.nodes[id] = content; added.contentEn++; }
  }
  for (const [id, content] of Object.entries(records.contentZh)) {
    if (!(id in existing.zh.nodes)) { existing.zh.nodes[id] = content; added.contentZh++; }
  }
  return added;
}

async function applyMapping(records) {
  const mapping = JSON.parse(await readFile(mappingPath, "utf8"));
  const existing = new Set(mapping.entries.map((e) => e.nodeId));
  for (const entry of records.mapping) {
    if (!existing.has(entry.nodeId)) { mapping.entries.push(entry); existing.add(entry.nodeId); }
  }
  await writeFile(mappingPath, `${JSON.stringify(mapping, null, 2)}\n`);
  return records.mapping.filter((e) => existing.has(e.nodeId)).length;
}

async function writeJson(file, data) {
  await writeFile(file, `${JSON.stringify(data, null, 2)}\n`);
}

export { buildNodes, classifyBone, canon, kebab, titleCase, loadIsa, loadExisting, emitRecords, mergeBundle, descendants };

if (import.meta.url === `file://${process.argv[1]}`) {
  void main();
}

async function main() {
  const apply = process.argv.includes("--apply");
  const stageRoot = path.join(scriptRoot, ".coverage-stage");
  await mkdir(stageRoot, { recursive: true });
  const tree = await loadIsa();
  const existing = await loadExisting();
  const terminology = JSON.parse(await readFile(terminologyPath, "utf8"));
  const bones = buildNodes(tree, BONE_ROOT, "bone");
  const records = emitRecords(bones, terminology, existing);
  const report = {
    boneCandidates: bones.length,
    newNodes: records.nodes.length,
    unclassified: records.unclassified,
    missingTerminology: records.missing,
    edges: records.edges.length,
    assertions: records.assertions.length,
    byRegion: records.nodes.reduce((m, n) => ((m[n.regionId] = (m[n.regionId] ?? 0) + 1), m), {}),
    samples: records.nodes.slice(0, 8).map((n) => ({ id: n.id, fma: n.externalIds.fma, bp: n.externalIds.bodyParts3D, zh: records.contentZh[n.id].name })),
  };
  await writeJson(path.join(stageRoot, "records.json"), records);
  await writeJson(path.join(stageRoot, "report.json"), report);
  console.log(`BONES: ${bones.length} candidates → ${records.nodes.length} new nodes | ${records.edges.length} edges | ${records.assertions.length} assertions`);
  console.log("byRegion:", JSON.stringify(report.byRegion));
  if (records.unclassified.length) console.log("UNCLASSIFIED:", records.unclassified.join(", "));
  if (records.missing.length) console.log("MISSING ZH:", records.missing.join(", "));
  if (apply) {
    const added = mergeBundle(existing, records);
    await writeJson(path.join(dataRoot, "graph.json"), existing.graph);
    await writeJson(path.join(dataRoot, "content.en.json"), existing.en);
    await writeJson(path.join(dataRoot, "content.zh-CN.json"), existing.zh);
    await writeJson(path.join(dataRoot, "assertions.json"), existing.assertions);
    const mappingCount = await applyMapping(records);
    console.log("APPLIED:", JSON.stringify(added), `mapping entries ${mappingCount}`);
  }
}
