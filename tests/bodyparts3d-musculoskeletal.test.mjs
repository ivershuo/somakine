import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { bodyParts3DMusculoskeletal, bodyParts3DMusculoskeletalStats } from "@somakine/bodyparts3d-musculoskeletal";
import { SomakineCatalog, validateDataPack } from "@somakine/core";
import { runCommand } from "@somakine/cli";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("real BodyParts3D pack has canonical bilingual whole-body coverage", () => {
  assert.deepEqual(validateDataPack(bodyParts3DMusculoskeletal), { valid: true, issues: [] });
  assert.deepEqual(bodyParts3DMusculoskeletalStats, {
    regions: 8,
    structures: 247,
    assets: 20,
    coverage: { direct: 175, compound: 47, context: 0, unavailable: 25 },
  });
  const catalog = new SomakineCatalog(bodyParts3DMusculoskeletal);
  const humerus = catalog.structure("somakine:structure:humerus");
  assert.deepEqual(humerus.regionIds, ["somakine:region:elbow-forearm", "somakine:region:shoulder"]);
  assert.equal(humerus.externalIds.fma, "FMA13303");
  assert.equal(catalog.label(humerus.id, "zh-CN"), "肱骨");
  // Paired bone (left/right addressable) with the Arabic-ordinal label convention.
  assert.equal(catalog.structure("somakine:structure:second-metatarsal").laterality, "paired");
  assert.equal(catalog.instancesFor("somakine:structure:second-metatarsal", { side: "left" }).length, 1);
  assert.equal(catalog.label("somakine:structure:second-metatarsal", "zh-CN"), "第2跖骨");
  assert.equal(catalog.representation("somakine:structure:anterior-cruciate-ligament").mode, "unavailable");
  assert.deepEqual(catalog.contextFor("somakine:structure:anterior-cruciate-ligament"), []);
  const calcanealTendon = catalog.structure("somakine:structure:calcaneal-tendon");
  assert.equal(calcanealTendon.externalIds.fma, "FMA51061");
  assert.equal(catalog.representation(calcanealTendon.id).mode, "direct");
  assert.equal(catalog.label(calcanealTendon.id, "zh-CN"), "跟腱");
  // Paired supplemental whose OBJ elements carry no M suffix (stylohyoid ligament)
  // must still resolve one instance per side via the geometry convention.
  const stylohyoid = catalog.structure("somakine:structure:stylohyoid-ligament");
  assert.equal(stylohyoid.laterality, "paired");
  assert.equal(catalog.instancesFor(stylohyoid.id, { side: "left" }).length, 1);
  assert.equal(catalog.instancesFor(stylohyoid.id, { side: "right" }).length, 1);
});

test("curated muscle groups are queryable through the catalog", () => {
  const catalog = new SomakineCatalog(bodyParts3DMusculoskeletal);
  // Primary muscles are tagged in the data, so a host can default-render a
  // sparse body without hardcoding structure-id lists.
  const primary = catalog.structures({ type: "muscle", groups: ["primary"] }).map((s) => s.id);
  assert.ok(primary.includes("somakine:structure:deltoid"));
  assert.ok(primary.includes("somakine:structure:gastrocnemius"));
  assert.equal(catalog.structure("somakine:structure:deltoid").groups.includes("primary"), true);
  // Multi-label: a muscle can carry a prominence group and a functional group.
  assert.deepEqual(catalog.structure("somakine:structure:biceps-femoris").groups, ["primary", "hamstrings"]);
  assert.deepEqual(catalog.structure("somakine:structure:supraspinatus").groups, ["rotator-cuff"]);
  // Untagged structures carry no groups field.
  assert.equal(catalog.structure("somakine:structure:humerus").groups, undefined);
});

test("all copied BodyParts3D runtime assets match their manifest", async () => {
  const manifest = path.join(repositoryRoot, "data-packs/bodyparts3d-musculoskeletal/public/pack.json");
  const result = await runCommand("verify-assets", manifest);
  assert.deepEqual(result, { ok: true, command: "verify-assets", data: { verified: 20 } });
});

test("real pack keeps the BodyParts3D attribution boundary explicit", () => {
  assert.equal(bodyParts3DMusculoskeletal.licenses[0].id, "CC-BY-4.0");
  assert.match(bodyParts3DMusculoskeletal.licenses[0].attribution, /BodyParts3D/);
  assert.ok(bodyParts3DMusculoskeletal.assets.every((asset) =>
    asset.kind === "gltf" && asset.licenseId === "CC-BY-4.0" && asset.sourceIds.includes("bodyparts3d-4")));
});

test("supplemental manifest records the source comparison boundary", async () => {
  const report = JSON.parse(await readFile(path.join(
    repositoryRoot,
    "data-packs/bodyparts3d-musculoskeletal/public/import-report.json",
  ), "utf8"));
  assert.deepEqual(
    {
      candidates: report.sourceAudit.candidateRows,
      selected: report.sourceAudit.selectedRows,
      excluded: report.sourceAudit.excludedRows.length,
    },
    { candidates: 140, selected: 54, excluded: 86 },
  );
});
