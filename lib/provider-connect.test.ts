import { describe, expect, it } from "vitest";
import { SpaceUnreachableError, connectWithin } from "./provider-deadline";
import { hfFailureMessage } from "./huggingface-access";

describe("connecting to a Space", () => {
  it("gives up early on a Space that never answers, as an ordinary failure", async () => {
    const attempt = connectWithin(() => new Promise<never>(() => undefined), 20);
    await expect(attempt).rejects.toBeInstanceOf(SpaceUnreachableError);
    // Not a deadline error: nothing was submitted, so the next provider may start.
    await expect(attempt).rejects.not.toHaveProperty("name", "ProviderDeadlineError");
    expect(hfFailureMessage(new SpaceUnreachableError())).toBe("The Hugging Face Space did not answer. Nothing was submitted to it.");
  });
  it("returns the client when the Space answers", async () => {
    expect(await connectWithin(async () => "client", 1_000)).toBe("client");
  });
});
