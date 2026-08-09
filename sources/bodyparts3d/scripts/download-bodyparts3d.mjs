import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, mkdir, open, readFile, realpath, rename, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const OFFICIAL_PREFIX = "https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/";
const LICENSE_URL = "https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html";
const ATTRIBUTION =
  "BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International";
const CANONICAL_FILES = [
  "README.html",
  "README_e.html",
  "coordinate_system.png",
  "isa_BP3D_4.0_obj_99.zip",
  "isa_element_parts.txt",
  "isa_inclusion_relation_list.txt",
  "isa_parts_list.txt",
  "isa_parts_list_e.txt",
  "partof_BP3D_4.0_obj_99.zip",
  "partof_element_parts.txt",
  "partof_inclusion_relation_list.txt",
  "partof_parts_list.txt",
  "partof_parts_list_e.txt",
  "release_4.0.html",
  "release_4.0_e.html",
];
const CANONICAL_TOTAL_BYTES = 210599722;
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifestPath = path.join(
  repoRoot,
  "data",
  "upstream",
  "bodyparts3d",
  "4.0",
  "CC-BY-4.0",
  "manifest.json",
);
const defaultOutputDir = path.join(path.dirname(manifestPath), "files");
const defaultApprovedRoot = path.dirname(manifestPath);

export function validateSnapshotManifest(manifest) {
  if (
    manifest?.schemaVersion !== 1 ||
    manifest.source?.id !== "bodyparts3d-4" ||
    manifest.source?.version !== "4.0" ||
    manifest.source?.licenseId !== "CC-BY-4.0" ||
    manifest.source?.licenseUrl !== LICENSE_URL ||
    manifest.source?.attribution !== ATTRIBUTION ||
    manifest.completeSnapshot?.directoryUrl !== OFFICIAL_PREFIX ||
    !Array.isArray(manifest.completeSnapshot?.files) ||
    manifest.completeSnapshot.fileCount !== CANONICAL_FILES.length ||
    manifest.completeSnapshot.totalBytes !== CANONICAL_TOTAL_BYTES ||
    manifest.completeSnapshot.files.length !== CANONICAL_FILES.length
  ) {
    throw new Error("invalid BodyParts3D complete-snapshot manifest");
  }

  const names = new Set();
  let totalBytes = 0;
  for (const record of manifest.completeSnapshot.files) {
    if (
      !record ||
      typeof record.name !== "string" ||
      !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(record.name) ||
      record.name === "." ||
      record.name === ".."
    ) {
      throw new Error("BodyParts3D snapshot contains an unsafe filename");
    }
    if (names.has(record.name)) throw new Error(`duplicate BodyParts3D snapshot filename: ${record.name}`);
    names.add(record.name);
    if (record.url !== `${OFFICIAL_PREFIX}${record.name}`) {
      throw new Error(`${record.name}: URL is outside the approved BodyParts3D snapshot`);
    }
    if (!Number.isSafeInteger(record.bytes) || record.bytes <= 0) {
      throw new Error(`${record.name}: invalid byte count`);
    }
    if (!/^[a-f0-9]{64}$/.test(record.sha256)) {
      throw new Error(`${record.name}: invalid sha256`);
    }
    totalBytes += record.bytes;
  }
  if (
    manifest.completeSnapshot.fileCount !== manifest.completeSnapshot.files.length ||
    manifest.completeSnapshot.totalBytes !== totalBytes
  ) {
    throw new Error("BodyParts3D snapshot totals do not match its file records");
  }
  const actualNames = [...names].sort();
  if (
    actualNames.length !== CANONICAL_FILES.length ||
    actualNames.some((name, index) => name !== CANONICAL_FILES[index])
  ) {
    throw new Error("BodyParts3D snapshot does not contain the canonical 15-file inventory");
  }
  const completeByName = new Map(manifest.completeSnapshot.files.map((record) => [record.name, record]));
  const legacyBindings = [
    ["archive", "isa_BP3D_4.0_obj_99.zip"],
    ["partsTable", "isa_parts_list_e.txt"],
    ["elementTable", "isa_element_parts.txt"],
  ];
  for (const [key, name] of legacyBindings) {
    const legacy = manifest.files?.[key];
    const complete = completeByName.get(name);
    if (
      !legacy ||
      ["name", "url", "bytes", "sha256"].some((field) => legacy[field] !== complete?.[field])
    ) {
      throw new Error(`BodyParts3D ${key} record disagrees with the complete snapshot`);
    }
  }
  return manifest.completeSnapshot.files;
}

export async function hashFile(filePath) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(filePath)) hash.update(chunk);
  return hash.digest("hex");
}

export async function inspectFile(filePath, record) {
  const details = await lstat(filePath).catch(() => null);
  if (!details) return { ok: false, reason: "missing" };
  if (details.isSymbolicLink() || !details.isFile()) return { ok: false, reason: "not a regular file" };
  if (details.size !== record.bytes) {
    return { ok: false, reason: `expected ${record.bytes} bytes, found ${details.size}` };
  }
  const actual = await hashFile(filePath);
  if (actual !== record.sha256) return { ok: false, reason: "sha256 mismatch" };
  return { ok: true, reason: "verified" };
}

export async function verifySnapshot({
  manifest,
  outputDir = defaultOutputDir,
  approvedRoot = defaultApprovedRoot,
  onProgress = console.log,
}) {
  const records = validateSnapshotManifest(manifest);
  await assertSafeOutputDirectory({ outputDir, approvedRoot, create: false });
  let totalBytes = 0;
  const failures = [];
  for (const record of records) {
    const result = await inspectFile(path.join(outputDir, record.name), record);
    if (result.ok) {
      totalBytes += record.bytes;
      onProgress(`verified ${record.name} (${formatBytes(record.bytes)})`);
    } else {
      failures.push(`${record.name}: ${result.reason}`);
    }
  }
  if (failures.length) {
    throw new Error(`BodyParts3D snapshot verification failed:\n${failures.join("\n")}`);
  }
  return { files: records.length, bytes: totalBytes };
}

export async function downloadSnapshot({
  manifest,
  outputDir = defaultOutputDir,
  approvedRoot = defaultApprovedRoot,
  fetchImpl = globalThis.fetch,
  onProgress = console.log,
}) {
  if (typeof fetchImpl !== "function") throw new Error("fetch is unavailable");
  const records = validateSnapshotManifest(manifest);
  await assertSafeOutputDirectory({ outputDir, approvedRoot, create: true });
  let downloaded = 0;
  let reused = 0;

  for (const record of records) {
    const finalPath = path.join(outputDir, record.name);
    const existing = await inspectFile(finalPath, record);
    if (existing.ok) {
      reused += 1;
      onProgress(`reused ${record.name} (${formatBytes(record.bytes)})`);
      continue;
    }

    await downloadFile({ record, finalPath, fetchImpl, onProgress });
    downloaded += 1;
  }

  const verified = await verifySnapshot({ manifest, outputDir, approvedRoot, onProgress: () => {} });
  return { ...verified, downloaded, reused };
}

export async function downloadRegisteredFile({
  record,
  outputDir,
  approvedRoot,
  fetchImpl = globalThis.fetch,
  onProgress = console.log,
}) {
  if (
    !record ||
    !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(record.name ?? "") ||
    record.url !== `${OFFICIAL_PREFIX}${record.name}` ||
    !Number.isSafeInteger(record.bytes) ||
    record.bytes <= 0 ||
    !/^[a-f0-9]{64}$/.test(record.sha256 ?? "")
  ) {
    throw new Error("invalid registered BodyParts3D file");
  }
  await assertSafeOutputDirectory({ outputDir, approvedRoot, create: true });
  const finalPath = path.join(outputDir, record.name);
  if ((await inspectFile(finalPath, record)).ok) {
    onProgress(`reused ${record.name} (${formatBytes(record.bytes)})`);
    return { status: "reused" };
  }
  await downloadFile({ record, finalPath, fetchImpl, onProgress });
  return { status: "downloaded" };
}

export async function assertSafeOutputDirectory({ outputDir, approvedRoot, create }) {
  const resolvedOutput = path.resolve(outputDir);
  const resolvedRoot = path.resolve(approvedRoot);
  if (path.dirname(resolvedOutput) !== resolvedRoot) {
    throw new Error("BodyParts3D output directory must be a direct child of the approved upstream root");
  }
  const rootDetails = await lstat(resolvedRoot).catch(() => null);
  if (!rootDetails?.isDirectory() || rootDetails.isSymbolicLink()) {
    throw new Error("BodyParts3D approved upstream root is not a regular directory");
  }
  const before = await lstat(resolvedOutput).catch(() => null);
  if (before?.isSymbolicLink()) throw new Error("BodyParts3D output directory must not be a symbolic link");
  if (!before && create) await mkdir(resolvedOutput);
  const after = await lstat(resolvedOutput).catch(() => null);
  if (!after?.isDirectory() || after.isSymbolicLink()) {
    throw new Error("BodyParts3D output directory is missing or is not a regular directory");
  }
  const [realRoot, realOutput] = await Promise.all([realpath(resolvedRoot), realpath(resolvedOutput)]);
  if (path.dirname(realOutput) !== realRoot) {
    throw new Error("BodyParts3D output directory resolves outside the approved upstream root");
  }
}

async function downloadFile({ record, finalPath, fetchImpl, onProgress }) {
  const partialPath = `${finalPath}.part`;
  const partialDetails = await lstat(partialPath).catch(() => null);
  if (partialDetails && (partialDetails.isSymbolicLink() || !partialDetails.isFile())) {
    throw new Error(`${record.name}: partial path is not a regular file`);
  }
  let partialSize = partialDetails?.size ?? 0;

  if (partialSize >= record.bytes) {
    const complete = await inspectFile(partialPath, record);
    if (complete.ok) {
      await rename(partialPath, finalPath);
      onProgress(`completed ${record.name} from verified partial data`);
      return;
    }
    await rm(partialPath, { force: true });
    partialSize = 0;
  }

  const headers = partialSize > 0 ? { Range: `bytes=${partialSize}-` } : {};
  const response = await fetchImpl(record.url, {
    headers,
    redirect: "error",
    signal: AbortSignal.timeout(10 * 60 * 1000),
  });

  let append = false;
  if (partialSize > 0 && response.status === 206) {
    const contentRange = response.headers.get("content-range") ?? "";
    if (!contentRange.startsWith(`bytes ${partialSize}-`)) {
      throw new Error(`${record.name}: server returned an unexpected Content-Range`);
    }
    append = true;
  } else if (response.status === 200) {
    partialSize = 0;
  } else {
    throw new Error(`${record.name}: download failed with HTTP ${response.status}`);
  }
  if (!response.body) throw new Error(`${record.name}: download response has no body`);

  onProgress(`${append ? "resuming" : "downloading"} ${record.name} at ${formatBytes(partialSize)}`);
  const file = await open(partialPath, append ? "a" : "w");
  let received = partialSize;
  try {
    for await (const chunk of response.body) {
      const bytes = Buffer.from(chunk);
      received += bytes.byteLength;
      if (received > record.bytes) throw new Error(`${record.name}: response exceeds registered byte count`);
      await file.write(bytes);
    }
  } finally {
    await file.close();
  }

  const complete = await inspectFile(partialPath, record);
  if (!complete.ok) throw new Error(`${record.name}: downloaded file is invalid (${complete.reason})`);
  await rename(partialPath, finalPath);
  onProgress(`completed ${record.name} (${formatBytes(record.bytes)})`);
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}

async function main() {
  const args = process.argv.slice(2);
  const allowed = new Set(["--verify-only"]);
  const unknown = args.filter((arg) => !allowed.has(arg));
  if (unknown.length) throw new Error(`unknown arguments: ${unknown.join(", ")}`);

  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const result = args.includes("--verify-only")
    ? await verifySnapshot({ manifest })
    : await downloadSnapshot({ manifest });
  console.log(
    `BodyParts3D complete snapshot: ${result.files} files, ${formatBytes(result.bytes)} verified` +
      ("downloaded" in result ? ` (${result.downloaded} downloaded, ${result.reused} reused)` : ""),
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
