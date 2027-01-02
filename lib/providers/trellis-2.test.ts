import { describe, expect, it, vi } from "vitest";
import { generateTrellis2 } from "./trellis-2";

describe("TRELLIS.2 adapter", () => {
  it("uses the one-step address the Space offers now", async () => {
    const predict = vi.fn(async (endpoint: string) => ({ data: endpoint === "/preprocess_image" ? ["clean"] : [{ url: "https://s/a.glb" }] }));
    const result = await generateTrellis2(predict, new Blob(["x"]), false);
    expect(predict.mock.calls.map(call => call[0])).toEqual(["/start_session", "/preprocess_image", "/generate_glb"]);
    expect(predict).toHaveBeenLastCalledWith("/generate_glb", expect.objectContaining({ image: "clean", resolution: "1024", decimation_target: 100000, texture_size: 1024 }));
    expect(result.data).toEqual([{ url: "https://s/a.glb" }]);
  });
  it("stops when the picture could not be prepared", async () => {
    await expect(generateTrellis2(async () => ({ data: [] }), new Blob(["x"]), false)).rejects.toThrow("TRELLIS.2 preprocess returned no image");
  });
});
