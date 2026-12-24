/** Repeatable reconstruction-quality benchmark. Scores real GLBs; never invents scores. */
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile, access } from "node:fs/promises";
import path from "node:path";
import { scoreReconstructionGlb } from "../lib/benchmark/reconstruction-quality";
import {
  RACE_CANDIDATES,
  classifyRaceStatus,
  renderReconstructionReport,
  type BenchmarkReport,
  type CandidateReportRow,
  type RaceAttempt
} from "../lib/benchmark/reconstruction-report";

const DINO_HASH = "563f5da21b7914f80d3ba0413d27870159ca0d6ea5e9c2d5cfa1ad17a8f16797";
const DINO_PATH = "/tmp/yiiya-dinoRing-photos/dinoRing/dinoR0001.png";
const DINO_ZIP = "https://vision.middlebury.edu/mview/data/data/dinoRing.zip";

const REFERENCE_ARTIFACTS = [
  {
    id: "dinoring-realitykit",
    label: "DinoRing RealityKit reconstruction",
    path: "public/models/dinoring-reconstructed.glb",
    useDinoPhoto: true
  },
  {
    id: "mug-baseline",
    label: "Photo Studio mug baseline",
    path: "public/photo-lab/mug/baseline.glb",
    useDinoPhoto: false
  },
  {
    id: "mug-candidate",
    label: "Photo Studio mug candidate",
    path: "public/photo-lab/mug/candidate.glb",
    useDinoPhoto: false
  }
] as const;

function argValue(args: string[], flag: string): string | null {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] ?? null : null;
}

async function exists(file: string) {
  try { await access(file); return true; } catch { return false; }
}

async function ensureDinoPhoto(): Promise<Uint8Array> {
  if (await exists(DINO_PATH)) {
    const bytes = await readFile(DINO_PATH);
    if (createHash("sha256").update(bytes).digest("hex") === DINO_HASH) return bytes;
  }
  await mkdir(path.dirname(DINO_PATH), { recursive: true });
  const zipPath = "/tmp/yiiya-dinoRing.zip";
  const response = await fetch(DINO_ZIP, { redirect: "error", signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error("Could not download the public DinoRing archive");
  await writeFile(zipPath, Buffer.from(await response.arrayBuffer()));
  await new Promise<void>((resolve, reject) => {
    const child = spawn("unzip", ["-o", zipPath, "-d", "/tmp/yiiya-dinoRing-photos"], { stdio: "ignore" });
    child.on("exit", code => code === 0 ? resolve() : reject(new Error("DinoRing unzip failed")));
    child.on("error", reject);
  });
  const bytes = await readFile(DINO_PATH);
  if (createHash("sha256").update(bytes).digest("hex") !== DINO_HASH) {
    throw new Error("Public DinoRing hash mismatch");
  }
  return bytes;
}

async function readJson<T>(file: string): Promise<T | null> {
  try { return JSON.parse(await readFile(file, "utf8")) as T; } catch { return null; }
}

async function runLiveRace(output: string) {
  await mkdir(path.dirname(output), { recursive: true });
  const code = await new Promise<number>((resolve, reject) => {
    const child = spawn(
      process.execPath,
      ["./node_modules/vite-node/vite-node.mjs", "--config", "vitest.config.ts", "scripts/run-model-race.ts", "--anonymous-public-pilot", output],
      { stdio: "inherit" }
    );
    child.on("exit", status => resolve(status ?? 1));
    child.on("error", reject);
  });
  if (code !== 0) throw new Error("Live race setup failed");
}

function emptyRow(
  id: string,
  label: string,
  role: "race" | "reference",
  space: string | null
): CandidateReportRow {
  return {
    id, label, role, space, status: "not_run", attempted: false, artifact_path: null,
    generation_seconds: null, scoring_seconds: null, error: null, sha256: null,
    triangles: null, metadata_reward: null, metadata_eligible: null, acceptance: null,
    degenerate_triangles: null, silhouette_median_iou: null, silhouette_best_iou: null,
    photo_fidelity: "not_assessed"
  };
}

async function scoreArtifact(
  row: CandidateReportRow,
  artifactPath: string,
  referenceImage: Uint8Array | null
): Promise<CandidateReportRow> {
  const bytes = await readFile(artifactPath);
  const score = await scoreReconstructionGlb(bytes, referenceImage ? { referenceImage } : {});
  const scored = score.inspection.ok && score.quality.eligible;
  return {
    ...row,
    status: scored ? "scored" : "invalid_artifact",
    artifact_path: artifactPath,
    scoring_seconds: score.scoring_seconds,
    sha256: score.sha256,
    triangles: score.inspection.geometry?.triangles ?? score.geometry?.decoded_triangles ?? null,
    metadata_reward: scored ? score.quality.reward : null,
    metadata_eligible: score.quality.eligible,
    acceptance: score.acceptance.status,
    degenerate_triangles: score.geometry?.degenerate_triangles ?? null,
    silhouette_median_iou: scored ? score.silhouette?.median_iou ?? null : null,
    silhouette_best_iou: scored ? score.silhouette?.best_iou ?? null : null,
    error: scored ? row.error : (score.inspection.reason ?? score.acceptance.issues[0] ?? "invalid_artifact")
  };
}

async function main() {
  const args = process.argv.slice(2);
  const live = args.includes("--live");
  const fixtureArtifacts = "fixtures/reconstruction-benchmark/race-001";
  const artifacts = argValue(args, "--artifacts")
    ?? (!live && await exists(path.join(fixtureArtifacts, "results.json")) ? fixtureArtifacts : null);
  const outDir = argValue(args, "--out") ?? path.join("outputs", "reconstruction-benchmark");
  const reportPath = argValue(args, "--report");
  const command = ["npm run benchmark:reconstruction --", ...args].join(" ").trim();

  const photo = await ensureDinoPhoto();
  let liveDir = artifacts;
  if (live) {
    liveDir = artifacts ?? path.join(outDir, "live-race");
    if (await exists(liveDir)) throw new Error("Live race output directory must be new");
    await runLiveRace(liveDir);
  }

  const raceRows: CandidateReportRow[] = [];
  for (const spec of RACE_CANDIDATES) {
    const row = emptyRow(spec.id, spec.label, "race", spec.space);
    const result = liveDir ? await readJson<RaceAttempt>(path.join(liveDir, `${spec.id}-result.json`)) : null;
    if (result) {
      row.attempted = Boolean(result.attempted);
      row.generation_seconds = typeof result.elapsed_seconds === "number" ? result.elapsed_seconds : null;
      row.error = result.error ?? null;
    }
    const glbPath = liveDir ? path.join(liveDir, `${spec.id}.glb`) : null;
    const hasArtifact = Boolean(glbPath && await exists(glbPath));
    row.status = classifyRaceStatus(result ?? undefined, hasArtifact);
    if (hasArtifact && glbPath) {
      raceRows.push(await scoreArtifact(row, glbPath, photo));
    } else {
      if (row.status === "scored") row.status = "missing_artifact";
      raceRows.push(row);
    }
  }

  const references: CandidateReportRow[] = [];
  for (const spec of REFERENCE_ARTIFACTS) {
    const row = emptyRow(spec.id, spec.label, "reference", null);
    if (!(await exists(spec.path))) {
      row.status = "missing_artifact";
      references.push(row);
      continue;
    }
    references.push(await scoreArtifact(row, spec.path, spec.useDinoPhoto ? photo : null));
  }

  const modelsActuallyRun = raceRows.filter(row => row.attempted).map(row => row.label);
  const modelsNotRun = raceRows.filter(row => !row.attempted).map(row => row.label);
  const report: BenchmarkReport = {
    benchmark: "yiiya-reconstruction-quality-v1",
    recorded_at: new Date().toISOString(),
    command,
    mode: live ? "live-then-score" : "saved-outputs",
    input_provenance: "Public Middlebury DinoRing dinoR0001.png",
    input_sha256: DINO_HASH,
    live_generation_attempted: live || Boolean(liveDir && (await exists(path.join(liveDir, "results.json")))),
    automatic_promotion: false,
    visual_winner: null,
    race: raceRows,
    references,
    models_actually_run: modelsActuallyRun,
    models_not_run: modelsNotRun,
    limitations: [
      "TRELLIS.2, Hunyuan3D-2, SF3D, and InstantMesh need remote Hugging Face GPUs; this environment has no local GPU.",
      "A failed or missing race artifact is not given a quality score.",
      "Metadata reward is mesh-metadata-v1 usability, not photo likeness.",
      "Silhouette IoU uses uncalibrated axis-aligned projections and uniform bounding-box alignment.",
      "Photo Studio mug artifacts are scored without a DinoRing silhouette because their photos are a different subject.",
      "The DinoRing RealityKit GLB is a 48-view reconstruction, not a single-image race model.",
      "No automatic promotion or visual winner is declared."
    ]
  };

  await mkdir(outDir, { recursive: true });
  const jsonPath = path.join(outDir, "report.json");
  const mdPath = reportPath ?? path.join(outDir, "report.md");
  await mkdir(path.dirname(mdPath), { recursive: true });
  await writeFile(jsonPath, JSON.stringify(report, null, 2) + "\n");
  await writeFile(mdPath, renderReconstructionReport(report));
  console.log(JSON.stringify({ report: mdPath, json: jsonPath, race: raceRows.map(r => ({ id: r.id, status: r.status })) }, null, 2));
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : "Benchmark failed");
  process.exitCode = 1;
});
