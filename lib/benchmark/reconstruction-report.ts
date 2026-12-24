/**
 * Markdown and JSON reports for the reconstruction-quality benchmark.
 * Missing artifacts stay unscored. Failures are recorded as failures.
 */

export const RACE_CANDIDATES = [
  { id: "trellis2", label: "TRELLIS.2", space: "microsoft/TRELLIS.2" },
  { id: "hunyuan2", label: "Hunyuan3D-2", space: "tencent/Hunyuan3D-2" },
  { id: "sf3d", label: "SF3D", space: "stabilityai/stable-fast-3d" },
  { id: "instantmesh", label: "InstantMesh", space: "TencentARC/InstantMesh" }
] as const;

export type RaceCandidateId = (typeof RACE_CANDIDATES)[number]["id"];

export type CandidateRunStatus =
  | "scored"
  | "failed"
  | "timeout"
  | "not_run"
  | "missing_artifact"
  | "invalid_artifact";

export type RaceAttempt = {
  candidate: string;
  status?: string;
  attempted?: boolean;
  elapsed_seconds?: number | null;
  artifact_receipt_seconds?: number | null;
  error?: string | null;
  failed_stage?: string | null;
};

export type CandidateReportRow = {
  id: string;
  label: string;
  role: "race" | "reference";
  space: string | null;
  status: CandidateRunStatus;
  attempted: boolean;
  artifact_path: string | null;
  generation_seconds: number | null;
  scoring_seconds: number | null;
  error: string | null;
  sha256: string | null;
  triangles: number | null;
  metadata_reward: number | null;
  metadata_eligible: boolean | null;
  acceptance: "accepted" | "rejected" | null;
  degenerate_triangles: number | null;
  silhouette_median_iou: number | null;
  silhouette_best_iou: number | null;
  photo_fidelity: "not_assessed";
};

export type BenchmarkReport = {
  benchmark: "yiiya-reconstruction-quality-v1";
  recorded_at: string;
  command: string;
  mode: "saved-outputs" | "live-then-score";
  input_provenance: string | null;
  input_sha256: string | null;
  live_generation_attempted: boolean;
  automatic_promotion: false;
  visual_winner: null;
  race: CandidateReportRow[];
  references: CandidateReportRow[];
  models_actually_run: string[];
  models_not_run: string[];
  limitations: string[];
};

function cell(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  return String(value);
}

function num(value: number | null, digits = 4): string {
  return value === null || !Number.isFinite(value) ? "—" : value.toFixed(digits);
}

export function classifyRaceStatus(attempt: RaceAttempt | undefined, hasArtifact: boolean): CandidateRunStatus {
  if (hasArtifact) return "scored";
  if (!attempt) return "not_run";
  if (attempt.status === "timeout") return "timeout";
  if (attempt.attempted || attempt.status === "failed") return "failed";
  if (attempt.status === "downloaded_pending_import") return "missing_artifact";
  return "not_run";
}

export function renderReconstructionReport(report: BenchmarkReport): string {
  const lines: string[] = [
    "# Reconstruction-quality benchmark",
    "",
    `Recorded: ${report.recorded_at}`,
    `Command: \`${report.command}\``,
    `Mode: ${report.mode}`,
    `Live generation attempted: ${report.live_generation_attempted ? "yes" : "no"}`,
    `Input: ${report.input_provenance ?? "none"}`,
    `Input SHA-256: ${report.input_sha256 ?? "none"}`,
    "",
    "Scores come only from artifacts that were actually present. A missing,",
    "failed, or unrun model has no quality score. Photo fidelity is not assessed.",
    "No model is promoted from these numbers.",
    "",
    "## Race models",
    "",
    "| Model | Status | Attempted | Generation s | Triangles | Metadata reward | Acceptance | Degenerate tris | Median silhouette IoU | Best axis IoU |",
    "|---|---|---|---:|---:|---:|---|---:|---:|---:|"
  ];
  for (const row of report.race) {
    lines.push(
      `| ${row.label} | ${row.status} | ${row.attempted ? "yes" : "no"} | ${num(row.generation_seconds, 3)} | ${cell(row.triangles)} | ${num(row.metadata_reward)} | ${cell(row.acceptance)} | ${cell(row.degenerate_triangles)} | ${num(row.silhouette_median_iou)} | ${num(row.silhouette_best_iou)} |`
    );
  }
  lines.push("", "### Race notes", "");
  for (const row of report.race) {
    const detail = [
      `${row.label}: ${row.status}`,
      row.error ? `error: ${row.error}` : null,
      row.sha256 ? `sha256: ${row.sha256}` : "no artifact hash",
      row.scoring_seconds !== null ? `scoring ${row.scoring_seconds.toFixed(3)} s` : null
    ].filter(Boolean).join("; ");
    lines.push(`- ${detail}`);
  }
  lines.push(
    "",
    `Models attempted: ${report.models_actually_run.length ? report.models_actually_run.join(", ") : "none"}`,
    `Models not attempted: ${report.models_not_run.length ? report.models_not_run.join(", ") : "none"}`,
    `Models with scored artifacts: ${report.race.filter(row => row.status === "scored").map(row => row.label).join(", ") || "none"}`,
    ""
  );
  if (report.references.length) {
    lines.push(
      "## Saved reference artifacts",
      "",
      "These files are scored because they exist in the repository or a saved-output",
      "directory. They are not TRELLIS.2, Hunyuan3D-2, SF3D, or InstantMesh race results.",
      "",
      "| Artifact | Status | Triangles | Metadata reward | Acceptance | Degenerate tris | Median silhouette IoU | Best axis IoU | Scoring s |",
      "|---|---|---:|---:|---|---:|---:|---:|---:|"
    );
    for (const row of report.references) {
      lines.push(
        `| ${row.label} | ${row.status} | ${cell(row.triangles)} | ${num(row.metadata_reward)} | ${cell(row.acceptance)} | ${cell(row.degenerate_triangles)} | ${num(row.silhouette_median_iou)} | ${num(row.silhouette_best_iou)} | ${num(row.scoring_seconds, 3)} |`
      );
    }
    lines.push("");
    for (const row of report.references) {
      lines.push(`- ${row.label}: ${row.artifact_path ?? "missing"}; sha256 ${row.sha256 ?? "none"}`);
    }
    lines.push("");
  }
  lines.push("## Limitations", "");
  for (const item of report.limitations) lines.push(`- ${item}`);
  lines.push("");
  return lines.join("\n");
}
