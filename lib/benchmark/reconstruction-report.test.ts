import { describe, expect, it } from "vitest";
import {
  classifyRaceStatus,
  renderReconstructionReport,
  type BenchmarkReport,
  type CandidateReportRow
} from "./reconstruction-report";

function row(partial: Partial<CandidateReportRow> & Pick<CandidateReportRow, "id" | "label" | "status">): CandidateReportRow {
  return {
    role: "race",
    space: null,
    attempted: false,
    artifact_path: null,
    generation_seconds: null,
    scoring_seconds: null,
    error: null,
    sha256: null,
    triangles: null,
    metadata_reward: null,
    metadata_eligible: null,
    acceptance: null,
    degenerate_triangles: null,
    silhouette_median_iou: null,
    silhouette_best_iou: null,
    photo_fidelity: "not_assessed",
    ...partial
  };
}

const report: BenchmarkReport = {
  benchmark: "yiiya-reconstruction-quality-v1",
  recorded_at: "2026-12-24T00:00:00.000Z",
  command: "npm run benchmark:reconstruction",
  mode: "saved-outputs",
  input_provenance: "Public Middlebury DinoRing dinoR0001.png",
  input_sha256: "abc",
  live_generation_attempted: true,
  automatic_promotion: false,
  visual_winner: null,
  race: [
    row({
      id: "trellis2", label: "TRELLIS.2", status: "failed", attempted: true,
      generation_seconds: 0.843, error: "Hugging Face quota or rate limit reached. Try again when your allowance resets."
    }),
    row({ id: "hunyuan2", label: "Hunyuan3D-2", status: "not_run" }),
    row({
      id: "sf3d", label: "SF3D", status: "scored", attempted: true,
      generation_seconds: 12.5, scoring_seconds: 0.2, sha256: "deadbeef",
      triangles: 1000, metadata_reward: 0.8, metadata_eligible: true,
      acceptance: "accepted", degenerate_triangles: 0,
      silhouette_median_iou: 0.41, silhouette_best_iou: 0.55
    })
  ],
  references: [
    row({
      id: "dinoring-realitykit", label: "DinoRing RealityKit reconstruction",
      role: "reference", status: "scored", artifact_path: "public/models/dinoring-reconstructed.glb",
      triangles: 4838, metadata_reward: 1, acceptance: "accepted",
      silhouette_median_iou: 0.3, scoring_seconds: 0.4, sha256: "fff"
    })
  ],
  models_actually_run: ["TRELLIS.2", "SF3D"],
  models_not_run: ["Hunyuan3D-2"],
  limitations: ["Photo fidelity is not assessed."]
};

describe("reconstruction report", () => {
  it("classifies missing attempts without inventing a score", () => {
    expect(classifyRaceStatus(undefined, false)).toBe("not_run");
    expect(classifyRaceStatus({ candidate: "sf3d", status: "failed", attempted: true }, false)).toBe("failed");
    expect(classifyRaceStatus({ candidate: "sf3d", status: "timeout", attempted: true }, false)).toBe("timeout");
    expect(classifyRaceStatus({ candidate: "sf3d", status: "downloaded_pending_import" }, true)).toBe("scored");
  });

  it("renders actual scores and leaves unrun models blank", () => {
    const markdown = renderReconstructionReport(report);
    expect(markdown).toContain("| TRELLIS.2 | failed | yes | 0.843 |");
    expect(markdown).toContain("| Hunyuan3D-2 | not_run | no | — | — | — | — | — | — | — |");
    expect(markdown).toContain("| SF3D | scored | yes | 12.500 | 1000 | 0.8000 | accepted | 0 | 0.4100 | 0.5500 |");
    expect(markdown).toContain("Models attempted: TRELLIS.2, SF3D");
    expect(markdown).toContain("Models not attempted: Hunyuan3D-2");
    expect(markdown).toContain("Models with scored artifacts: SF3D");
    expect(markdown).toContain("They are not TRELLIS.2, Hunyuan3D-2, SF3D, or InstantMesh race results.");
    expect(markdown).not.toMatch(/Hunyuan3D-2 \| not_run \| no \| .*0\./);
    expect(markdown).toContain("Photo fidelity is not assessed.");
  });
});
