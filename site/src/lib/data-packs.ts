import { bodyParts3DMusculoskeletalStats } from "@somakine/bodyparts3d-musculoskeletal";
import { musculoskeletalBasic } from "@somakine/musculoskeletal-basic";
import type { DataPack } from "@somakine/core";

export interface DataPackCoverage {
  direct: number;
  compound: number;
  context: number;
  unavailable: number;
}

export interface DataPackStats {
  regions: number;
  structures: number;
  assets: number;
  coverage: DataPackCoverage;
}

export interface DataPackListing {
  packageName: string;
  title: string;
  kind: string;
  version: string;
  description: string;
  sourceLabel: string;
  sourceUrl: string;
  licenseLabel: string;
  licenseUrl: string;
  installCommand: string;
  note: string;
  stats: DataPackStats;
}

function publishedVersion(version: string): string {
  return version.split("-", 1)[0];
}

function summarizeDataPack(pack: DataPack): DataPackStats {
  const coverage: DataPackCoverage = {
    direct: 0,
    compound: 0,
    context: 0,
    unavailable: 0,
  };

  for (const representation of pack.representations) {
    coverage[representation.mode] += 1;
  }

  return {
    regions: pack.regions.length,
    structures: pack.structures.length,
    assets: pack.assets.length,
    coverage,
  };
}

export const dataPackListings: readonly DataPackListing[] = [
  {
    packageName: "@somakine/musculoskeletal-basic",
    title: "Synthetic musculoskeletal",
    kind: "Synthetic fixture",
    version: publishedVersion(musculoskeletalBasic.version),
    description: "Programmatic shapes for framework tests and integration examples, not medical anatomy.",
    sourceLabel: "Somakine contributors",
    sourceUrl: "https://github.com/ivershuo/somakine/tree/main/data-packs/musculoskeletal-basic",
    licenseLabel: "MIT",
    licenseUrl: "https://opensource.org/license/mit",
    installCommand: "npm install @somakine/musculoskeletal-basic",
    note: "Use this pack when you need a small, deterministic dataset without external anatomy assets.",
    stats: summarizeDataPack(musculoskeletalBasic),
  },
  {
    packageName: "@somakine/bodyparts3d-musculoskeletal",
    title: "BodyParts3D 4.0 musculoskeletal",
    kind: "Source-backed geometry",
    version: "4.0.0-somakine.2",
    description: "Real musculoskeletal geometry with source-native connective coverage and explicit unavailable states.",
    sourceLabel: "BodyParts3D 4.0",
    sourceUrl: "https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html",
    licenseLabel: "CC BY 4.0",
    licenseUrl: "https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html",
    installCommand: "npm install @somakine/viewer @somakine/bodyparts3d-musculoskeletal three",
    note: "The pack preserves source and license metadata; its derived anatomy data remains CC BY 4.0.",
    stats: bodyParts3DMusculoskeletalStats,
  },
];
