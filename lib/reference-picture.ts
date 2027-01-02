export type PictureResult = { ok: true; dataUri: string } | { ok: false; reason: "busy" | "unavailable" };
type Options = { fetcher?: typeof fetch; now?: () => number; sleep?: (ms: number) => Promise<void>; budgetMs?: number };

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/** Fetches the picture once and keeps it, so no 3D generator has to fetch it again.
 * Measured 2027-01-02: the free service allows one new picture per network every 45
 * seconds and answers 402 with "Retry after Ns". Asking again for the same picture straight
 * after it was made can also be refused. */
export async function ensurePicture(url: string, { fetcher = fetch, now = Date.now, sleep = wait, budgetMs = 75_000 }: Options = {}): Promise<PictureResult> {
  const end = now() + budgetMs;
  let reason: "busy" | "unavailable" = "unavailable";
  while (true) {
    const left = end - now();
    if (left <= 0) return { ok: false, reason };
    let pause = 4_000;
    try {
      const response = await fetcher(url, { signal: AbortSignal.timeout(Math.min(left, 45_000)) });
      if (response.ok && response.headers.get("content-type")?.startsWith("image/")) {
        const type = response.headers.get("content-type")!.split(";")[0];
        return { ok: true, dataUri: `data:${type};base64,${Buffer.from(await response.arrayBuffer()).toString("base64")}` };
      }
      const text = (await response.text()).slice(0, 2_000);
      reason = response.status === 402 || response.status === 429 ? "busy" : "unavailable";
      const asked = Number(/retry after (\d{1,3})\s*s/i.exec(text)?.[1]);
      if (reason === "busy") pause = (Number.isFinite(asked) ? asked + 1 : 15) * 1_000;
    } catch {
      reason = "unavailable";
    }
    if (now() + pause >= end) return { ok: false, reason };
    await sleep(pause);
  }
}

/** One result per picture, fetched in order. Each object can start as soon as its own is ready. */
export function pictureQueue(urls: string[], ensure: (url: string) => Promise<PictureResult> = ensurePicture): Array<Promise<PictureResult>> {
  let previous: Promise<unknown> = Promise.resolve();
  return urls.map(url => {
    const result = previous.then(() => ensure(url));
    previous = result;
    return result;
  });
}
