/** Checked against microsoft/TRELLIS.2 on 2027-01-02. The Space changed on 2026-12-02:
 * /image_to_3d and /extract_glb are gone and /generate_glb does both. */
type Predict = (endpoint: string, data: Record<string, unknown> | unknown[]) => Promise<{ data: unknown }>;

export async function generateTrellis2(predict: Predict, image: Blob, high: boolean): Promise<{ data: unknown }> {
  await predict("/start_session", {});
  const prepared = (await predict("/preprocess_image", { input: image })).data;
  const picture = Array.isArray(prepared) ? prepared[0] : null;
  if (!picture) throw new Error("TRELLIS.2 preprocess returned no image");
  return predict("/generate_glb", {
    image: picture,
    seed: 42,
    resolution: high ? "1536" : "1024",
    ss_guidance_strength: 7.5,
    ss_guidance_rescale: 0.7,
    ss_sampling_steps: 12,
    ss_rescale_t: 5,
    shape_slat_guidance_strength: 7.5,
    shape_slat_guidance_rescale: 0.5,
    shape_slat_sampling_steps: 12,
    shape_slat_rescale_t: 3,
    tex_slat_guidance_strength: 1,
    tex_slat_guidance_rescale: 0,
    tex_slat_sampling_steps: 12,
    tex_slat_rescale_t: 3,
    decimation_target: high ? 300000 : 100000,
    texture_size: high ? 2048 : 1024
  });
}
