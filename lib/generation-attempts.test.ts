import { describe, expect, it } from "vitest";
import { ProviderCircuit, attemptTimingLog, studioPhotoPrompt } from "./generation-attempts";

describe("reference picture prompt", () => {
  it("asks for a photo only when the style is realistic", () => {
    expect(studioPhotoPrompt("a red fox", [], "smooth")).toContain("photorealistic");
    expect(studioPhotoPrompt("a red fox", ["realistic"], "smooth")).toContain("photorealistic");
  });

  it.each(["cartoon", "low poly", "lowpoly", "clay", "voxel", "stylized", "hand-painted"])("never asks for a photo of a %s subject", style => {
    const prompt = studioPhotoPrompt("a red fox", [style], "smooth");
    expect(prompt).not.toMatch(/photoreal|product photography/);
    expect(prompt).toContain(style);
    expect(prompt).toContain("pure white background");
  });

  it("gives different objects in a scene different prompts", () => {
    expect(studioPhotoPrompt("chair", [], "wood")).not.toBe(studioPhotoPrompt("lamp", [], "wood"));
  });
});

describe("provider circuit", () => {
  const fail = (circuit: ProviderCircuit, token: string | undefined, error: string, times = 3) => {
    for (let i = 0; i < times; i++) circuit.record("hf-trellis2", token, error);
  };

  it("opens after three provider failures, for everyone", () => {
    const circuit = new ProviderCircuit(() => 0);
    fail(circuit, "a", "TRELLIS.2 returned no GLB", 2);
    expect(circuit.isOpen("hf-trellis2", "a")).toBe(false);
    fail(circuit, "a", "TRELLIS.2 returned no GLB", 1);
    expect(circuit.isOpen("hf-trellis2", "a")).toBe(true);
    expect(circuit.isOpen("hf-trellis2", "b")).toBe(true);
    expect(circuit.isOpen("hf-hunyuan", "a")).toBe(false);
  });

  it("keeps one person's used-up quota away from other people", () => {
    const circuit = new ProviderCircuit(() => 0);
    fail(circuit, "a", "You have exceeded your GPU quota (60s requested vs. 0s left)");
    expect(circuit.isOpen("hf-trellis2", "a")).toBe(true);
    expect(circuit.isOpen("hf-trellis2", "b")).toBe(false);
    expect(circuit.isOpen("hf-trellis2", undefined)).toBe(false);
  });

  it("does not blame the provider for a picture we failed to fetch", () => {
    const circuit = new ProviderCircuit(() => 0);
    fail(circuit, "a", "Reference image fetch failed (timeout or 4xx)", 9);
    expect(circuit.isOpen("hf-trellis2", "a")).toBe(false);
  });

  it("closes after five minutes or one success", () => {
    let now = 0;
    const circuit = new ProviderCircuit(() => now);
    fail(circuit, "a", "no GLB");
    now = 5 * 60_000 + 1;
    expect(circuit.isOpen("hf-trellis2", "a")).toBe(false);
    fail(circuit, "a", "no GLB");
    circuit.succeed("hf-trellis2", "a");
    expect(circuit.isOpen("hf-trellis2", "a")).toBe(false);
  });

  it("never keeps the token itself", () => {
    const circuit = new ProviderCircuit(() => 0);
    fail(circuit, "hf_secret_value", "quota exceeded");
    expect(JSON.stringify(circuit.keys())).not.toContain("hf_secret_value");
  });
});

describe("timing line", () => {
  it("shows what each attempt cost and how it ended", () => {
    expect(attemptTimingLog("fox", 64_200, [
      { provider: "trellis-2", ok: false, ms: 41_900 },
      { provider: "hunyuan3d", ok: true, ms: 22_300 },
      { provider: "instantmesh", ok: false }
    ])).toBe('[TIMING] "fox" 64.2s total: trellis-2 41.9s failed, hunyuan3d 22.3s ok, instantmesh not run');
  });
});
