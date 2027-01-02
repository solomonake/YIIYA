/** Times prompt -> reference picture -> model on public Spaces, in the product's order.
 * Anonymous: no .env, no account, no paid provider, no retries. Saves timings only, never the model.
 * vite-node --config vitest.config.ts scripts/time-prompt-to-model.ts <new output .json> "<object>" "<style>" */
import { writeFile } from "node:fs/promises";
import { Client } from "@gradio/client";
import { studioPhotoPrompt } from "../lib/generation-attempts";
import { hfFailureMessage } from "../lib/huggingface-access";
import { ProviderDeadlineError, connectWithin, predictGradio, withProviderDeadline } from "../lib/provider-deadline";
import { generateStableFast3d } from "../lib/providers/stable-fast-3d";
import { generateTrellis2 } from "../lib/providers/trellis-2";
import { ensurePicture } from "../lib/reference-picture";

type Step = (endpoint: string, payload: Record<string, unknown> | unknown[]) => Promise<unknown[]>;
// Order, settings and limits match lib/generation-policy.ts and lib/interpret-pipeline.ts.
const ROUTE: Array<{ id: string; space: string; limitMs: number; run: (step: Step, image: Blob) => Promise<unknown> }> = [
  { id: "trellis2", space: "microsoft/TRELLIS.2", limitMs: 120_000, run: async (step, image) => (await generateTrellis2(async (endpoint, payload) => ({ data: await step(endpoint, payload) }), image, false)).data },
  { id: "hunyuan2", space: "tencent/Hunyuan3D-2", limitMs: 90_000, run: (step, image) => step("/generation_all", { caption: "", image, mv_image_front: null, mv_image_back: null, mv_image_left: null, mv_image_right: null, steps: 30, guidance_scale: 5, seed: 42, octree_resolution: 256, check_box_rembg: true, num_chunks: 8000, randomize_seed: false }) },
  { id: "stable-fast-3d", space: "stabilityai/stable-fast-3d", limitMs: 45_000, run: async (step, image) => (await generateStableFast3d(async (endpoint, payload) => ({ data: await step(endpoint, payload) }), image, 0.85)).data },
  { id: "instantmesh", space: "TencentARC/InstantMesh", limitMs: 60_000, run: async (step, image) => {
    const pre = await step("/preprocess", { input_image: image, do_remove_background: true });
    await step("/generate_mvs", { input_image: pre[0], sample_steps: 75, sample_seed: 42 });
    return step("/make3d", {});
  } }
];

async function main() {
  const [output, object, style] = process.argv.slice(2);
  if (!output || !object || !style) throw new Error("usage: <new output .json> <object> <style>");
  const t0 = performance.now();
  const since = (from: number) => Number(((performance.now() - from) / 1000).toFixed(2));
  const prompt = studioPhotoPrompt(object, [style], "smooth");
  const report: Record<string, unknown> = { started_at: new Date().toISOString(), object, style, prompt, authentication: "anonymous", retries: 0, samples: 1 };
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=768&height=768&nologo=true&seed=${Math.floor(Math.random() * 99999)}`;
  const ready = await ensurePicture(url);
  report.picture = { ok: ready.ok, reason: ready.ok ? undefined : ready.reason, seconds: since(t0) };
  const image = ready.ok ? new Blob([Buffer.from(ready.dataUri.split(",")[1], "base64")], { type: "image/jpeg" }) : null;
  const attempts: unknown[] = [];
  for (const entry of image ? ROUTE : []) {
    const from = performance.now();
    const steps: Array<{ step: string; seconds: number }> = [];
    try {
      const data = await withProviderDeadline(async signal => {
        const client = await connectWithin(() => Client.connect(entry.space));
        steps.push({ step: "connect", seconds: since(from) });
        return entry.run(async (endpoint, payload) => {
          const at = performance.now();
          const result = await predictGradio(client, signal, endpoint, payload);
          steps.push({ step: endpoint, seconds: since(at) });
          return result.data as unknown[];
        }, image!);
      }, entry.limitMs, entry.id);
      const ok = /\.glb/i.test(JSON.stringify(data) ?? "");
      attempts.push({ id: entry.id, ok, seconds: since(from), since_prompt: since(t0), steps });
    } catch (error) {
      attempts.push({ id: entry.id, ok: false, seconds: since(from), since_prompt: since(t0), steps, error: error instanceof ProviderDeadlineError ? "timeout" : hfFailureMessage(error) });
    }
    console.log(JSON.stringify(attempts.at(-1)));
  }
  report.attempts = attempts;
  await writeFile(output, JSON.stringify(report, null, 2), { flag: "wx" });
  console.log(JSON.stringify(report.picture));
}
main().then(() => process.exit(0), error => { console.error(String(error)); process.exit(1); });
