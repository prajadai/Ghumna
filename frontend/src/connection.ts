// Probe only when a user action follows an idle period. Never replay a write
// after an ambiguous network outcome.
let lastSuccess = 0;
let pending: Promise<void> | undefined;
export async function whenReady() {
  if (Date.now() - lastSuccess < 240_000) return;
  if (!pending)
    pending = probe().finally(() => {
      pending = undefined;
    });
  return pending;
}
async function probe() {
  const slow = setTimeout(
    () => window.dispatchEvent(new Event("tt-waking")),
    2500,
  );
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt)
        await new Promise((r) => setTimeout(r, 1000 * 2 ** (attempt - 1)));
      try {
        const r = await fetch("/api/ready", {
          cache: "no-store",
          signal: AbortSignal.timeout(25000),
        });
        if (r.ok && (await r.json()).ready === true) {
          markReady();
          return;
        }
        if (r.status === 429) break;
      } catch {
        /* A sleeping service can close the first connection. */
      }
    }
    throw Error(
      "The server is still unavailable. Check your connection and try again.",
    );
  } finally {
    clearTimeout(slow);
    window.dispatchEvent(new Event("tt-ready"));
  }
}
export function markReady() {
  lastSuccess = Date.now();
}
